/**
 * Chờ Sentry gửi xong (T062). Không `server-only`: dùng cả trong instrumentation của Node và Edge.
 */
import * as Sentry from "@sentry/nextjs";
import { after } from "next/server";

const FLUSH_TIMEOUT_MS = 2000;

/**
 * `captureException` không tự flush, mà serverless có thể dừng hàm ngay sau response, nên giữ hàm
 * sống tới khi gửi xong bằng `after()`. Promise trả về cho nơi gọi `await` được; không bao giờ reject.
 */
export function flushKeepingAlive(): Promise<void> {
  const flushing = Promise.resolve()
    .then(() => Sentry.flush(FLUSH_TIMEOUT_MS))
    .then(
      () => {},
      () => {
        // Gửi không được thì thôi: lỗi gốc đã được nơi khác log.
      },
    );
  try {
    after(flushing);
  } catch {
    // Ngoài request scope (script, test, job nền) `after()` ném.
  }
  return flushing;
}
