import { isApiTimeoutError } from "@/core/http/api-envelope";
import { DRIVE_NOT_CONNECTED_CODE, DRIVE_NOT_CONNECTED_MESSAGE } from "@/shared/utils/drive-files";
import { ApiRequestError } from "./drive-files-api";
import { SESSION_EXPIRED_MESSAGE } from "./drive-files-state";

// Phần thuần của nút "Bỏ gắn" lối tắt ở khối file theo phạm vi (T035 · P4): chọn câu toast theo lỗi và
// quyết định có làm mới danh sách không. Theo khuôn `task-files-state.ts` (câu lỗi nằm cạnh feature).

export const UNLINK_ERROR_MESSAGES = {
  notConnected: DRIVE_NOT_CONNECTED_MESSAGE,
  notFound: "File này đã được bỏ gắn trước đó",
  unauthorized: SESSION_EXPIRED_MESSAGE,
  timeout: "File có thể đã được bỏ gắn — máy chủ phản hồi quá lâu, danh sách đang được tải lại.",
  upstream: "Google Drive đang lỗi hoặc phản hồi chậm. File có thể đã được bỏ gắn — danh sách đang được tải lại.",
  generic: "Không bỏ gắn được file, vui lòng thử lại sau",
} as const;

/** 502: Google lỗi hoặc server hết hạn tổng. */
function isBadGateway(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 502;
}

/** Quá hạn chờ hoặc 502: lối tắt vẫn có thể đã được gỡ (như `isOutcomeUnknown`). */
function isUnlinkOutcomeUnknown(error: unknown): boolean {
  return isApiTimeoutError(error) || isBadGateway(error);
}

/**
 * Câu toast khi bỏ gắn lỗi: 403 `drive_not_connected` → chưa kết nối; 404 → đã gỡ rồi; 401 → hết phiên;
 * quá hạn chờ → có thể đã bỏ gắn (máy chủ chậm); 502 → có thể đã bỏ gắn (Drive lỗi / chậm); còn lại (503, lỗi mạng…) → thử lại sau. Không hiện thông điệp kỹ
 * thuật của server.
 */
export function unlinkErrorMessage(error: unknown): string {
  if (isApiTimeoutError(error)) return UNLINK_ERROR_MESSAGES.timeout;
  if (isBadGateway(error)) return UNLINK_ERROR_MESSAGES.upstream;
  if (!(error instanceof ApiRequestError)) return UNLINK_ERROR_MESSAGES.generic;
  if (error.status === 403 && error.code === DRIVE_NOT_CONNECTED_CODE) return UNLINK_ERROR_MESSAGES.notConnected;
  if (error.status === 404) return UNLINK_ERROR_MESSAGES.notFound;
  if (error.status === 401) return UNLINK_ERROR_MESSAGES.unauthorized;
  return UNLINK_ERROR_MESSAGES.generic;
}

/** 404 (lối tắt đã gỡ ở nơi khác) hoặc kết quả chưa rõ (server có thể đã gỡ) → vẫn làm mới danh sách. */
export function unlinkErrorRefreshesList(error: unknown): boolean {
  return isUnlinkOutcomeUnknown(error) || (error instanceof ApiRequestError && error.status === 404);
}
