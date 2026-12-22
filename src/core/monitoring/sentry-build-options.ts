/**
 * Tuỳ chọn `withSentryConfig` cho `next.config.ts` (T097): upload source map khi build và cắt bớt SDK.
 * Hàm thuần, không import gì của app (next.config nạp file này trước khi có alias `@/`).
 *
 * - **Không có `SENTRY_AUTH_TOKEN`** (máy local, CI, người tự host không dùng Sentry): tắt hẳn source map, nên bản
 *   build không sinh `.map` công khai và không gọi mạng tới Sentry.
 * - **Có token** (build Production trên Vercel): sinh source map, upload, rồi **xoá** khỏi bản deploy.
 * - Upload lỗi (token sai, Sentry sập) chỉ cảnh báo, không làm build Production đỏ; chỉ in tên lỗi vì message có thể
 *   chứa URL / token.
 */
export interface SentryBuildEnv extends Readonly<Record<string, string | undefined>> {
  readonly SENTRY_AUTH_TOKEN?: string;
  readonly SENTRY_ORG?: string;
  readonly SENTRY_PROJECT?: string;
}

/** Slug không phải bí mật; người tự host đặt `SENTRY_ORG` / `SENTRY_PROJECT` để đổi. */
const DEFAULT_ORG = "no-company-e4";
const DEFAULT_PROJECT = "taskeo";

export function sentryBuildOptions(env: SentryBuildEnv) {
  const authToken = env.SENTRY_AUTH_TOKEN?.trim() || undefined;
  return {
    org: env.SENTRY_ORG?.trim() || DEFAULT_ORG,
    project: env.SENTRY_PROJECT?.trim() || DEFAULT_PROJECT,
    authToken,
    // Không gửi số liệu dùng plugin cho Sentry.
    telemetry: false,
    silent: authToken === undefined,
    sourcemaps:
      authToken === undefined ? { upload: false as const, injectDebugIds: false, delete: true } : { delete: true },
    errorHandler: (error: Error) => {
      console.warn(`[taskeo build] Không upload được source map lên Sentry (${error.name}); build vẫn tiếp tục.`);
    },
    // App chỉ theo dõi lỗi: bỏ mã tracing và log gỡ lỗi của SDK.
    bundleSizeOptimizations: { excludeDebugStatements: true, excludeTracing: true },
    // Không tự bọc / đo mã server, không nhúng danh sách route vào bundle client.
    buildTimeInstrumentation: false,
    routeManifestInjection: false as const,
  };
}
