import { queryOptions } from "@tanstack/react-query";
import { isRecord, requestJson, shouldRetryApiQuery } from "@/core/http/api-envelope";
import { DRIVE_FILES_QUERY_KEY } from "@/shared/constants/query-keys";
import { GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";
import type { DriveFileCount, DriveFileCounts } from "@/shared/types/types";

// Số file Drive của mọi không gian / dự án qua MỘT request `GET /api/files/counts` (T117). Dùng cho
// badge / thẻ thống kê / hộp thoại xoá; danh sách file vẫn đi qua `GET /api/files` (`use-drive-files`).

export const DRIVE_FILE_COUNTS_PATH = "/api/files/counts";
/** Dưới tiền tố `drive-files` nên mọi chỗ invalidate `DRIVE_FILES_QUERY_KEY` tự làm mới số đếm. */
export const DRIVE_FILE_COUNTS_QUERY_KEY = [...DRIVE_FILES_QUERY_KEY, "counts"] as const;
export const DRIVE_FILE_COUNTS_STALE_MS = 60_000;

function countFromValue(value: unknown): DriveFileCount | null {
  if (!isRecord(value)) return null;
  const { count, capped } = value;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0) return null;
  if (typeof capped !== "boolean") return null;
  return { count, capped };
}

function countMapFromValue(value: unknown): Record<string, DriveFileCount> | null {
  if (!isRecord(value)) return null;
  const result: Record<string, DriveFileCount> = {};
  for (const [id, entry] of Object.entries(value)) {
    const parsed = countFromValue(entry);
    if (!parsed) return null;
    result[id] = parsed;
  }
  return result;
}

/** `{ data: { spaces, projects } }` → số đếm (bỏ trường thừa); sai hình dạng → `null`. */
function countsFromBody(body: unknown): DriveFileCounts | null {
  if (!isRecord(body) || !isRecord(body.data)) return null;
  const spaces = countMapFromValue(body.data.spaces);
  const projects = countMapFromValue(body.data.projects);
  return spaces && projects ? { spaces, projects } : null;
}

/** Tải số file của mọi không gian / dự án. Lỗi → `ApiEnvelopeError` (status + `code`, ví dụ 403 `drive_not_connected`). */
export function fetchDriveFileCounts(signal?: AbortSignal): Promise<DriveFileCounts> {
  return requestJson(DRIVE_FILE_COUNTS_PATH, { signal }, countsFromBody, {
    timeoutMs: GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["GET /api/files/counts"],
  });
}

/** Options của query số đếm; dùng chung cho mọi nơi hiện số để cùng một cache / một request. */
export function driveFileCountsQueryOptions() {
  return queryOptions({
    queryKey: [...DRIVE_FILE_COUNTS_QUERY_KEY],
    queryFn: ({ signal }) => fetchDriveFileCounts(signal),
    retry: shouldRetryApiQuery,
    staleTime: DRIVE_FILE_COUNTS_STALE_MS,
  });
}
