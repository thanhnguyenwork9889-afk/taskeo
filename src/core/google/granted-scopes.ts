import "server-only";
import { prisma } from "@/core/db";
import { GOOGLE_SCOPES, hasScope, parseScopes, type GoogleScope } from "./scopes";

/**
 * Thứ tự chọn Account Google khi một user có nhiều dòng (ví dụ chọn nhầm tài khoản lúc kết nối):
 * luôn lấy tài khoản liên kết đầu tiên, tức tài khoản đăng nhập gốc. Dùng chung cho đọc scope
 * và đọc token (client.ts) để hai bên không bao giờ đọc từ hai dòng khác nhau.
 */
export const GOOGLE_ACCOUNT_ORDER = { createdAt: "asc" } as const;

const SCOPE_LABELS: Record<GoogleScope, string> = {
  [GOOGLE_SCOPES.drive]: "Google Drive",
  [GOOGLE_SCOPES.calendarRead]: "Google Calendar",
  [GOOGLE_SCOPES.calendarEvents]: "Google Calendar",
  [GOOGLE_SCOPES.gmailLabels]: "Gmail",
};

/** Người dùng chưa cấp scope cần thiết; UI nên mời kết nối lại (incremental authorization). */
export class GoogleScopeMissingError extends Error {
  readonly scope: GoogleScope;

  constructor(scope: GoogleScope) {
    super(`Chưa cấp quyền ${SCOPE_LABELS[scope]}. Hãy kết nối lại.`);
    this.name = "GoogleScopeMissingError";
    this.scope = scope;
  }
}

/** Chuỗi Account.scope thô của tài khoản Google của user, hoặc null. Không bao giờ trả ra client. */
async function readGrantedScopeString(userId: string): Promise<string | null> {
  const account = await prisma.account.findFirst({
    where: { userId, provider: "google" },
    orderBy: GOOGLE_ACCOUNT_ORDER,
    select: { scope: true },
  });
  return account?.scope ?? null;
}

export async function getGrantedGoogleScopes(userId: string): Promise<string[]> {
  const granted = await readGrantedScopeString(userId);
  return parseScopes(granted);
}

export async function hasGoogleScope(userId: string, scope: GoogleScope): Promise<boolean> {
  return hasScope(await readGrantedScopeString(userId), scope);
}

/** Các quyền Google user đã cấp, dạng cờ cho UI; chỉ boolean, chuỗi scope không ra khỏi server. */
export interface GoogleConnections {
  driveConnected: boolean;
  calendarConnected: boolean;
  /** Đã cấp calendar.events (ghi sự kiện hạn chót công việc) hay chưa. */
  calendarEventsConnected: boolean;
  /** Đã cấp gmail.labels (đọc số thư chưa đọc) hay chưa. */
  gmailConnected: boolean;
}

/**
 * Đã cấp Drive (drive.file), đọc lịch (calendar.readonly), ghi lịch (calendar.events) và Gmail (gmail.labels) hay chưa,
 * đọc `Account.scope` **một lần**: getViewer() cần mọi cờ ở mỗi lần render layout, gọi
 * hasGoogleScope từng lượt sẽ thành nhiều truy vấn Account cho cùng một dữ liệu.
 * So khớp nguyên scope: scope `…/auth/calendar` (toàn quyền, Taskeo không xin) không bật cờ nào.
 */
export async function getGoogleConnections(userId: string): Promise<GoogleConnections> {
  const granted = await readGrantedScopeString(userId);
  return {
    driveConnected: hasScope(granted, GOOGLE_SCOPES.drive),
    calendarConnected: hasScope(granted, GOOGLE_SCOPES.calendarRead),
    calendarEventsConnected: hasScope(granted, GOOGLE_SCOPES.calendarEvents),
    gmailConnected: hasScope(granted, GOOGLE_SCOPES.gmailLabels),
  };
}

export async function requireGoogleScope(userId: string, scope: GoogleScope): Promise<void> {
  if (!(await hasGoogleScope(userId, scope))) {
    throw new GoogleScopeMissingError(scope);
  }
}
