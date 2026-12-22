import { ApiEnvelopeError, isRecord, requestJson, shouldRetryApiQuery } from "@/core/http/api-envelope";

// Gọi `GET /api/gmail/unread` từ trình duyệt (T096). Dùng `requestJson` chung: phản hồi `{ data: { unread } }`
// được kiểm lại ở đây, sai hình dạng → `ApiEnvelopeError`.

export const GMAIL_UNREAD_PATH = "/api/gmail/unread";

/** `{ data: { unread: số nguyên ≥ 0 } }` → số thư; sai hình dạng → `null`. */
export function unreadFromBody(body: unknown): number | null {
  if (!isRecord(body) || !isRecord(body.data)) return null;
  const { unread } = body.data;
  return typeof unread === "number" && Number.isSafeInteger(unread) && unread >= 0 ? unread : null;
}

export function fetchUnreadMail(signal?: AbortSignal): Promise<number> {
  return requestJson(GMAIL_UNREAD_PATH, { method: "GET", signal }, unreadFromBody);
}

/** Server đã trả lời (4xx) hoặc quá hạn thì không retry; 5xx / lỗi mạng thử lại một lần. */
export const shouldRetryGmailUnread = shouldRetryApiQuery;

export { ApiEnvelopeError };
