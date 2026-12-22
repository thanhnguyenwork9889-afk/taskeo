import "server-only";
import { connection } from "next/server";
import { getAuthMode, missingAuthEnvVars } from "@/core/env";
import type { GoogleConnections } from "@/core/google/granted-scopes";

export interface Viewer {
  name: string;
  email: string | null;
  image: string | null;
  isDemo: boolean;
  /** Đã cấp scope drive.file hay chưa (chỉ boolean; chuỗi scope không ra client). */
  driveConnected: boolean;
  /** Đã cấp scope calendar.readonly hay chưa (chỉ boolean; chuỗi scope không ra client). */
  calendarConnected: boolean;
  /** Đã cấp scope calendar.events hay chưa (chỉ boolean; chuỗi scope không ra client). */
  calendarEventsConnected: boolean;
  /** Đã cấp scope gmail.labels hay chưa (chỉ boolean; chuỗi scope không ra client). */
  gmailConnected: boolean;
}

const DEMO_VIEWER: Viewer = {
  name: "Bạn",
  email: null,
  image: null,
  isDemo: true,
  driveConnected: false,
  calendarConnected: false,
  calendarEventsConnected: false,
  gmailConnected: false,
};

const NO_CONNECTIONS: GoogleConnections = {
  driveConnected: false,
  calendarConnected: false,
  calendarEventsConnected: false,
  gmailConnected: false,
};

/** Lý do misconfigured để log: chỉ tên biến thiếu, không bao giờ đưa giá trị biến vào log. */
function misconfiguredLogContext() {
  return { missing: missingAuthEnvVars() };
}

/** Đủ biến môi trường để bật đăng nhập Google thật hay chưa. */
export function isAuthConfigured(): boolean {
  return getAuthMode() === "configured";
}

/**
 * Người dùng hiện tại.
 * - Demo (chỉ ở development, không có biến auth nào): người dùng mẫu.
 * - Đã cấu hình: null nếu chưa đăng nhập.
 * - Cấu hình thiếu: trả null (bị chặn) thay vì lặng lẽ rơi về demo.
 */
export async function getViewer(): Promise<Viewer | null> {
  const mode = getAuthMode();
  if (mode === "demo") return DEMO_VIEWER;
  if (mode === "misconfigured") {
    console.error("Cấu hình đăng nhập không hợp lệ", misconfiguredLogContext());
    return null;
  }
  // auth() tạo CSRF token bằng crypto.getRandomValues() khi request chưa có cookie CSRF.
  // Với cacheComponents + partialPrefetching, headers() vẫn có giá trị lúc prerender nên phải
  // chặn bằng connection() (chỉ xong khi có request thật), nếu không Next báo
  // blocking-prerender-crypto ở mọi trang dùng layout (app).
  await connection();
  // Import động để chế độ demo không khởi tạo Prisma / Auth.js.
  const { auth } = await import("@/core/auth/auth");
  const session = await auth();
  if (!session?.user) return null;
  const connections = await readGoogleConnections(session.user.id);
  return {
    name: session.user.name ?? session.user.email ?? "Bạn",
    email: session.user.email ?? null,
    image: session.user.image ?? null,
    isDemo: false,
    driveConnected: connections.driveConnected,
    calendarConnected: connections.calendarConnected,
    calendarEventsConnected: connections.calendarEventsConnected,
    gmailConnected: connections.gmailConnected,
  };
}

/**
 * Các cờ quyền Google của user trong một truy vấn Account; không có userId thì không truy vấn.
 * Lỗi DB không bị nuốt (giống auth()), để trang báo lỗi thay vì hiện sai trạng thái.
 */
async function readGoogleConnections(userId: string | undefined): Promise<GoogleConnections> {
  if (!userId) return NO_CONNECTIONS;
  // Import động: granted-scopes nạp Prisma, chế độ demo không được khởi tạo nó.
  const { getGoogleConnections } = await import("@/core/google/granted-scopes");
  return getGoogleConnections(userId);
}

export type ApiUserResult = { ok: true; userId: string } | { ok: false; status: 401 | 503 };

/**
 * Người dùng hiện tại cho API route.
 * - Demo / cấu hình thiếu hoặc sai: 503 (không có DB, không import Auth.js / Prisma).
 * - Đã cấu hình: 401 nếu chưa đăng nhập hoặc phiên thiếu `user.id`.
 * Lỗi từ `auth()` (ví dụ DB hỏng) không bị nuốt, để route trả 500.
 */
export async function getApiUserId(): Promise<ApiUserResult> {
  const mode = getAuthMode();
  if (mode === "demo") return { ok: false, status: 503 };
  if (mode === "misconfigured") {
    console.error("Cấu hình đăng nhập không hợp lệ", misconfiguredLogContext());
    return { ok: false, status: 503 };
  }
  const { auth } = await import("@/core/auth/auth");
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, status: 401 };
  return { ok: true, userId };
}
