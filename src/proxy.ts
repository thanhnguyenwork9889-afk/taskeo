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

// Hai việc, tách theo đường dẫn:
//
// 1. `/api` và `/api/...` (T053, chống CSRF): KHÔNG BAO GIỜ chuyển về /login — route API tự trả
//    401 / 503 bằng JSON. Request ghi (POST / PUT / PATCH / DELETE) tới đường dẫn được bảo vệ
//    (mọi `/api/*` trừ `/api/auth/*`, Auth.js có CSRF token riêng) mà không đến từ chính origin của
//    app (`Sec-Fetch-Site` khác `same-origin`, hoặc thiếu header đó mà `Origin` khác / `null`) bị trả
//    403 `cross_origin_rejected` ngay tại đây, handler không được nạp. Luật thuần nằm ở
//    `src/shared/utils/request-guard.ts`. Origin của app để so với `Origin` lấy từ `X-Forwarded-Host` / `Host`
//    (`appOriginFromRequest`), không từ `request.nextUrl.origin`: Next 16 dựng URL đó từ địa chỉ lắng
//    nghe (`http://localhost:<port>`), sẽ chặn nhầm khi mở qua IP LAN / sau reverse proxy. Áp ở mọi
//    chế độ (demo, configured, misconfigured). Body lỗi dựng tay theo dạng `ApiResponse` vì proxy
//    không import được `@/core/http/api-response` (server-only).
//
// 2. Trang: kiểm tra lạc quan, chưa có cookie phiên của Auth.js thì chuyển về /login.
//    Kiểm tra thật nằm ở getViewer() và ở từng API route (auth()).
//    Chế độ demo (chỉ ở development, không có biến auth nào) bỏ qua; cấu hình thiếu thì luôn về /login
//    (ở development trang đó nêu lý do). Ở production thiếu biến luôn là misconfigured.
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

// Trang chính sách bảo mật và điều khoản công khai ở mọi chế độ (Google cần đọc được cho consent
// screen). Khớp chính xác cả pathname, không dùng tiền tố, để không mở thêm đường dẫn nào.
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
  // Bỏ qua trang đăng nhập (chính xác `/login` và `/login/…`, không phải `/login-x`), manifest và icon PWA (T090:
  // trình duyệt tải chúng không kèm cookie nên không được chuyển về /login), file tĩnh của Next và favicon. `/api` phải đi qua proxy (T053: chặn
  // request ghi khác nguồn gốc). Phải là literal: Next đọc tĩnh lúc build.
  matcher: ["/((?!login(?:/|$)|_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest$|icons/).*)"],
};
