import "server-only";

// Số thư chưa đọc của INBOX (T096). Chỉ gọi `users.labels.get` với scope `gmail.labels` (non-sensitive): không
// đọc được tiêu đề, người gửi hay nội dung thư. Khuôn của `calendar-events.ts`: kiểm scope trước khi nạp
// `googleapis`, một hạn tổng, không bao giờ ném, log đúng một dòng (chỉ `userId` + tên lỗi đã phân loại).
//
// Chỉ import **kiểu** từ `googleapis`: bị xoá lúc compile, nên chế độ demo / chưa cấp quyền không nạp thư viện.
import type { gmail_v1 } from "googleapis";

import { runWithDeadline } from "@/core/google/deadline";
import { classifyDriveError, driveErrorLogFields, isRequestAbortedError, isSilentDriveError } from "@/core/google/drive-errors";
import { hasGoogleScope } from "@/core/google/granted-scopes";
import { GOOGLE_SCOPES } from "@/core/google/scopes";
import { GMAIL_INBOX_LABEL_ID, unreadFromLabel } from "@/shared/utils/gmail";

/** Hạn tổng cho cả chuỗi kiểm scope → lấy client → đọc nhãn. */
export const GMAIL_TOTAL_TIMEOUT_MS = 10_000;
/** Timeout cho mỗi request HTTP tới Gmail API. */
export const GMAIL_REQUEST_TIMEOUT_MS = 5_000;

const LOG_MESSAGE = "[google/gmail] Không lấy được số thư chưa đọc";

/** Chỉ phần `labels.get` của client Gmail v1 mà hàm dưới dùng (dễ giả lập trong test). */
export interface GmailLabelsClient {
  users: {
    labels: {
      get(
        params: gmail_v1.Params$Resource$Users$Labels$Get,
        options?: { signal?: AbortSignal },
      ): Promise<{ data: gmail_v1.Schema$Label }>;
    };
  };
}

export interface GmailUnreadDeps {
  /** User đã cấp scope `gmail.labels` chưa. */
  hasGmailScope(userId: string): Promise<boolean>;
  /** Client Gmail v1 theo user. Có thể ném `GoogleNotConnectedError`. */
  getGmail(userId: string): Promise<GmailLabelsClient>;
  /** Ghi đè `GMAIL_TOTAL_TIMEOUT_MS` (dùng cho test). */
  totalTimeoutMs?: number;
}

export const defaultDeps: GmailUnreadDeps = {
  hasGmailScope: (userId) => hasGoogleScope(userId, GOOGLE_SCOPES.gmailLabels),
  async getGmail(userId) {
    const { getGoogleAuth } = await import("@/core/google/client");
    const auth = await getGoogleAuth(userId);
    const { google } = await import("googleapis");
    // retry: false — googleapis mặc định retry GET khi 5xx / 429, làm request treo quá hạn tổng.
    return google.gmail({ version: "v1", auth, timeout: GMAIL_REQUEST_TIMEOUT_MS, retry: false });
  },
};

export type UnreadMailResult = { status: "ok"; unread: number } | { status: "not_connected" } | { status: "error" };

/**
 * Số thư chưa đọc trong INBOX.
 * - Chưa có scope `gmail.labels` → `not_connected`, không gọi `getGmail` (không nạp `googleapis`).
 * - `GoogleNotConnectedError` / `GoogleScopeMissingError` / token bị thu hồi → `not_connected`, không log.
 * - Phản hồi không có `messagesUnread` hợp lệ, lỗi khác hoặc quá hạn → `error`, log một dòng (không `message`).
 * Không bao giờ ném. Client bỏ request → `error`, không log.
 */
export async function getUnreadMailCount(userId: string, deps: GmailUnreadDeps = defaultDeps): Promise<UnreadMailResult> {
  const outcome = await runWithDeadline(
    async (signal): Promise<number | null> => {
      if (!(await deps.hasGmailScope(userId))) return null;
      signal.throwIfAborted();
      const gmail = await deps.getGmail(userId);
      signal.throwIfAborted();
      const { data } = await gmail.users.labels.get({ userId: "me", id: GMAIL_INBOX_LABEL_ID }, { signal });
      const unread = unreadFromLabel(data);
      if (unread === null) throw new Error("Phản hồi nhãn INBOX không có messagesUnread hợp lệ");
      return unread;
    },
    deps.totalTimeoutMs ?? GMAIL_TOTAL_TIMEOUT_MS,
    "Quá hạn lấy số thư chưa đọc từ Gmail",
  );

  if (outcome.ok) return outcome.value === null ? { status: "not_connected" } : { status: "ok", unread: outcome.value };
  if (isSilentDriveError(classifyDriveError(outcome.error).kind)) return { status: "not_connected" };
  if (!isRequestAbortedError(outcome.error)) console.error(LOG_MESSAGE, { userId, ...driveErrorLogFields(outcome.error) });
  return { status: "error" };
}
