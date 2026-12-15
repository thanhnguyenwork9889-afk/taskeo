import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/calendar-events";
import { DRIVE_NOT_CONNECTED_CODE } from "@/shared/utils/drive-files";

export type RevokedGrantKind = "drive" | "calendar";

export interface GrantViewer {
  driveConnected: boolean;
  calendarConnected: boolean;
}

export const REVOKED_GRANT_MESSAGE: Record<RevokedGrantKind, string> = {
  drive: "Quyền Google Drive đã bị thu hồi. Hãy kết nối lại Google Drive để tiếp tục dùng tài liệu.",
  calendar: "Quyền Google Calendar đã bị thu hồi. Hãy kết nối lại Google Calendar để tiếp tục dùng lịch.",
};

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
  return null;
}
