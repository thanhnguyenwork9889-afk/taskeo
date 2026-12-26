// Không import "server-only" để proxy.ts dùng chung được.
import { getAppEnv, type AppEnv } from "./app";

export const AUTH_ENV_VARS = ["AUTH_SECRET", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET", "DATABASE_URL", "TOKEN_ENCRYPTION_KEY"] as const;
export type AuthEnvVar = (typeof AUTH_ENV_VARS)[number];

/**
 * - "demo": thiếu toàn bộ biến, `appEnv` là development VÀ không phải bản build production; cần cả hai để
 * build đặt nhầm APP_ENV không mở toang app.
 * - "configured": đủ biến.
 * - "misconfigured": thiếu biến ở các trường hợp còn lại → chặn, không bao giờ rơi về demo.
 */
export type AuthMode = "demo" | "configured" | "misconfigured";

export function missingAuthEnvVars(): AuthEnvVar[] {
  return AUTH_ENV_VARS.filter((name) => !process.env[name]);
}

/** Hàm thuần để test: quyết định chế độ từ môi trường, danh sách biến thiếu và NODE_ENV của bản build. */
export function resolveAuthMode(
  appEnv: AppEnv,
  missing: readonly AuthEnvVar[],
  nodeEnv?: string,
): AuthMode {
  if (missing.length === 0) return "configured";
  const allMissing = AUTH_ENV_VARS.every((name) => missing.includes(name));
  if (allMissing && appEnv === "development" && nodeEnv !== "production") return "demo";
  return "misconfigured";
}

export function getAuthMode(): AuthMode {
  return resolveAuthMode(getAppEnv(), missingAuthEnvVars(), process.env.NODE_ENV);
}

/** Biến cho Google Picker. */
export const PICKER_ENV_VARS = ["GOOGLE_PICKER_API_KEY", "GOOGLE_CLOUD_PROJECT_NUMBER"] as const;

interface PickerConfig {
  /** API key giới hạn Google Picker API + HTTP referrer; được gửi ra trình duyệt. */
  developerKey: string;
  /** Project number của Google Cloud project chứa OAuth client (chỉ chữ số). */
  appId: string;
}

const PROJECT_NUMBER_PATTERN = /^\d+$/;

/** Đọc cấu hình Picker. */
export function readPickerConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): PickerConfig | null {
  const developerKey = env.GOOGLE_PICKER_API_KEY?.trim() ?? "";
  const appId = env.GOOGLE_CLOUD_PROJECT_NUMBER?.trim() ?? "";
  if (developerKey === "" || !PROJECT_NUMBER_PATTERN.test(appId)) return null;
  return { developerKey, appId };
}

/**
 * Hàm thuần: DSN của Sentry. Thiếu / rỗng / không parse được / không phải `https:` → `null` (Sentry tắt hẳn).
 */
export function resolveSentryDsn(value: string | undefined): string | null {
  const dsn = value?.trim() ?? "";
  if (dsn === "") return null;
  try {
    return new URL(dsn).protocol === "https:" ? dsn : null;
  } catch {
    return null;
  }
}

export function sentryDsn(): string | null {
  return resolveSentryDsn(process.env.NEXT_PUBLIC_SENTRY_DSN);
}

/** Phiên bản gửi kèm sự kiện Sentry: commit SHA do Vercel cấp; không có → `undefined`. */
export function sentryRelease(): string | undefined {
  return process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.trim() || undefined;
}
