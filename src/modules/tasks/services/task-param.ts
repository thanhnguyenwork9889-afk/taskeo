import { TASK_QUERY_PARAM } from "@/shared/constants/task-query-param";

// Parser `?task=` của trang /tasks: hộp thoại tìm kiếm Ctrl+K mở một công việc bằng cách điều hướng tới
// `/tasks?task=<id>`, `TasksView` đọc tham số đó để mở drawer chi tiết.

/** Tên tham số mang id công việc. */
export { TASK_QUERY_PARAM };

/**
 * Các giá trị `?task=` (`useSearchParams().getAll`) → id công việc cần mở, hoặc `null` khi không có yêu cầu
 * rõ ràng:
 * - mảng rỗng (không có tham số), chuỗi rỗng hoặc chỉ khoảng trắng → `null`;
 * - gửi lặp (`?task=a&task=b`, từ 2 giá trị trở lên) → `null`, cùng luật "một tham số gửi lặp là yêu cầu
 *   không rõ ràng" mà các API route và `parseDocKindParam` đang áp dụng.
 */
export function parseTaskParam(values: readonly string[]): string | null {
  if (values.length !== 1) return null;
  const id = values[0].trim();
  return id === "" ? null : id;
}

/** Id để mở drawer: chỉ khi công việc đó có trong dữ liệu trang đang hiển thị, ngược lại `null`. */
export function selectedTaskId(param: string | null, tasks: readonly { id: string }[]): string | null {
  if (param === null || param === "") return null;
  return tasks.some((task) => task.id === param) ? param : null;
}
