import { ApiEnvelopeError } from "@/core/http/api-envelope";
import { GMAIL_NOT_CONNECTED_CODE } from "@/shared/utils/gmail";

// Trạng thái hiển thị của thẻ Gmail (T096): hàm thuần, test không cần React.

export type GmailViewState = "demo" | "connect" | "loading" | "error" | "ready";

export interface GmailViewStateInput {
  isDemo: boolean;
  gmailConnected: boolean;
  status: "pending" | "error" | "success";
  error: unknown;
  hasData: boolean;
}

/** API báo 403 `gmail_not_connected` giữa phiên (quyền bị thu hồi ở Google) → mời kết nối lại. */
export function isGmailNotConnectedError(error: unknown): boolean {
  return error instanceof ApiEnvelopeError && error.status === 403 && error.code === GMAIL_NOT_CONNECTED_CODE;
}

/**
 * demo → ẩn thẻ; chưa cấp quyền (theo phiên, hoặc API báo 403 `gmail_not_connected`) → lời mời kết nối; lỗi khi
 * chưa có dữ liệu → lỗi; đang tải → khung chờ; còn lại → số thư. Có dữ liệu cũ rồi mà lần làm mới lỗi vẫn hiện số cũ.
 */
export function gmailViewState({ isDemo, gmailConnected, status, error, hasData }: GmailViewStateInput): GmailViewState {
  if (isDemo) return "demo";
  if (!gmailConnected || isGmailNotConnectedError(error)) return "connect";
  if (status === "error" && !hasData) return "error";
  if (!hasData) return "loading";
  return "ready";
}

export interface GmailErrorInfo {
  message: string;
  canRetry: boolean;
}

/** Câu giải thích lỗi và có cho "Thử lại" không: 401 hết phiên / 4xx khác không thử lại được. */
export function gmailErrorInfo(error: unknown): GmailErrorInfo {
  if (error instanceof ApiEnvelopeError && error.status === 401) {
    return { message: "Phiên đăng nhập đã hết hạn. Hãy tải lại trang và đăng nhập lại.", canRetry: false };
  }
  if (error instanceof ApiEnvelopeError && error.status >= 400 && error.status < 500) {
    return { message: error.message, canRetry: false };
  }
  return { message: "Google Gmail đang lỗi hoặc phản hồi chậm. Hãy thử lại sau ít phút.", canRetry: true };
}
