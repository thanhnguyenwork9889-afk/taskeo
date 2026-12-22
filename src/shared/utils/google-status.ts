import type { ViewerInfo } from "@/shared/components/layout/ui-context";

/** Các cờ quyền Google của phiên hiện tại. */
export type GoogleFlags = Pick<ViewerInfo, "driveConnected" | "calendarConnected" | "gmailConnected">;

/** Sidebar hiển thị gì cho Google: ẩn (demo), công tắc tắt (chưa cấp quyền nào), hoặc công tắc bật. */
export type GoogleStatus = "hidden" | "connect" | "connected";

/**
 * Công tắc ở sidebar đi theo **mọi** quyền Google: chỉ cần Drive, Calendar *hoặc* Gmail đã cấp là "đã kết nối",
 * vì đó là đường duy nhất trong app để rút lại đồng ý — người chỉ bật Calendar (hay Gmail) từ thẻ riêng cũng phải ngắt được.
 * Khối dung lượng Drive thì đọc riêng `viewer.driveConnected`: nó gọi Drive API, không liên quan Calendar.
 */
export function googleStatus(viewer: Pick<ViewerInfo, "isDemo"> & GoogleFlags): GoogleStatus {
  if (viewer.isDemo) return "hidden";
  return viewer.driveConnected || viewer.calendarConnected || viewer.gmailConnected ? "connected" : "connect";
}

/** Quyền nào quyết định tên hàng + icon. Chưa cấp gì → "drive": nút vẫn là nút kết nối Drive như cũ. */
export type GoogleSwitchKind = "drive" | "calendar" | "both" | "gmail" | "drive-gmail" | "calendar-gmail" | "all";

const SWITCH_NAME: Record<GoogleSwitchKind, string> = {
  drive: "Google Drive",
  calendar: "Google Calendar",
  both: "Google Drive · Lịch",
  gmail: "Gmail",
  "drive-gmail": "Google Drive · Gmail",
  "calendar-gmail": "Google Calendar · Gmail",
  all: "Google Drive · Lịch · Gmail",
};

export interface GoogleSwitchRow {
  kind: GoogleSwitchKind;
  /** Tên hàng, phải đúng với quyền đang có (không ghi "Google Drive" khi chỉ có Calendar). */
  name: string;
  connected: boolean;
  status: string;
}

function switchKind({ driveConnected, calendarConnected, gmailConnected }: GoogleFlags): GoogleSwitchKind {
  if (gmailConnected) {
    if (driveConnected && calendarConnected) return "all";
    if (driveConnected) return "drive-gmail";
    return calendarConnected ? "calendar-gmail" : "gmail";
  }
  if (driveConnected && calendarConnected) return "both";
  return calendarConnected ? "calendar" : "drive";
}

/** Nhãn + trạng thái của hàng công tắc theo các cờ quyền. */
export function googleSwitchRow(flags: GoogleFlags): GoogleSwitchRow {
  const kind = switchKind(flags);
  const connected = flags.driveConnected || flags.calendarConnected || flags.gmailConnected;
  return { kind, name: SWITCH_NAME[kind], connected, status: connected ? "Đã kết nối" : "Chưa kết nối" };
}

export interface GoogleDisconnectCopy {
  title: string;
  /** Liệt kê quyền đang có, để hộp xác nhận nói đúng thứ sắp bị thu hồi. */
  granted: string;
}

const DISCONNECT_COPY: Record<GoogleSwitchKind, GoogleDisconnectCopy> = {
  drive: { title: "Ngắt kết nối Google Drive?", granted: "Google Drive" },
  calendar: { title: "Ngắt kết nối Google Calendar?", granted: "Google Calendar" },
  both: { title: "Ngắt kết nối Google?", granted: "Google Drive và Google Calendar" },
  gmail: { title: "Ngắt kết nối Gmail?", granted: "Gmail" },
  "drive-gmail": { title: "Ngắt kết nối Google?", granted: "Google Drive và Gmail" },
  "calendar-gmail": { title: "Ngắt kết nối Google?", granted: "Google Calendar và Gmail" },
  all: { title: "Ngắt kết nối Google?", granted: "Google Drive, Google Calendar và Gmail" },
};

/** Chữ cho hộp xác nhận ngắt kết nối (`disconnectGoogleDrive` vốn thu hồi mọi quyền Google). */
export function googleDisconnectCopy(kind: GoogleSwitchKind): GoogleDisconnectCopy {
  return DISCONNECT_COPY[kind];
}

/**
 * Đường dẫn trang hiện tại (path + query) để server action quay lại sau khi xong.
 * `search` có thể rỗng, có hoặc không có "?" ở đầu (vd. `URLSearchParams.toString()`); "?" thừa bị bỏ.
 */
export function currentLocation(pathname: string, search: string): string {
  const query = search.trim().replace(/^\?/, "");
  return query ? `${pathname}?${query}` : pathname;
}
