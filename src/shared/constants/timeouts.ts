// Hạn chờ thống nhất (T066): trình duyệt chờ API bao lâu, server cho phần gọi Google của một request bao lâu.

/** Hạn chờ mặc định phía client cho request đọc (GET). */
export const API_READ_TIMEOUT_MS = 15_000;
/** Hạn chờ phía client cho request ghi chỉ chạm DB, ngoài workspace. */
export const API_WRITE_TIMEOUT_MS = 20_000;
/** Hạn chờ phía client cho request ghi của workspace (`sendWorkspaceRequest`). */
export const WORKSPACE_WRITE_TIMEOUT_MS = 30_000;
/** Hạn phía client phải lớn hơn hạn tổng phía server của cùng route ít nhất chừng này. */
export const CLIENT_TIMEOUT_MARGIN_MS = 10_000;

/** `error.code` của lỗi quá hạn phía client. */
export const API_TIMEOUT_CODE = "timeout";
/** Câu báo khi request đọc quá hạn. */
export const API_READ_TIMEOUT_MESSAGE = "Máy chủ phản hồi quá lâu";
/** Câu báo khi request ghi quá hạn: server có thể đã làm xong. */
export const API_WRITE_TIMEOUT_MESSAGE =
  "Máy chủ phản hồi quá lâu. Thay đổi có thể đã được lưu — dữ liệu đang được tải lại từ máy chủ.";

/**
 * Hạn tổng còn dưới mức này thì không bắt đầu `files.create` (tạo file, gắn lối tắt): Google dễ tạo xong
 * sau khi ta đã trả 502.
 */
export const MIN_CREATE_FILE_BUDGET_MS = 3000;

/** Hạn tổng phía server cho phần gọi Google của mỗi route. Khoá: `"<METHOD> <đường dẫn route>"`. */
export const GOOGLE_ROUTE_DEADLINE_MS = {
  "GET /api/files": 18_000,
  "POST /api/files": 25_000,
  "POST /api/files/attach": 25_000,
  "DELETE /api/files/[id]": 10_000,
  "GET /api/files/counts": 10_000,
  "GET /api/drive/storage": 10_000,
  "GET /api/drive/picker-token": 10_000,
  "GET /api/calendar/events": 10_000,
  "GET /api/calendar/today": 10_000,
  "GET /api/gmail/unread": 10_000,
  "POST /api/tasks/[id]/files": 10_000,
  "PUT /api/tasks/[id]/calendar": 15_000,
  "DELETE /api/tasks/[id]/calendar": 10_000,
  "PATCH /api/tasks/[id]": 5_000,
  "DELETE /api/tasks/[id]": 5_000,
  "POST /api/spaces": 10_000,
  "PATCH /api/spaces/[id]": 10_000,
  "POST /api/spaces/[id]/projects": 20_000,
  "PATCH /api/projects/[id]": 10_000,
} as const;

/** Route có gọi Google trong lúc request còn chạy. */
export type GoogleRouteKey = keyof typeof GOOGLE_ROUTE_DEADLINE_MS;

/** Hạn chờ phía client của cùng các route trên. */
export const GOOGLE_ROUTE_CLIENT_TIMEOUT_MS = {
  "GET /api/files": 28_000,
  "POST /api/files": 40_000,
  "POST /api/files/attach": 40_000,
  "DELETE /api/files/[id]": 20_000,
  "GET /api/files/counts": 20_000,
  "GET /api/drive/storage": 20_000,
  "GET /api/drive/picker-token": 20_000,
  "GET /api/calendar/events": 20_000,
  "GET /api/calendar/today": 20_000,
  "GET /api/gmail/unread": 20_000,
  "POST /api/tasks/[id]/files": 20_000,
  "PUT /api/tasks/[id]/calendar": WORKSPACE_WRITE_TIMEOUT_MS,
  "DELETE /api/tasks/[id]/calendar": WORKSPACE_WRITE_TIMEOUT_MS,
  "PATCH /api/tasks/[id]": WORKSPACE_WRITE_TIMEOUT_MS,
  "DELETE /api/tasks/[id]": WORKSPACE_WRITE_TIMEOUT_MS,
  "POST /api/spaces": WORKSPACE_WRITE_TIMEOUT_MS,
  "PATCH /api/spaces/[id]": WORKSPACE_WRITE_TIMEOUT_MS,
  "POST /api/spaces/[id]/projects": WORKSPACE_WRITE_TIMEOUT_MS,
  "PATCH /api/projects/[id]": WORKSPACE_WRITE_TIMEOUT_MS,
} as const satisfies Record<GoogleRouteKey, number>;

/**
 * Xoá dự án: server chuyển file về thư mục không gian ở nền, sau response, tối đa 30 s
 * (`MOVE_TOTAL_TIMEOUT_MS`). Tải lại file Drive ở hai mốc: thường đã xong, và chắc chắn đã dừng (T130).
 */
export const DRIVE_MOVE_RELOAD_DELAYS_MS: readonly number[] = [10_000, 35_000];

/** Tới mốc mà danh sách đang tải trang kế tiếp: thử lại sau khoảng này. */
export const DRIVE_RELOAD_RETRY_MS = 5_000;
