import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { driveFilesQueryKey } from "@/shared/constants/query-keys";
import {
  SEARCH_FILES_QUERY_KEY,
  SEARCH_PROJECTS_QUERY_KEY,
  SEARCH_SPACES_QUERY_KEY,
  SEARCH_TASKS_QUERY_KEY,
} from "@/modules/search/services/search-query";

// Cache mẫu cho test hook của ba chỗ ghi file Drive (T037 · P2): tạo / gắn / bỏ gắn phải invalidate mọi
// danh sách file Drive — kể cả `["search","files"]` của Ctrl+K — mà không chạm ba nguồn tìm kiếm khác.

/**
 * Các query phải bị invalidate sau một lần ghi file Drive. Liệt kê tay có chủ ý, không gọi
 * `driveFileListKeys()`: nếu hàm nguồn sai thì test phải đỏ chứ không sai theo.
 */
export const DRIVE_LIST_KEYS: readonly QueryKey[] = [driveFilesQueryKey({ limit: 100 }), SEARCH_FILES_QUERY_KEY];
/** Các query không được chạm. */
export const OTHER_SEARCH_KEYS: readonly QueryKey[] = [SEARCH_TASKS_QUERY_KEY, SEARCH_SPACES_QUERY_KEY, SEARCH_PROJECTS_QUERY_KEY];

/** Đặt dữ liệu rỗng cho cả năm query (không observer nên invalidate chỉ đánh dấu, không refetch). */
export function seedDriveListCache(client: QueryClient): void {
  for (const key of [...DRIVE_LIST_KEYS, ...OTHER_SEARCH_KEYS]) client.setQueryData(key, []);
}

/** `isInvalidated` của một query đã seed. */
export function isInvalidated(client: QueryClient, key: QueryKey): boolean | undefined {
  return client.getQueryState(key)?.isInvalidated;
}
