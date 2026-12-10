// Không import "server-only" để proxy.ts dùng chung được. Chỉ đọc tên biến, không đọc giá trị ra ngoài.
import { getAppEnv, type AppEnv } from "./app";

export const AUTH_ENV_VARS = ["AUTH_SECRET", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET", "DATABASE_URL", "TOKEN_ENCRYPTION_KEY"] as const;
export type AuthEnvVar = (typeof AUTH_ENV_VARS)[number];

/**
 * - "demo": chỉ khi thiếu toàn bộ biến, appEnv === "development" VÀ bản build không phải production
 *   (NODE_ENV !== "production") → dữ liệu mẫu, không đăng nhập. Hai điều kiện cùng lúc để một bản
 *   build production lỡ đặt NEXT_PUBLIC_APP_ENV=development không mở toang app.
 * - "configured": đủ cả 5 biến → bật đăng nhập Google.
 * - "misconfigured": thiếu một phần, hoặc thiếu toàn bộ ở production / bản build production,
 *   hoặc `AUTH_REDIRECT_PROXY_URL` có vấn đề (sai dạng, hay đặt ở production — xem
 *   `RedirectProxyIssue`; xét trước cả "configured" lẫn "demo")
 *   → chặn truy cập (fail closed), không bao giờ rơi về demo.
 */
export type AuthMode = "demo" | "configured" | "misconfigured";

/**
 * Vấn đề của `AUTH_REDIRECT_PROXY_URL` (redirect proxy của Auth.js cho bản Preview):
 * - "invalid": không phải URL `https:` trỏ đúng `/api/auth` (không `/` cuối, không query/hash,
 *   không user:pass, không khoảng trắng).
 * - "not_allowed_in_production": đặt ở production — luồng OAuth production không được đi qua Preview.
 * Chỉ là mã lý do, không bao giờ chứa giá trị URL.
 */
export type RedirectProxyIssue = "invalid" | "not_allowed_in_production";

const REDIRECT_PROXY_PATHNAME = "/api/auth";
const WHITESPACE_PATTERN = /\s/;

/**
 * Hàm thuần: kiểm `AUTH_REDIRECT_PROXY_URL`. Rỗng / không đặt → `null` (Auth.js cũng coi rỗng là tắt).
 * Không trim: Auth.js đọc giá trị thô, nên có khoảng trắng là sai dạng.
 */
export function resolveRedirectProxyIssue(appEnv: AppEnv, value: string | undefined): RedirectProxyIssue | null {
  if (value === undefined || value === "") return null;
  if (appEnv === "production") return "not_allowed_in_production";
  // URL parser bỏ khoảng trắng đầu/cuối và "?" / "#" rỗng, nên kiểm trên chuỗi gốc.
  if (WHITESPACE_PATTERN.test(value) || value.includes("?") || value.includes("#")) return "invalid";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "invalid";
  }
  if (url.protocol !== "https:") return "invalid";
  if (url.pathname !== REDIRECT_PROXY_PATHNAME) return "invalid";
  if (url.search !== "" || url.hash !== "") return "invalid";
  if (url.username !== "" || url.password !== "") return "invalid";
  return null;
}

export function redirectProxyUrlIssue(): RedirectProxyIssue | null {
  // Truy cập literal process.env.AUTH_REDIRECT_PROXY_URL; giá trị không rời khỏi hàm này.
  return resolveRedirectProxyIssue(getAppEnv(), process.env.AUTH_REDIRECT_PROXY_URL);
}

/**
 * Hàm thuần: giá trị `redirectProxyUrl` truyền cho Auth.js. Có vấn đề → `""` (tắt proxy).
 * Trả `""` chứ không `undefined`: `@auth/core/lib/utils/env.js` dòng 39 gán
 * `config.redirectProxyUrl ??= env.AUTH_REDIRECT_PROXY_URL`, nên `undefined` sẽ bị biến môi trường
 * (giá trị sai) ghi đè; `""` thì giữ nguyên và Auth.js coi là tắt.
 */
export function resolveEffectiveRedirectProxyUrl(appEnv: AppEnv, value: string | undefined): string {
  if (resolveRedirectProxyIssue(appEnv, value) !== null) return "";
  return value ?? "";
}

/** Giá trị `redirectProxyUrl` cho Auth.js, đọc từ môi trường. Xem `resolveEffectiveRedirectProxyUrl`. */
export function effectiveRedirectProxyUrl(): string {
  return resolveEffectiveRedirectProxyUrl(getAppEnv(), process.env.AUTH_REDIRECT_PROXY_URL);
}

export function missingAuthEnvVars(): AuthEnvVar[] {
  return AUTH_ENV_VARS.filter((name) => !process.env[name]);
}

/**
 * Hàm thuần để test: quyết định chế độ từ môi trường, danh sách biến thiếu, NODE_ENV của bản build
 * và vấn đề của redirect proxy (nếu có → "misconfigured", xét trước mọi nhánh khác).
 */
export function resolveAuthMode(
  appEnv: AppEnv,
  missing: readonly AuthEnvVar[],
  nodeEnv?: string,
  redirectProxyIssue: RedirectProxyIssue | null = null,
): AuthMode {
  if (redirectProxyIssue !== null) return "misconfigured";
  if (missing.length === 0) return "configured";
  const allMissing = AUTH_ENV_VARS.every((name) => missing.includes(name));
  if (allMissing && appEnv === "development" && nodeEnv !== "production") return "demo";
  return "misconfigured";
}

export function getAuthMode(): AuthMode {
  // Truy cập literal process.env.NODE_ENV để bundler thay giá trị lúc build.
  return resolveAuthMode(getAppEnv(), missingAuthEnvVars(), process.env.NODE_ENV, redirectProxyUrlIssue());
}

/**
 * Biến cho Google Picker (T018). Tuỳ chọn: thiếu thì nút Picker báo chưa cấu hình,
 * KHÔNG ảnh hưởng `getAuthMode` (không nằm trong `AUTH_ENV_VARS`).
 */
export const PICKER_ENV_VARS = ["GOOGLE_PICKER_API_KEY", "GOOGLE_CLOUD_PROJECT_NUMBER"] as const;
export type PickerEnvVar = (typeof PICKER_ENV_VARS)[number];

export interface PickerConfig {
  /** API key giới hạn Google Picker API + HTTP referrer; được gửi ra trình duyệt. */
  developerKey: string;
  /** Project number của Google Cloud project chứa OAuth client (chỉ chữ số). */
  appId: string;
}

const PROJECT_NUMBER_PATTERN = /^\d+$/;

/**
 * Đọc cấu hình Picker. Thiếu / rỗng / chỉ khoảng trắng / project number không toàn chữ số → `null`.
 * Chỉ route server gọi hàm này (file không import "server-only" vì proxy dùng chung).
 */
export function readPickerConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): PickerConfig | null {
  const developerKey = env.GOOGLE_PICKER_API_KEY?.trim() ?? "";
  const appId = env.GOOGLE_CLOUD_PROJECT_NUMBER?.trim() ?? "";
  if (developerKey === "" || !PROJECT_NUMBER_PATTERN.test(appId)) return null;
  return { developerKey, appId };
}
