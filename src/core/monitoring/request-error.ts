/**
 * Gửi lỗi Next bắt được (`onRequestError`) tới Sentry (T062). Không `server-only`: chạy trong
 * instrumentation của cả Node và Edge.
 */
import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";
import { sentryDsn } from "../env";
import { isReported } from "./reported-mark";

type Args = Parameters<Instrumentation.onRequestError>;

function digestOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("digest" in error)) return undefined;
  return typeof error.digest === "string" ? error.digest : undefined;
}

/** Không bao giờ ném. Header, cookie, query và hash của request không được đưa cho SDK. */
export function captureServerRequestError(...[error, request, context]: Args): void {
  try {
    if (sentryDsn() === null || isReported(error)) return;
    const safeRequest = { path: request.path.split(/[?#]/, 1)[0], method: request.method, headers: {} };
    const digest = digestOf(error);
    Sentry.withScope((scope) => {
      scope.setTag("runtime", process.env.NEXT_RUNTIME ?? "server");
      scope.setTag("routeType", context.routeType);
      scope.setTag("routePath", context.routePath);
      if (digest !== undefined) scope.setTag("digest", digest);
      Sentry.captureRequestError(error, safeRequest, context);
    });
  } catch {
    // Chuỗi cố định: message của lỗi có thể chứa dữ liệu của request.
    console.error("[monitoring] Không gửi được lỗi request");
  }
}
