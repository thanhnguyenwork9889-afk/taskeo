/**
 * Gửi lỗi Next bắt được (`onRequestError`) tới Sentry (T062). Không `server-only`: chạy trong
 * instrumentation của cả Node và Edge.
 */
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

/**
 * Không bao giờ reject. Header, cookie, query và hash của request không được đưa cho SDK.
 * `captureRequestError` của SDK chỉ giữ hàm sống khi có `EdgeRuntime`, nên ở đây tự chờ flush: Next
 * `await` hook này ở route handler / action; lỗi render thì không, khi đó `after()` giữ hàm.
 */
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
