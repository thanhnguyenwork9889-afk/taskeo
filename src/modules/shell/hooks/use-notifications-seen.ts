"use client";

import { useCallback, useSyncExternalStore } from "react";
import { NOTIFICATIONS_SEEN_KEY } from "../services/notifications";

// "Chữ ký" danh sách thông báo lần cuối người dùng mở chuông, nhớ ở localStorage của trình duyệt (tuỳ chọn giao
// diện, không cần DB). `null` = chưa biết (render server / hydrate, hoặc localStorage không đọc được): khi đó
// không hiện chấm báo, để không nháy và không có chấm không tắt được.

const CHANGE_EVENT = "taskeo:notifications-seen-change";

function subscribe(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

/** Đã đánh dấu xem trong phiên này mà localStorage không ghi được. */
let seenInSession: string | null = null;

function readSeen(): string | null {
  if (seenInSession !== null) return seenInSession;
  try {
    // Chưa từng xem: chuỗi rỗng (khác `null` = không đọc được).
    return window.localStorage.getItem(NOTIFICATIONS_SEEN_KEY) ?? "";
  } catch {
    return null;
  }
}

const readServerSeen = (): null => null;

/** `[seen, markSeen]`: `seen` là chữ ký đã xem (rỗng nếu chưa từng, `null` nếu chưa biết). */
export function useNotificationsSeen(): readonly [string | null, (signature: string) => void] {
  const seen = useSyncExternalStore(subscribe, readSeen, readServerSeen);
  const markSeen = useCallback((signature: string) => {
    try {
      window.localStorage.setItem(NOTIFICATIONS_SEEN_KEY, signature);
    } catch {
      seenInSession = signature;
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return [seen, markSeen] as const;
}

/** Chỉ cho test: xoá trạng thái "đã xem trong phiên" cấp module. */
export function resetNotificationsSeenForTest(): void {
  seenInSession = null;
}
