/** Kết quả lưu một ô chữ; `status` là mã HTTP, vắng khi không nối được máy chủ. */
export type TextSaveResult = { ok: true } | { ok: false; status?: number };

const UNAUTHORIZED = 401;
const TOO_MANY_REQUESTS = 429;
const CLIENT_ERROR_MIN = 400;
const SERVER_ERROR_MIN = 500;

/**
 * Lỗi lưu nào thì thử lại đúng chữ đó còn có ích: mất mạng (không có `status`), quá hạn phía client
 * (`status` 0), phản hồi 2xx / 3xx không đúng dạng (trang đăng nhập của Wi-Fi công cộng), phiên hết hạn, gọi
 * quá nhanh, server lỗi.
 */
export function isRetryableSaveFailure({ status }: { status?: number }): boolean {
  if (status === undefined || status < CLIENT_ERROR_MIN) return true;
  return status === UNAUTHORIZED || status === TOO_MANY_REQUESTS || status >= SERVER_ERROR_MIN;
}
