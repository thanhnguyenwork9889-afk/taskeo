/** Tên tham số URL mang id công việc cần mở drawer: `/tasks?task=<id>`. */
export const TASK_QUERY_PARAM = "task";

/**
 * Đường dẫn mở thẳng chi tiết một công việc (Ctrl+K, thông báo, tên việc ở các danh sách ngoài trang Công
 * việc).
 */
export function taskHref(id: string): string {
  return `/tasks?${TASK_QUERY_PARAM}=${encodeURIComponent(id)}`;
}
