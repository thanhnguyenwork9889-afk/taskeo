import { ApiEnvelopeError, shouldRetryApiQuery } from "@/components/layout/api-envelope";
import { CREATE_DOC_TIMEOUT_CODE } from "@/components/layout/create-doc-api";
import type { TaskFileItem } from "@/domain/types";
import { fetchTaskFiles } from "./task-files-api";

// Tuỳ chọn TanStack Query cho danh sách file Drive đã gắn vào một công việc (T033). Khoá riêng theo id
// công việc; không chia cache với khoá nào khác (một khoá = một `queryFn` = một lớp lỗi `ApiEnvelopeError`).

/** Tiền tố khoá file của công việc. */
export const TASK_FILES_QUERY_KEY_PREFIX = "task-files";

/** `["task-files", taskId]`. */
export function taskFilesQueryKey(taskId: string) {
  return [TASK_FILES_QUERY_KEY_PREFIX, taskId] as const;
}

/**
 * `retry` của query danh sách file (T042 · P6). Quá hạn phía client (`ApiEnvelopeError` status 0, code
 * `CREATE_DOC_TIMEOUT_CODE`) không thử lại: `fetchTaskFiles` đã chờ đủ hạn, thử lại chỉ nhân đôi thời gian chờ
 * trước khi hiện khối lỗi. Lỗi khác theo `shouldRetryApiQuery` (4xx không thử lại, 5xx / lỗi mạng tối đa 1 lần).
 */
export function shouldRetryTaskFilesQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiEnvelopeError && error.status === 0 && error.code === CREATE_DOC_TIMEOUT_CODE) return false;
  return shouldRetryApiQuery(failureCount, error);
}

/** `GET /api/tasks/[id]/files`; quá hạn phía client và 4xx không thử lại, 5xx / lỗi mạng thử lại tối đa 1 lần. */
export function taskFilesQueryOptions(taskId: string) {
  return {
    queryKey: taskFilesQueryKey(taskId),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<TaskFileItem[]> => fetchTaskFiles(taskId, signal),
    retry: shouldRetryTaskFilesQuery,
  };
}
