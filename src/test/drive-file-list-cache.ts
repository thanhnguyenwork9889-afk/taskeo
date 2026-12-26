import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { driveFilesQueryKey } from "@/shared/constants/query-keys";
import {
  SEARCH_FILES_QUERY_KEY,
  SEARCH_PROJECTS_QUERY_KEY,
  SEARCH_SPACES_QUERY_KEY,
  SEARCH_TASKS_QUERY_KEY,
} from "@/modules/search/services/search-query";

/** Các query phải bị invalidate sau một lần ghi file Drive. */
export const DRIVE_LIST_KEYS: readonly QueryKey[] = [driveFilesQueryKey({ limit: 100 }), SEARCH_FILES_QUERY_KEY];
/** Các query không được chạm. */
export const OTHER_SEARCH_KEYS: readonly QueryKey[] = [SEARCH_TASKS_QUERY_KEY, SEARCH_SPACES_QUERY_KEY, SEARCH_PROJECTS_QUERY_KEY];

/** Đặt dữ liệu rỗng cho cả năm query (không observer nên invalidate chỉ đánh dấu, không refetch). */
export function seedDriveListCache(client: QueryClient): void {
  for (const key of [...DRIVE_LIST_KEYS, ...OTHER_SEARCH_KEYS]) client.setQueryData(key, []);
}

export function isInvalidated(client: QueryClient, key: QueryKey): boolean | undefined {
  return client.getQueryState(key)?.isInvalidated;
}
