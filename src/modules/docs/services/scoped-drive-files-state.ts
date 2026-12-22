import type { DriveFileCount, DriveFileCounts, DriveFileItem } from "@/shared/types/types";
import type { DriveFilesParams } from "./drive-files-api";

// Phần thuần của khối file Drive theo phạm vi (T034): tham số truy vấn, dòng phụ, chuỗi số đếm.

/** Khối đang hiện file của một không gian hay một dự án (id DB). */
export type DriveFileScope = { kind: "space"; spaceId: string } | { kind: "project"; projectId: string };

/** Giới hạn trên của `GET /api/files` (chưa phân trang). */
export const SCOPED_FILES_LIMIT = 100;

/** Số hàng khung chờ của khối file theo phạm vi (trang không gian, trang dự án, bên trong khối). */
export const SCOPED_FILES_SKELETON_ROWS = 3;

/** Nhãn số đếm khi chưa có dữ liệu (đang tải / lỗi / chưa kết nối / thiếu). */
export const NO_COUNT = "–";

/**
 * Tham số `GET /api/files` theo phạm vi. Danh sách và số đếm đều đi qua hàm này nên tạo ra **cùng**
 * query key (`driveFilesQueryKey`) — một lần gọi API, cùng được invalidate. Thứ tự key cố định
 * `spaceId | projectId` → `limit` cho dễ đọc; TanStack tự sắp key khi băm nên thứ tự không đổi hash.
 */
export function scopedDriveFilesParams(scope: DriveFileScope): DriveFilesParams {
  if (scope.kind === "space") return { spaceId: scope.spaceId, limit: SCOPED_FILES_LIMIT };
  return { projectId: scope.projectId, limit: SCOPED_FILES_LIMIT };
}

/** Dòng phụ: không gian → tên dự án / "Không gắn dự án"; dự án → "Gắn từ Drive" (lối tắt) / "Tài liệu Drive". */
export function scopedFileSubtitle(file: DriveFileItem, scope: DriveFileScope): string {
  if (scope.kind === "space") return file.projectName ?? "Không gắn dự án";
  return file.shortcut ? "Gắn từ Drive" : "Tài liệu Drive";
}

/** Nhãn của một số đếm: chạm trần ("capped") → "N+"; chưa có (undefined) → "–". */
export function countLabel(entry: DriveFileCount | undefined): string {
  if (!entry) return NO_COUNT;
  return entry.capped ? `${entry.count}+` : String(entry.count);
}

/**
 * Nhãn số đếm của một phạm vi từ bản đồ số đếm: không gian → `counts.spaces[id]`, dự án →
 * `counts.projects[id]`. Thiếu khỏi bản đồ (không gian bị bỏ vì vượt trần) / chưa có dữ liệu → "–";
 * chạm trần → "N+". Chỉ dùng khi query đã thành công; đang tải / lỗi / chưa kết nối do nơi gọi hiện "–".
 */
export function scopedCountLabel(counts: DriveFileCounts | undefined, scope: DriveFileScope): string {
  if (!counts) return NO_COUNT;
  const [map, id] = scope.kind === "space" ? [counts.spaces, scope.spaceId] : [counts.projects, scope.projectId];
  return countLabel(Object.hasOwn(map, id) ? map[id] : undefined);
}
