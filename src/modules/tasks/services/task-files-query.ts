import { shouldRetryApiQuery } from "@/core/http/api-envelope";
import type { TaskFileItem } from "@/shared/types/types";
import { fetchTaskFiles } from "./task-files-api";

// Tuỳ chọn TanStack Query cho danh sách file Drive đã gắn vào một công việc (T033). Khoá riêng theo id
// công việc; không chia cache với khoá nào khác (một khoá = một `queryFn` = một lớp lỗi `ApiEnvelopeError`).

/** Tiền tố khoá file của công việc. */
export const TASK_FILES_QUERY_KEY_PREFIX = "task-files";

/** `["task-files", taskId]`. */
export function taskFilesQueryKey(taskId: string) {
  return [TASK_FILES_QUERY_KEY_PREFIX, taskId] as const;
}

/** `GET /api/tasks/[id]/files`; quá hạn phía client và 4xx không thử lại, 5xx / lỗi mạng thử lại tối đa 1 lần. */
export function taskFilesQueryOptions(taskId: string) {
  return {
    queryKey: taskFilesQueryKey(taskId),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<TaskFileItem[]> => fetchTaskFiles(taskId, signal),
    retry: shouldRetryApiQuery,
  };
}
