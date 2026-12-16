/**
 * Gửi lỗi đã tới error boundary về Sentry (T062). Chạy ở client: không `server-only`.
 */
import * as Sentry from "@sentry/nextjs";
import { sentryDsn } from "../env";

export type ErrorBoundaryName = "app-error" | "global-error";

function digestOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("digest" in error)) return undefined;
  return typeof error.digest === "string" ? error.digest : undefined;
}

/** Không bao giờ ném: ném trong error boundary sẽ làm mất luôn màn hình báo lỗi. */
export function reportBoundaryError(error: unknown, boundary: ErrorBoundaryName): void {
  try {
    if (sentryDsn() === null) return;
    const digest = digestOf(error);
    Sentry.withScope((scope) => {
      scope.setTag("boundary", boundary);
      scope.setTag("runtime", "browser");
      if (digest !== undefined) scope.setTag("digest", digest);
      Sentry.captureException(error);
    });
  } catch {
    // Chuỗi cố định: message của lỗi có thể chứa dữ liệu người dùng.
    console.error("[monitoring] Không gửi được lỗi về Sentry");
  }
}
