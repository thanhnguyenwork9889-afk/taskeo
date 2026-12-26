/** Chờ Sentry gửi xong. */
import * as Sentry from "@sentry/nextjs";
import { after } from "next/server";

const FLUSH_TIMEOUT_MS = 2000;

/**
 * `captureException` không tự flush, mà serverless có thể dừng hàm ngay sau response, nên giữ hàm sống tới
 * khi gửi xong bằng `after()`.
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
  }
  return flushing;
}
