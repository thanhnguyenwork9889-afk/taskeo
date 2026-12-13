import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import { ApiRequestError } from "./drive-files-api";
import { SESSION_EXPIRED_MESSAGE } from "./drive-files-state";

// Phần thuần của nút "Bỏ gắn" lối tắt ở khối file theo phạm vi (T035 · P4): chọn câu toast theo lỗi và
// quyết định có làm mới danh sách không. Theo khuôn `task-files-state.ts` (câu lỗi nằm cạnh feature).

export const UNLINK_ERROR_MESSAGES = {
  notConnected: "Bạn chưa kết nối Google Drive",
  notFound: "File này đã được bỏ gắn trước đó",
  unauthorized: SESSION_EXPIRED_MESSAGE,
  generic: "Không bỏ gắn được file, vui lòng thử lại sau",
} as const;

/**
 * Câu toast khi bỏ gắn lỗi: 403 `drive_not_connected` → chưa kết nối; 404 → đã gỡ rồi; 401 → hết phiên;
 * còn lại (502, 503, lỗi mạng…) → thử lại sau. Không hiện thông điệp kỹ thuật của server.
 */
export function unlinkErrorMessage(error: unknown): string {
  if (!(error instanceof ApiRequestError)) return UNLINK_ERROR_MESSAGES.generic;
  if (error.status === 403 && error.code === DRIVE_NOT_CONNECTED_CODE) return UNLINK_ERROR_MESSAGES.notConnected;
  if (error.status === 404) return UNLINK_ERROR_MESSAGES.notFound;
  if (error.status === 401) return UNLINK_ERROR_MESSAGES.unauthorized;
  return UNLINK_ERROR_MESSAGES.generic;
}

/** 404: lối tắt không còn (đã gỡ ở nơi khác) → vẫn làm mới danh sách để dòng cũ biến mất. */
export function unlinkErrorRefreshesList(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 404;
}
