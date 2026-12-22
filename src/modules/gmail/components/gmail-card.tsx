"use client";

import { Suspense } from "react";
import { AlertTriangle, ExternalLink, Mail, RotateCw } from "lucide-react";
import { GmailConnectPrompt } from "@/modules/auth";
import { card, cx, primaryButton, secondaryButton } from "@/shared/components/ui/styles";
import { GMAIL_INBOX_URL, unreadLabel } from "@/shared/utils/gmail";
import { useGmailUnread } from "../hooks/use-gmail-unread";
import { gmailErrorInfo } from "../services/gmail-unread-state";

/**
 * Thẻ Gmail ở Tổng quan (T096): số thư chưa đọc của hộp thư đến + nút mở Gmail (tab mới). Chế độ demo không
 * có Google nên không hiện thẻ. Thân gọi `useViewer()` nên phải nằm trong `<Suspense>` riêng (như thẻ lịch).
 */
export function GmailCard() {
  return (
    <section className={cx(card, "flex flex-col px-5 pb-5 pt-4")}>
      <h2 className="mb-3 text-lg font-semibold">Gmail</h2>
      <Suspense fallback={<GmailSkeleton />}>
        <GmailBody />
      </Suspense>
    </section>
  );
}

function GmailSkeleton() {
  return <div role="status" aria-label="Đang tải số thư chưa đọc" className="h-16 animate-pulse rounded-lg bg-brand-faint" />;
}

function GmailBody() {
  const { state, unread, error, retry, retrying } = useGmailUnread();
  switch (state) {
    case "demo":
      return <p className="py-3 text-sm text-muted">Đăng nhập bằng Google để xem số thư chưa đọc. Chế độ demo không có Gmail.</p>;
    case "connect":
      return <GmailConnectPrompt />;
    case "loading":
      return <GmailSkeleton />;
    case "error":
      return <GmailError error={error} onRetry={retry} retrying={retrying} />;
    case "ready":
      return <GmailUnreadView unread={unread} />;
  }
}

function GmailUnreadView({ unread }: { unread: number }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-700">
          <Mail className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[28px] font-semibold leading-none">{unreadLabel(unread)}</p>
          <p className="mt-1 text-sm text-muted">{unread === 0 ? "Không có thư chưa đọc" : "thư chưa đọc"}</p>
        </div>
      </div>
      <a href={GMAIL_INBOX_URL} target="_blank" rel="noopener noreferrer" className={cx(primaryButton, "shrink-0")}>
        Mở Gmail
        <ExternalLink className="h-4 w-4" aria-hidden />
        <span className="sr-only"> (mở ở tab mới)</span>
      </a>
    </div>
  );
}

function GmailError({ error, onRetry, retrying }: { error: unknown; onRetry: () => void; retrying: boolean }) {
  const { message, canRetry } = gmailErrorInfo(error);
  return (
    <div role="alert" className="flex flex-col items-center py-4 text-center">
      <AlertTriangle className="mb-2 h-7 w-7 text-red-700" aria-hidden />
      <p className="text-sm font-medium">Không tải được số thư chưa đọc</p>
      <p className={cx("mt-1 max-w-sm text-sm leading-6 text-muted", canRetry && "mb-4")}>{message}</p>
      {canRetry && (
        <button type="button" onClick={onRetry} disabled={retrying} className={cx(secondaryButton, "disabled:cursor-wait disabled:opacity-60")}>
          <RotateCw className={cx("h-4 w-4", retrying && "animate-spin")} aria-hidden />
          {retrying ? "Đang thử lại…" : "Thử lại"}
        </button>
      )}
    </div>
  );
}
