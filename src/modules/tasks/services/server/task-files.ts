import "server-only";
import { activityRows } from "@/shared/utils/activity-record";
import { docKindFromMime } from "@/shared/utils/drive-files";
import { MAX_FILES_PER_TASK, taskFileItemFromRecord, taskFileItemsFromRecords } from "../task-files";
import { taskFileLinkMessage, taskFileUnlinkMessage } from "@/shared/utils/task-update-message";
import type { TaskFileItem } from "@/shared/types/types";
import type { AttachTaskFileInput } from "@/shared/schemas/validation";
import { prisma } from "@/core/db";
import { isForeignKeyViolation, isUniqueViolation } from "@/core/prisma-errors";
import type { resolveDriveTarget } from "@/modules/docs/server";

// File Drive gắn vào công việc (T028). Phạm vi nạp: module này chỉ được route `api/tasks/[id]/files*`
// import động sau khi đã có phiên (chế độ `configured`); `@/modules/docs/services/server/drive-target` chỉ được
// import động trong `defaultDeps.resolveTarget`, tức chỉ khi thật sự gắn file.
//
// Quyền: mọi truy vấn `TaskFile` đi qua `Task` có `userId` — không có đường đọc / xoá chỉ theo `taskId`.
//
// Activity (T044): gắn / bỏ gắn thành công ghi một dòng `task_updated` ("Liên kết <tên>" / "Bỏ liên kết
// <tên>", câu chung với demo ở `shared/utils/task-update-message`) trong cùng `$transaction` với thay đổi
// `TaskFile`; ghi activity lỗi → Prisma rollback, lỗi ném lại (route trả 500).

export type AttachTaskFileResult =
  | { ok: true; file: TaskFileItem }
  | {
      ok: false;
      reason: "not_found" | "too_many_files" | "drive_not_connected" | "invalid_target" | "already_attached" | "drive_error";
    };

export interface TaskFilesDeps {
  resolveTarget: typeof resolveDriveTarget;
}

const defaultDeps: TaskFilesDeps = {
  // Import động: chỉ nạp module Google khi thật sự gắn (sau bước kiểm sở hữu và giới hạn).
  resolveTarget: async (userId, fileId) => {
    const { resolveDriveTarget } = await import("@/modules/docs/server");
    return resolveDriveTarget(userId, fileId);
  },
};

const fileRecordSelect = { driveFileId: true, name: true, mimeType: true, createdAt: true } as const;

/**
 * File gắn vào công việc, mới gắn nhất trước (cùng thời điểm → theo `driveFileId`), tối đa
 * `MAX_FILES_PER_TASK`. Chỉ đọc DB, không gọi Google. `null` khi công việc không có hoặc của người
 * khác. Dòng có mimeType lạ bị bỏ (xem `taskFileItemsFromRecords`).
 */
export async function listTaskFiles(userId: string, taskId: string): Promise<TaskFileItem[] | null> {
  const task = await prisma.task.findFirst({
    where: { id: taskId, userId },
    select: {
      files: {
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
 * Gắn một file Drive vào công việc. Thứ tự:
 * 1. Công việc phải thuộc user (`not_found`) và chưa đủ `MAX_FILES_PER_TASK` file (`too_many_files`)
 *    — cả hai kiểm **trước** khi gọi Google.
 * 2. `deps.resolveTarget` đọc file qua Drive, quy lối tắt về file đích: `not_connected` →
 *    `drive_not_connected`, `invalid_target` → `invalid_target`, `error` → `drive_error`.
 * 3. Lưu **id file đích** cùng `name` / `mimeType` lấy từ Drive (không lấy từ client).
 *
 * 4. Cùng `$transaction` với bước 3: ghi `task_updated` "Liên kết <tên theo Drive>" (`createdAt = now`).
 *
 * Lỗi ở bước tạo `TaskFile`: đã gắn file đích này (`P2002`, kể cả hai request đồng thời) →
 * `already_attached`; công việc bị xoá giữa bước kiểm và bước ghi (`P2003`) → `not_found`; lỗi khác ném
 * tiếp. Lỗi ở bước ghi activity (kể cả `P2003` khi user bị xoá) luôn ném lại — transaction rollback nên
 * không còn dòng `TaskFile`. Các nhánh lỗi trước bước 3 không mở transaction, không ghi activity.
 *
 * Đếm rồi tạo không nguyên tử (như `createTask`): hai request đồng thời có thể vượt
 * `MAX_FILES_PER_TASK` một chút — chấp nhận; trùng file thì khoá `(taskId, driveFileId)` chặn chắc.
 *
 * mimeType từ Drive không phải Docs / Sheets / Slides (không xảy ra khi `resolveDriveTarget` đúng hợp
 * đồng) → `invalid_target` và **không ghi** DB, để không bao giờ lưu dòng mà `GET` sẽ bỏ đi.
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
    select: { _count: { select: { files: true } } },
  });
  if (!task) return { ok: false, reason: "not_found" };
  if (task._count.files >= MAX_FILES_PER_TASK) return { ok: false, reason: "too_many_files" };

  const target = await deps.resolveTarget(userId, input.driveFileId);
  if (target.status === "not_connected") return { ok: false, reason: "drive_not_connected" };
  if (target.status === "invalid_target") return { ok: false, reason: "invalid_target" };
  if (target.status === "error") return { ok: false, reason: "drive_error" };
  if (!docKindFromMime(target.mimeType)) return { ok: false, reason: "invalid_target" };

  // Pha đang chạy khi lỗi ném ra: chỉ lỗi của `taskFile.create` được ánh xạ (bài học R1 của T040).
  // Không bắt lỗi rồi chạy tiếp trong callback: Postgres đã abort transaction.
  // Ép kiểu khi khởi tạo: với chú thích kiểu thường, TS thu hẹp `step` về "file" và không thấy phép gán
  // trong callback, nên trong catch coi `step === "file"` luôn đúng.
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
  // Không xảy ra: mimeType đã kiểm ở trên và được ghi nguyên vẹn. Ném để lộ lỗi bất biến thay vì
  // báo `invalid_target` trong khi dòng đã nằm trong DB.
  if (!file) throw new Error("TaskFile vừa tạo có mimeType không hợp lệ");
  return { ok: true, file };
}

/**
 * Gỡ file khỏi công việc (chỉ xoá dòng `TaskFile`, không đụng Drive). Trong một `$transaction`: đọc tên
 * file đang gắn (lọc `task.userId`), `deleteMany` cùng điều kiện, xoá được (count > 0) → ghi `task_updated`
 * "Bỏ liên kết <tên>" (`createdAt = now`) và trả `true`.
 *
 * `false` khi công việc không có, của người khác, hoặc file chưa gắn — không phân biệt, không xoá, không
 * ghi; cũng `false` (không ghi) khi request khác xoá trước giữa bước đọc và bước xoá (count 0).
 * Lỗi trong transaction (kể cả ghi activity) → rollback, ném lại.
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
export interface DriveFileName {
  id: string;
  name: string;
}

/**
 * Cập nhật `TaskFile.name` của các file gắn vào công việc của người dùng khi tên trên Drive đã đổi (T082).
 * Chỉ đọc / ghi DB, không gọi Google: nhận tên từ danh sách file mà `GET /api/files` vừa lấy. Bỏ qua tên
 * rỗng và id lặp (lấy tên đầu tiên); tối đa `MAX_NAME_SYNC_FILES` file. Mọi truy vấn lọc `task.userId`, và
 * chỉ ghi dòng có tên khác nên lần gọi không có gì đổi không ghi gì. Trả số dòng `TaskFile` đã đổi tên.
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
