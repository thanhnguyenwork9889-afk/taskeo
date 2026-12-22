// Phần thuần dùng chung server + client cho thẻ Gmail (T096): mã lỗi, liên kết mở Gmail, và đọc số thư chưa đọc từ
// nhãn INBOX. Không phụ thuộc React / Node.

/** `error.code` của `GET /api/gmail/unread` khi user chưa cấp `gmail.labels` (hoặc token bị thu hồi). */
export const GMAIL_NOT_CONNECTED_CODE = "gmail_not_connected";

/** Hộp thư đến của tài khoản Google đang đăng nhập trên trình duyệt (`u/0` = tài khoản mặc định). */
export const GMAIL_INBOX_URL = "https://mail.google.com/mail/u/0/#inbox";

/** Nhãn hệ thống của hộp thư đến trong `users.labels.get`. */
export const GMAIL_INBOX_LABEL_ID = "INBOX";

/** Số thư chưa đọc đạt mức này thì hiện "N+" cho gọn (Gmail có thể có hàng chục nghìn). */
export const GMAIL_UNREAD_DISPLAY_CAP = 999;

/**
 * Số thư chưa đọc từ phản hồi `users.labels.get` của INBOX (`messagesUnread`). Thiếu / không phải số nguyên
 * không âm → `null` (coi như phản hồi sai, không đoán là 0).
 */
export function unreadFromLabel(label: unknown): number | null {
  if (typeof label !== "object" || label === null) return null;
  const value = (label as { messagesUnread?: unknown }).messagesUnread;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** "0", "12", "999+" cho số thư chưa đọc. */
export function unreadLabel(count: number): string {
  return count > GMAIL_UNREAD_DISPLAY_CAP ? `${GMAIL_UNREAD_DISPLAY_CAP}+` : String(count);
}
