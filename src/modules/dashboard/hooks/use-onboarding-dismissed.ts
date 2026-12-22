"use client";

import { useCallback, useSyncExternalStore } from "react";
import { ONBOARDING_DISMISSED_KEY } from "../services/onboarding-state";

// Trạng thái "đã ẩn hướng dẫn" nằm ở localStorage của trình duyệt (không cần DB: chỉ là tuỳ chọn giao diện).
// Dùng `useSyncExternalStore` để SSR / hydrate cho cùng một kết quả (ẩn) rồi mới đọc giá trị thật, không lệch markup.

const CHANGE_EVENT = "taskeo:onboarding-dismissed-change";

function subscribe(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

/** Đã bấm ẩn trong phiên này mà localStorage không ghi được: vẫn ẩn tới khi tải lại trang. */
let dismissedInSession = false;

function readDismissed(): boolean {
  if (dismissedInSession) return true;
  try {
    return window.localStorage.getItem(ONBOARDING_DISMISSED_KEY) === "1";
  } catch {
    // Trình duyệt chặn localStorage (chế độ riêng tư…): coi như đã ẩn để không hiện thẻ không ẩn được.
    return true;
  }
}

/** Phía server / lúc hydrate: coi như đã ẩn, thẻ chỉ hiện sau khi trình duyệt đọc xong localStorage. */
const readServerDismissed = (): boolean => true;

/** `[dismissed, dismiss]`; `dismiss()` ghi localStorage (lỗi ghi thì chỉ ẩn trong phiên này, không ném). */
// `resetOnboardingSessionForTest` ở cuối file: trạng thái cấp module phải đặt lại được giữa các test.
export function useOnboardingDismissed(): readonly [boolean, () => void] {
  const dismissed = useSyncExternalStore(subscribe, readDismissed, readServerDismissed);
  const dismiss = useCallback(() => {
    try {
      window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, "1");
    } catch {
      dismissedInSession = true;
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return [dismissed, dismiss] as const;
}

/** Chỉ cho test: xoá cờ "đã ẩn trong phiên" cấp module. */
export function resetOnboardingSessionForTest(): void {
  dismissedInSession = false;
}
