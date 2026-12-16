/**
 * Khởi tạo Sentry (T062), phần dùng chung và phía trình duyệt: không `server-only`. Chỉ import đích
 * danh: `import * as Sentry` ở đây làm cả SDK (replay, feedback…) vào bundle client.
 */
import { init } from "@sentry/nextjs";
import { getAppEnv } from "../app";
import { sentryDsn, sentryRelease } from "../env";
import { buildSentryOptions } from "./sentry-options";

export type SentryOptions = NonNullable<ReturnType<typeof buildSentryOptions>>;

/** Không bao giờ ném: theo dõi lỗi hỏng thì app vẫn phải chạy. */
export function initMonitoring(adjust: (options: SentryOptions) => SentryOptions): void {
  try {
    const options = buildSentryOptions({ dsn: sentryDsn(), environment: getAppEnv(), release: sentryRelease() });
    if (options !== null) init(adjust(options));
  } catch {
    // Chuỗi cố định: message của lỗi có thể chứa DSN hay giá trị biến môi trường.
    console.error("[monitoring] Không khởi tạo được Sentry");
  }
}

export function initClientMonitoring(): void {
  initMonitoring((options) => options);
}
