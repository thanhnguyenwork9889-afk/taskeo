/** Gửi lỗi Next bắt được (`onRequestError`) tới Sentry. */
import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";
import { sentryDsn } from "../env";
import { flushKeepingAlive } from "./flush";
import { isReported } from "./reported-mark";

type Args = Parameters<Instrumentation.onRequestError>;

function digestOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("digest" in error)) return undefined;
  return typeof error.digest === "string" ? error.digest : undefined;
}

/** Không đưa header, cookie, query, hash của request cho SDK. Không bao giờ reject. */
export async function captureServerRequestError(...[error, request, context]: Args): Promise<void> {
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
    await flushKeepingAlive();
  } catch {
    // Chuỗi cố định: message của lỗi có thể chứa dữ liệu của request.
    console.error("[monitoring] Không gửi được lỗi request");
  }
}
