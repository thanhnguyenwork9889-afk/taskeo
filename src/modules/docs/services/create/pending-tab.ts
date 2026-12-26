import { isDriveUrl } from "@/shared/schemas";

// Mở tab mới tới file Drive vừa tạo mà không bị chặn popup: mở tab trống ngay trong sự kiện bấm, rồi gán địa
// chỉ khi API trả về.

/** Phần của `Window` mà tab chờ cần dùng. */
export interface PendingTab {
  opener: unknown;
  location: { href: string };
  close(): void;
}

type OpenWindow = (url: string, target: string) => PendingTab | null;

type FinishPendingTabResult = "opened" | "blocked" | "no_url";

/** Gọi đồng bộ trong handler bấm (vd. `openPendingTab(window.open.bind(window))`). */
export function openPendingTab(open: OpenWindow): PendingTab | null {
  let tab: PendingTab | null;
  try {
    tab = open("", "_blank");
  } catch {
    return null;
  }
  if (!tab) return null;
  try {
    tab.opener = null;
  } catch {
  }
  return tab;
}

/** Đóng tab chờ (nếu có); không bao giờ ném. */
export function closePendingTab(tab: PendingTab | null): void {
  if (!tab) return;
  try {
    tab.close();
  } catch {
  }
}

/**
 * Sau khi API trả về: url null / không phải Drive HTTPS → đóng tab, `no_url`; không có tab (bị chặn) →
 * `blocked` (giao diện hiện liên kết); còn lại chuyển tab tới file → `opened`.
 */
export function finishPendingTab(tab: PendingTab | null, url: string | null): FinishPendingTabResult {
  if (!url || !isDriveUrl(url)) {
    closePendingTab(tab);
    return "no_url";
  }
  if (!tab) return "blocked";
  try {
    tab.location.href = url;
  } catch {
    closePendingTab(tab);
    return "blocked";
  }
  return "opened";
}
