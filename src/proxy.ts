import { NextResponse, type NextRequest } from "next/server";
import { AUTH_SESSION_COOKIE_NAMES } from "@/core/auth-cookies";
import { getAuthMode } from "@/core/env";
import {
  CROSS_ORIGIN_REJECTED_CODE,
  CROSS_ORIGIN_REJECTED_MESSAGE,
  appOriginFromRequest,
  checkRequestOrigin,
  isApiPath,
  isCsrfGuardedPath,
  isMutatingMethod,
} from "@/shared/utils/request-guard";

// /api: không bao giờ chuyển về /login. CSRF: request ghi (trừ /api/auth) khác origin → 403; host lấy từ
// X-Forwarded-Host / Host, `nextUrl` chỉ cho giao thức và dự phòng khi header thiếu / hỏng.
// Trang: chỉ kiểm có cookie phiên (lạc quan); kiểm tra thật ở `getViewer()` và từng route.
function guardApiRequest(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (isMutatingMethod(request.method) && isCsrfGuardedPath(pathname)) {
    const verdict = checkRequestOrigin({
      secFetchSite: request.headers.get("sec-fetch-site"),
      origin: request.headers.get("origin"),
      appOrigin: appOriginFromRequest({
        protocol: request.nextUrl.protocol,
        host: request.headers.get("host"),
        forwardedHost: request.headers.get("x-forwarded-host"),
        fallback: request.nextUrl.origin,
      }),
    });
    if (verdict === "reject") {
      return NextResponse.json(
        {
          data: null,
          error: { message: CROSS_ORIGIN_REJECTED_MESSAGE, code: CROSS_ORIGIN_REJECTED_CODE },
        },
        { status: 403 },
      );
    }
  }
  return NextResponse.next();
}

// Trang chính sách bảo mật và điều khoản công khai ở mọi chế độ (Google cần đọc được cho consent screen).
// Khớp chính xác cả pathname, không dùng tiền tố, để không mở thêm đường dẫn nào.
const PUBLIC_PATHS: readonly string[] = ["/privacy", "/terms"];

export function proxy(request: NextRequest) {
  if (isApiPath(request.nextUrl.pathname)) return guardApiRequest(request);
  if (PUBLIC_PATHS.includes(request.nextUrl.pathname)) return NextResponse.next();
  const mode = getAuthMode();
  if (mode === "demo") return NextResponse.next();
  const hasSession = AUTH_SESSION_COOKIE_NAMES.some((name) => request.cookies.has(name));
  if (mode === "configured" && hasSession) return NextResponse.next();
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  // `/api` phải đi qua proxy.
  matcher: ["/((?!login(?:/|$)|_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest$|icons/).*)"],
};
