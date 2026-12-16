/**
 * Khởi tạo Sentry (T062). Chạy cả ở client: không `server-only`, không import phần server.
 * Entry `@sentry/nextjs` (Node / Edge / browser) do điều kiện `exports` tự chọn lúc build.
 */
import * as Sentry from "@sentry/nextjs";
import { getAppEnv } from "../app";
import { sentryDsn, sentryRelease } from "../env";
import { buildSentryOptions } from "./sentry-options";

type Options = NonNullable<ReturnType<typeof buildSentryOptions>>;
type RejectionFactory = (options: { mode: "none" }) => { name: string };

function isRejectionFactory(value: unknown): value is RejectionFactory {
  return typeof value === "function";
}
/**
 * Mặc định `OnUnhandledRejection` in cả message và stack ra log, trái T051. `mode: "none"` chỉ gửi
 * sự kiện. Export này chỉ có ở entry Node nên đọc bằng `Reflect.get`.
 */
function quietRejections(options: Options): Options {
  const factory: unknown = Reflect.get(Sentry, "onUnhandledRejectionIntegration");
  if (!isRejectionFactory(factory)) return options;
  const quiet = <T extends { name: string }>(defaults: T[]): T[] =>
    options
      .integrations(defaults)
      .map((item) => (item.name === "OnUnhandledRejection" ? (factory({ mode: "none" }) as T) : item));
  return { ...options, integrations: quiet };
}

/** Không bao giờ ném: theo dõi lỗi hỏng thì app vẫn phải chạy. */
function initMonitoring(adjust: (options: Options) => Options): void {
  try {
    const options = buildSentryOptions({ dsn: sentryDsn(), environment: getAppEnv(), release: sentryRelease() });
    if (options !== null) Sentry.init(adjust(options));
  } catch {
    // Chuỗi cố định: message của lỗi có thể chứa DSN hay giá trị biến môi trường.
    console.error("[monitoring] Không khởi tạo được Sentry");
  }
}

export function initServerMonitoring(): void {
  initMonitoring(quietRejections);
}

export function initClientMonitoring(): void {
  initMonitoring((options) => options);
}
