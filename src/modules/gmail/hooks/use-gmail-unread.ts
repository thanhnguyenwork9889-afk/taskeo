"use client";

import { useQuery } from "@tanstack/react-query";
import { useViewer } from "@/shared/components/layout/ui-context";
import { gmailUnreadQueryOptions } from "../services/gmail-unread-query";
import { gmailViewState, type GmailViewState } from "../services/gmail-unread-state";

interface GmailUnread {
  state: GmailViewState;
  unread: number;
  error: unknown;
  retry: () => void;
  retrying: boolean;
}

/**
 * Số thư chưa đọc cho thẻ Tổng quan (chỉ gọi API khi configured + đã cấp Gmail). Dùng `useViewer()` nên phải
 * nằm trong `<Suspense>`.
 */
export function useGmailUnread(): GmailUnread {
  const { isDemo, gmailConnected } = useViewer();
  const result = useQuery(gmailUnreadQueryOptions({ isDemo, gmailConnected }));
  const state = gmailViewState({ isDemo, gmailConnected, status: result.status, error: result.error, hasData: result.data !== undefined });
  return { state, unread: result.data ?? 0, error: result.error, retry: () => void result.refetch(), retrying: result.isFetching };
}
