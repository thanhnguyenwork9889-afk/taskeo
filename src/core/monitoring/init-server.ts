/**
 * Khởi tạo Sentry phía server (T062). Tách khỏi `init.ts` để import cả namespace không lọt vào
 * bundle client.
 */
import * as Sentry from "@sentry/nextjs";
import { initMonitoring, type SentryOptions } from "./init";

type RejectionFactory = (options: { mode: "none" }) => { name: string };

function isRejectionFactory(value: unknown): value is RejectionFactory {
  return typeof value === "function";
}
/**
 * Mặc định `OnUnhandledRejection` in cả message và stack ra log, trái T051. `mode: "none"` chỉ gửi
 * sự kiện. Export này chỉ có ở entry Node nên đọc bằng `Reflect.get`.
 */
function quietRejections(options: SentryOptions): SentryOptions {
  const factory: unknown = Reflect.get(Sentry, "onUnhandledRejectionIntegration");
  if (!isRejectionFactory(factory)) return options;
  const quiet = <T extends { name: string }>(defaults: T[]): T[] =>
    options
      .integrations(defaults)
      .map((item) => (item.name === "OnUnhandledRejection" ? (factory({ mode: "none" }) as T) : item));
  return { ...options, integrations: quiet };
}

export function initServerMonitoring(): void {
  initMonitoring(quietRejections);
}
