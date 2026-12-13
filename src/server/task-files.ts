import "server-only";
import { activityRows } from "@/shared/utils/activity-record";
import { docKindFromMime } from "@/shared/utils/drive-files";
import { MAX_FILES_PER_TASK, taskFileItemFromRecord, taskFileItemsFromRecords } from "@/domain/task-files";
import { taskFileLinkMessage, taskFileUnlinkMessage } from "@/shared/utils/task-update-message";
import type { TaskFileItem } from "@/shared/types/types";
import type { AttachTaskFileInput } from "@/shared/schemas/validation";
import { prisma } from "@/core/db";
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

/** Lỗi vi phạm unique của Prisma (`P2002`); kiểm `code` để không phải import lớp lỗi của Prisma. */
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}

/** Lỗi khoá ngoại của Prisma (`P2003`); kiểm `code` để không phải import lớp lỗi của Prisma. */
function isForeignKeyViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2003";
}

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
