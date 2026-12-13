import { TASK_QUERY_PARAM } from "@/shared/constants/task-query-param";

// Parser `?task=` của trang /tasks (T023 · P11): hộp thoại tìm kiếm Ctrl+K mở một công việc bằng
// cách điều hướng tới `/tasks?task=<id>`, `TasksView` đọc tham số đó để mở drawer chi tiết.
// Hàm thuần, không JSX, không "use client" — cùng khuôn `docs-params.ts` của trang /docs.

/**
 * Tên tham số mang id công việc. **Nhập lại** từ `modules/search/services/search-entries.ts` (nơi dựng href
 * `/tasks?task=<id>`) và re-export để một nguồn duy nhất quyết tên này: viết lại chuỗi "task" ở
 * đây sẽ thành bug im lặng — hộp thoại mở URL mà trang không đọc.
 */
export { TASK_QUERY_PARAM };

/**
 * Các giá trị `?task=` (`useSearchParams().getAll`) → id công việc cần mở, hoặc `null` khi không
 * có yêu cầu rõ ràng:
 * - mảng rỗng (không có tham số), chuỗi rỗng hoặc chỉ khoảng trắng → `null`;
 * - **gửi lặp** (`?task=a&task=b`, từ 2 giá trị trở lên) → `null`, cùng luật "một tham số gửi lặp
 *   là yêu cầu không rõ ràng" mà các API route và `parseDocKindParam` đang áp dụng.
 *
 * Trả về **nguyên văn** giá trị (chỉ cắt khoảng trắng hai đầu): không kiểm độ dài hay định dạng
 * id — đó là việc của server. Id lạ chỉ đơn giản không khớp dữ liệu đang hiển thị
 * (`selectedTaskId` → `null`). Không sửa mảng đầu vào.
 */
export function parseTaskParam(values: readonly string[]): string | null {
  if (values.length !== 1) return null;
  const id = values[0].trim();
  return id === "" ? null : id;
}

/**
 * Id để mở drawer: chỉ khi công việc đó có trong dữ liệu trang **đang hiển thị**, ngược lại
 * `null`.
 *
 * Từ T029 (dòng T59), ở chế độ `configured` `tasks` lấy từ API (`ApiWorkspaceProvider`), nên id
 * thật từ DB (vd. chọn công việc trong Ctrl+K) mở được drawer; ở demo là id của store localStorage.
 * Id không có trong dữ liệu (đã xoá, của người khác, gõ tay) → `null`, không phải lỗi: không
 * `notFound()`, không thông báo.
 */
export function selectedTaskId(param: string | null, tasks: readonly { id: string }[]): string | null {
  if (param === null || param === "") return null;
  return tasks.some((task) => task.id === param) ? param : null;
}
