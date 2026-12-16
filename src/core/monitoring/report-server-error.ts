/**
 * Gửi lỗi app đã tự bắt ở server về Sentry (T062). Lỗi Next tự bắt đi qua `onRequestError`.
 */
import "server-only";
import * as Sentry from "@sentry/nextjs";
import { after } from "next/server";
import { sentryDsn } from "../env";

const FLUSH_TIMEOUT_MS = 2000;

/**
 * `captureException` không tự flush, mà serverless có thể dừng hàm ngay sau response, nên giữ hàm
 * sống tới khi gửi xong bằng `after()`.
 */
function flushAfterResponse(): void {
  const flushing = Promise.resolve()
    .then(() => Sentry.flush(FLUSH_TIMEOUT_MS))
    .catch(() => {
      // Gửi không được thì thôi: lỗi gốc đã được nơi gọi log.
    });
  try {
    after(flushing);
  } catch {
    // Ngoài request scope (script, test, job nền) `after()` ném; tiến trình không bị cắt.
  }
}

/** Không bao giờ ném: theo dõi lỗi hỏng thì phản hồi của app không được đổi. */
export function reportServerError(error: unknown, context: string): void {
  try {
    if (sentryDsn() === null) return;
    Sentry.withScope((scope) => {
      scope.setTag("context", context);
      scope.setTag("runtime", process.env.NEXT_RUNTIME ?? "nodejs");
      Sentry.captureException(error);
    });
    flushAfterResponse();
  } catch {
    // Chuỗi cố định: message của lỗi có thể chứa dữ liệu người dùng.
    console.error("[monitoring] Không gửi được lỗi về Sentry");
  }
}
