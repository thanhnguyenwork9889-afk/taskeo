import type { TaskFileItem } from "@/shared/types/types";
import { DRIVE_FILE_UNNAMED, docKindFromMime, driveEditUrl } from "@/shared/utils/drive-files";

// Hàm thuần cho file gắn vào công việc (T028): đổi dòng `TaskFile` từ DB → `TaskFileItem` phía client.

/** Số file tối đa gắn vào một công việc. */
export const MAX_FILES_PER_TASK = 50;

/** `error.code` của API: công việc đã có `MAX_FILES_PER_TASK` file. */
export const TOO_MANY_FILES_CODE = "too_many_files";

/** Dòng `TaskFile` từ DB (tương thích model Prisma, không phụ thuộc Prisma). */
export interface TaskFileRecord {
  driveFileId: string;
  name: string;
  mimeType: string;
  createdAt: Date;
}

/**
 * Dòng `TaskFile` → `TaskFileItem`. mimeType khác Docs / Sheets / Slides → `null`; tên trống →
 * `DRIVE_FILE_UNNAMED` (như `toDriveFileItem`); `url` `null` khi `driveFileId` không hợp lệ.
 */
export function taskFileItemFromRecord(record: TaskFileRecord): TaskFileItem | null {
  const kind = docKindFromMime(record.mimeType);
  if (!kind) return null;
  return {
    driveFileId: record.driveFileId,
    name: record.name.trim() ? record.name : DRIVE_FILE_UNNAMED,
    kind,
    url: driveEditUrl(kind, record.driveFileId),
    createdAt: record.createdAt.toISOString(),
  };
}

/** Đổi danh sách dòng `TaskFile`, bỏ dòng mimeType lạ, giữ thứ tự. Không sửa `records`. */
export function taskFileItemsFromRecords(records: readonly TaskFileRecord[]): TaskFileItem[] {
  return records.map(taskFileItemFromRecord).filter((item) => item !== null);
}
