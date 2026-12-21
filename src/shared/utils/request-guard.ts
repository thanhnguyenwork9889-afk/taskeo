// Luật chống CSRF cho các route ghi `/api/*` (T053). Hàm thuần, chỉ nhận chuỗi header / path;
// `src/proxy.ts` đọc header từ request rồi gọi các hàm này, `readJson` dùng `isJsonContentType`.

/** Mã lỗi khi request ghi không đến từ chính origin của app (HTTP 403). */
export const CROSS_ORIGIN_REJECTED_CODE = "cross_origin_rejected";

/** Câu báo lỗi đi kèm `CROSS_ORIGIN_REJECTED_CODE`. */
export const CROSS_ORIGIN_REJECTED_MESSAGE = "Yêu cầu không đến từ Taskeo nên đã bị từ chối";

/** Mã lỗi khi body gửi lên không khai báo `Content-Type: application/json` (HTTP 415). */
export const UNSUPPORTED_MEDIA_TYPE_CODE = "unsupported_media_type";

/** Câu báo lỗi đi kèm `UNSUPPORTED_MEDIA_TYPE_CODE`. */
export const UNSUPPORTED_MEDIA_TYPE_MESSAGE = "Dữ liệu gửi lên phải có Content-Type: application/json";

/** Kết quả kiểm nguồn gốc của một request ghi. */
export type OriginCheck = "allow" | "reject";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** `true` với POST / PUT / PATCH / DELETE (không phân biệt hoa thường); GET / HEAD / OPTIONS và còn lại → `false`. */
export function isMutatingMethod(method: string): boolean {
  return MUTATING_METHODS.has(method.toUpperCase());
}

function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** `true` với `/api` và `/api/...`; `/apix`, `/api-docs` → `false`. */
export function isApiPath(pathname: string): boolean {
  return isUnder(pathname, "/api");
}

/** `true` với `/api` và `/api/...`, trừ `/api/auth` và `/api/auth/...` (Auth.js có CSRF token riêng). */
export function isCsrfGuardedPath(pathname: string): boolean {
  return isApiPath(pathname) && !isUnder(pathname, "/api/auth");
}

function parseOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function originMatches(origin: string, appOrigin: string): boolean {
  const actual = parseOrigin(origin.trim());
  const expected = parseOrigin(appOrigin);
  // Origin mờ (`data:`, `blob:` không host…) đều parse ra chuỗi "null": hai origin mờ khác nhau vẫn bằng nhau
  // về chuỗi nên phải chặn riêng. Chuỗi `Origin: null` thì `new URL` ném lỗi → `actual === null`.
  return actual !== null && actual !== "null" && actual === expected;
}

function firstNonEmpty(...values: (string | null | undefined)[]): string | null {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

function isBareHost(url: URL): boolean {
  return url.pathname === "/" && url.username === "" && url.password === "" && !url.search && !url.hash;
}

/**
 * Origin mà trình duyệt đã dùng để gọi app: `protocol` (vd `"https:"`) + host đầu tiên của `X-Forwarded-Host`,
 * nếu trống thì `Host`. Next 16 dựng `request.nextUrl.origin` từ địa chỉ lắng nghe (`http://localhost:<port>`)
 * khi không bật `trustHostHeader`, nên nhánh dự phòng theo `Origin` phải so với Host mà trình duyệt dùng.
 * Trang lạ không đặt được `Host` / `X-Forwarded-Host` lên request của nạn nhân (header tự đặt cần preflight CORS).
 * Không có host hoặc host không hợp lệ (có `/`, `@`, khoảng trắng…) → trả `fallback`.
 */
export function appOriginFromRequest({
  protocol,
  host,
  forwardedHost,
  fallback,
}: {
  protocol: string;
  host: string | null;
  forwardedHost: string | null;
  fallback: string;
}): string {
  const chosen = firstNonEmpty(forwardedHost?.split(",", 1)[0], host);
  if (chosen === null) return fallback;
  try {
    const url = new URL(`${protocol}//${chosen}`);
    return isBareHost(url) ? url.origin : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Luật nguồn gốc: có `Sec-Fetch-Site` thì chỉ `same-origin` được qua; không có thì `Origin` phải trùng
 * origin của app (scheme + host + port, `"null"` bị chặn); vắng cả hai (curl, script) → cho qua.
 * `appOrigin` do `appOriginFromRequest` dựng từ `Host` / `X-Forwarded-Host` (không từ URL lắng nghe). Origin
 * opaque (`"null"`, từ iframe sandbox / file://) không bao giờ khớp một origin có scheme nên luôn bị chặn.
 */
export function checkRequestOrigin({
  secFetchSite,
  origin,
  appOrigin,
}: {
  secFetchSite: string | null;
  origin: string | null;
  appOrigin: string;
}): OriginCheck {
  if (secFetchSite !== null) {
    return secFetchSite.trim().toLowerCase() === "same-origin" ? "allow" : "reject";
  }
  if (origin !== null) return originMatches(origin, appOrigin) ? "allow" : "reject";
  return "allow";
}

/** `true` khi media type (phần trước `;`, bỏ khoảng trắng, không phân biệt hoa thường) đúng `application/json`. */
export function isJsonContentType(contentType: string | null): boolean {
  if (contentType === null) return false;
  const mediaType = contentType.split(";", 1)[0] ?? "";
  return mediaType.trim().toLowerCase() === "application/json";
}
