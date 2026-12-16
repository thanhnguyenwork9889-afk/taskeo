/**
 * Gửi lỗi app đã tự bắt ở server về Sentry (T062). Lỗi Next tự bắt đi qua `onRequestError`.
 */
import "server-only";
import * as Sentry from "@sentry/nextjs";
import { sentryDsn } from "../env";
import { flushKeepingAlive } from "./flush";

/** Không bao giờ ném: theo dõi lỗi hỏng thì phản hồi của app không được đổi. */
export function reportServerError(error: unknown, context: string): void {
  try {
    if (sentryDsn() === null) return;
    Sentry.withScope((scope) => {
      scope.setTag("context", context);
      scope.setTag("runtime", process.env.NEXT_RUNTIME ?? "nodejs");
      Sentry.captureException(error);
    });
    void flushKeepingAlive();
  } catch {
    // Chuỗi cố định: message của lỗi có thể chứa dữ liệu người dùng.
    console.error("[monitoring] Không gửi được lỗi về Sentry");
  }
}
