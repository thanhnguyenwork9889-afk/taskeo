import "server-only";
import { activityRows } from "@/shared/utils/records/activity-record";
import { DOC_MIME_TYPES, docKindFromMime } from "@/shared/utils/google/drive-files";
import { MAX_FILES_PER_TASK, taskFileItemFromRecord, taskFileItemsFromRecords } from "../files/task-files";
import { taskFileLinkMessage, taskFileUnlinkMessage } from "@/shared/utils/tasks/task-update-message";
import type { TaskFileItem } from "@/shared/types";
import type { AttachTaskFileInput } from "@/shared/schemas";
import { prisma } from "@/core/db";
import { isForeignKeyViolation, isUniqueViolation } from "@/core/prisma-errors";
import type { resolveDriveTarget } from "@/modules/docs/server";

// File Drive gắn vào công việc.
// Quyền: mọi truy vấn TaskFile đi qua Task có `userId`; không đọc / xoá chỉ theo `taskId`.

type AttachTaskFileResult =
  | { ok: true; file: TaskFileItem }
  | {
      ok: false;
      reason: "not_found" | "too_many_files" | "drive_not_connected" | "invalid_target" | "already_attached" | "drive_error";
    };

export interface TaskFilesDeps {
  resolveTarget: typeof resolveDriveTarget;
}

const defaultDeps: TaskFilesDeps = {
  resolveTarget: async (userId, fileId) => {
    const { resolveDriveTarget } = await import("@/modules/docs/server");
    return resolveDriveTarget(userId, fileId);
  },
};

const fileRecordSelect = { driveFileId: true, name: true, mimeType: true, createdAt: true } as const;

/**
 * Chỉ tính loại file app hiển thị: file cũ loại khác (Slides) mà chiếm chỗ trong trần thì người dùng không gỡ
 * được.
 */
const supportedFiles = { mimeType: { in: DOC_MIME_TYPES } };

/**
 * File gắn vào công việc, mới gắn nhất trước (cùng thời điểm → theo `driveFileId`), tối đa
 * `MAX_FILES_PER_TASK`.
 */
export async function listTaskFiles(userId: string, taskId: string): Promise<TaskFileItem[] | null> {
  const task = await prisma.task.findFirst({
    where: { id: taskId, userId },
    select: {
      files: {
        where: supportedFiles,
        select: fileRecordSelect,
        orderBy: [{ createdAt: "desc" }, { driveFileId: "asc" }],
        take: MAX_FILES_PER_TASK,
      },
    },
  });
  if (!task) return null;
  return taskFileItemsFromRecords(task.files);
}

/**
 * Gắn một file Drive vào công việc. Kiểm quyền công việc và trần `MAX_FILES_PER_TASK` trước khi gọi Google.
 */
export async function attachTaskFile(
  userId: string,
  taskId: string,
  input: AttachTaskFileInput,
  deps: TaskFilesDeps = defaultDeps,
  now: Date = new Date(),
): Promise<AttachTaskFileResult> {
  const task = await prisma.task.findFirst({
    where: { id: taskId, userId },
    select: { _count: { select: { files: { where: supportedFiles } } } },
  });
  if (!task) return { ok: false, reason: "not_found" };
  if (task._count.files >= MAX_FILES_PER_TASK) return { ok: false, reason: "too_many_files" };

  const target = await deps.resolveTarget(userId, input.driveFileId);
  if (target.status === "not_connected") return { ok: false, reason: "drive_not_connected" };
  if (target.status === "invalid_target") return { ok: false, reason: "invalid_target" };
  if (target.status === "error") return { ok: false, reason: "drive_error" };
  if (!docKindFromMime(target.mimeType)) return { ok: false, reason: "invalid_target" };

  // Pha đang chạy khi lỗi ném ra: chỉ lỗi của `taskFile.create` được ánh xạ.
  let step = "file" as "file" | "activity";
  let record;
  try {
    record = await prisma.$transaction(async (tx) => {
      const created = await tx.taskFile.create({
        data: { taskId, driveFileId: target.id, name: target.name, mimeType: target.mimeType },
        select: fileRecordSelect,
      });
      step = "activity";
      await tx.activity.createMany({
        data: activityRows(userId, taskId, ["task_updated"], now, { task_updated: taskFileLinkMessage(target.name) }),
      });
      return created;
    });
  } catch (error) {
    if (step === "file" && isUniqueViolation(error)) return { ok: false, reason: "already_attached" };
    if (step === "file" && isForeignKeyViolation(error)) return { ok: false, reason: "not_found" };
    throw error;
  }

  const file = taskFileItemFromRecord(record);
  // Không xảy ra: mimeType đã kiểm ở trên và được ghi nguyên vẹn. Ném để lộ lỗi bất biến thay vì báo
  // `invalid_target` trong khi dòng đã nằm trong DB.
  if (!file) throw new Error("TaskFile vừa tạo có mimeType không hợp lệ");
  return { ok: true, file };
}

/**
 * Gỡ file khỏi công việc (chỉ xoá dòng `TaskFile`, không đụng Drive). Lỗi trong transaction (kể cả ghi
 * activity) → rollback, ném lại.
 */
export async function detachTaskFile(
  userId: string,
  taskId: string,
  driveFileId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const where = { taskId, driveFileId, task: { userId } };
  return prisma.$transaction(async (tx) => {
    const file = await tx.taskFile.findFirst({ where, select: { name: true } });
    if (!file) return false;
    const { count } = await tx.taskFile.deleteMany({ where });
    if (count === 0) return false;
    await tx.activity.createMany({
      data: activityRows(userId, taskId, ["task_updated"], now, { task_updated: taskFileUnlinkMessage(file.name) }),
    });
    return true;
  });
}

/** Số file tối đa một lần đồng bộ tên (khớp trần `limit` của `GET /api/files`). */
export const MAX_NAME_SYNC_FILES = 100;

/** Tên file hiện tại của một file Drive (không phải lối tắt), lấy từ danh sách vừa đọc của Drive. */
interface DriveFileName {
  id: string;
  name: string;
}

/**
 * Cập nhật `TaskFile.name` của các file gắn vào công việc của người dùng khi tên trên Drive đã đổi. Mọi truy
 * vấn lọc `task.userId`, và chỉ ghi dòng có tên khác nên lần gọi không có gì đổi không ghi gì.
 */
export async function syncTaskFileNames(userId: string, files: readonly DriveFileName[]): Promise<number> {
  const latest = new Map<string, string>();
  for (const { id, name } of files) {
    if (latest.size >= MAX_NAME_SYNC_FILES) break;
    if (name.trim() !== "" && !latest.has(id)) latest.set(id, name);
  }
  if (latest.size === 0) return 0;

  const rows = await prisma.taskFile.findMany({
    where: { driveFileId: { in: [...latest.keys()] }, task: { userId } },
    select: { driveFileId: true, name: true },
  });
  const outdated = new Map<string, string>();
  for (const row of rows) {
    const name = latest.get(row.driveFileId);
    if (name !== undefined && name !== row.name) outdated.set(row.driveFileId, name);
  }
  if (outdated.size === 0) return 0;

  const results = await prisma.$transaction(
    [...outdated].map(([driveFileId, name]) =>
      prisma.taskFile.updateMany({ where: { driveFileId, task: { userId }, name: { not: name } }, data: { name } }),
    ),
  );
  return results.reduce((sum, { count }) => sum + count, 0);
}
