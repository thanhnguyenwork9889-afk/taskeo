import type { WorkspaceActionResult } from "@/modules/workspace";

type SaveFailure = Extract<WorkspaceActionResult<unknown>, { ok: false }>;

const UNAUTHORIZED = 401;
const TOO_MANY_REQUESTS = 429;
const CLIENT_ERROR_MIN = 400;
const SERVER_ERROR_MIN = 500;

/**
 * Lỗi lưu nào thì thử lại đúng chữ đó còn có ích (TC43): mất mạng (không có `status`), quá hạn phía client
 * (`status` 0), phản hồi 2xx / 3xx không đúng dạng (trang đăng nhập của Wi-Fi công cộng), phiên hết hạn, gọi quá nhanh, server lỗi. Các 4xx khác là server từ chối nội dung hoặc bản
 * ghi đã mất: gửi lại vẫn hỏng.
 */
export function isRetryableSaveFailure({ status }: Pick<SaveFailure, "status">): boolean {
  if (status === undefined || status < CLIENT_ERROR_MIN) return true;
  return status === UNAUTHORIZED || status === TOO_MANY_REQUESTS || status >= SERVER_ERROR_MIN;
}
