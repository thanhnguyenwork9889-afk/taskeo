/**
 * Không có token → tắt source map (không để `.map` công khai); có token → upload rồi xoá.
 * Lỗi upload chỉ in tên lỗi: message có thể chứa token.
 */
interface SentryBuildEnv extends Readonly<Record<string, string | undefined>> {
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
    telemetry: false,
    silent: authToken === undefined,
    sourcemaps:
      authToken === undefined ? { upload: false as const, injectDebugIds: false, delete: true } : { delete: true },
    errorHandler: (error: Error) => {
      console.warn(`[taskeo build] Không upload được source map lên Sentry (${error.name}); build vẫn tiếp tục.`);
    },
    // App chỉ theo dõi lỗi: bỏ mã tracing và log gỡ lỗi của SDK.
    bundleSizeOptimizations: { excludeDebugStatements: true, excludeTracing: true },
    buildTimeInstrumentation: false,
    routeManifestInjection: false as const,
  };
}
