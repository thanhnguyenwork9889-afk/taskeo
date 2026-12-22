import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/calendar-events";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";
import { GMAIL_NOT_CONNECTED_CODE } from "@/shared/utils/gmail";

export type RevokedGrantKind = "drive" | "calendar" | "gmail";

export interface GrantViewer {
  driveConnected: boolean;
  calendarConnected: boolean;
  gmailConnected: boolean;
}

/**
 * Lỗi API có phải "quyền Google đã bị thu hồi" không. Duck-type (status + code) để không import lớp
 * lỗi của module khác; chỉ tính khi viewer từng kết nối loại đó (chưa kết nối thì là trạng thái bình thường).
 */
export function revokedGrantKind(error: unknown, viewer: GrantViewer): RevokedGrantKind | null {
  if (typeof error !== "object" || error === null) return null;
  const { status, code } = error as { status?: unknown; code?: unknown };
  if (status !== 403) return null;
  if (code === DRIVE_NOT_CONNECTED_CODE && viewer.driveConnected) return "drive";
  if (code === CALENDAR_NOT_CONNECTED_CODE && viewer.calendarConnected) return "calendar";
  if (code === GMAIL_NOT_CONNECTED_CODE && viewer.gmailConnected) return "gmail";
  return null;
}

/** Quên các loại viewer không còn kết nối, để kết nối lại rồi bị thu hồi lần nữa vẫn được báo. Trả Set mới. */
export function forgetDisconnected(announced: ReadonlySet<RevokedGrantKind>, viewer: GrantViewer): Set<RevokedGrantKind> {
  const connected: Record<RevokedGrantKind, boolean> = {
    drive: viewer.driveConnected,
    calendar: viewer.calendarConnected,
    gmail: viewer.gmailConnected,
  };
  return new Set([...announced].filter((kind) => connected[kind]));
}
