"use client";

import { Suspense } from "react";
import { AlertTriangle, ExternalLink, RotateCw } from "lucide-react";
import { GmailConnectPrompt } from "@/modules/auth";
import { cx, linkButton, secondaryButton } from "@/shared/components/ui/styles";
import { GMAIL_INBOX_URL, unreadLabel } from "@/shared/utils/google/gmail";
import { useGmailUnread } from "../hooks/use-gmail-unread";
import { gmailErrorInfo } from "../services/gmail-unread-state";

/**
 * Thẻ Gmail ở trang Hôm nay: số thư chưa đọc của hộp thư đến + nút mở Gmail (tab mới). Chế độ demo không có
 * Google nên không hiện thẻ.
 */
export function GmailCard() {
  return (
    <section aria-label="Gmail" className="min-w-0 rounded-lg border border-line-strong px-4 py-1">
      <h2 className="sr-only">Gmail</h2>
      <Suspense fallback={<GmailSkeleton />}>
        <GmailBody />
      </Suspense>
    </section>
  );
}

function GmailSkeleton() {
  return <div role="status" aria-label="Đang tải số thư chưa đọc" className="my-1 h-11 animate-pulse rounded-lg bg-brand-faint" />;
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
    <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-3">
      <p className="text-sm font-medium">
        {unread === 0 ? (
          "Không có thư chưa đọc"
        ) : (
          <>
            <span className="font-semibold tabular-nums">{unreadLabel(unread)}</span> <span>thư chưa đọc</span>
          </>
        )}
      </p>
      <a href={GMAIL_INBOX_URL} target="_blank" rel="noopener noreferrer" className={cx(linkButton, "shrink-0 font-semibold")}>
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
