import { fetchUnreadMail, shouldRetryGmailUnread } from "./gmail-unread-api";

// Tuỳ chọn TanStack Query cho thẻ Gmail (T096). Key đặt ngay đây: chỉ thẻ này dùng.

/** Số thư chưa đọc đổi liên tục nhưng thẻ chỉ là gợi ý: 2 phút để không gọi lại mỗi lần đổi trang. */
export const GMAIL_UNREAD_STALE_TIME_MS = 2 * 60_000;

export const GMAIL_UNREAD_QUERY_KEY = ["gmail-unread"] as const;

export interface GmailUnreadQueryInput {
  isDemo: boolean;
  gmailConnected: boolean;
}

/** Chỉ bật (`enabled`) khi configured + đã cấp quyền Gmail. */
export function gmailUnreadQueryOptions({ isDemo, gmailConnected }: GmailUnreadQueryInput) {
  return {
    queryKey: GMAIL_UNREAD_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<number> => fetchUnreadMail(signal),
    retry: shouldRetryGmailUnread,
    staleTime: GMAIL_UNREAD_STALE_TIME_MS,
    enabled: !isDemo && gmailConnected,
  };
}
