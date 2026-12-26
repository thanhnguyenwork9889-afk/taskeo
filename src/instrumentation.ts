/**
 * Hook instrumentation của Next. `@sentry/nextjs` tự chọn entry Node / Edge theo điều kiện `exports`, nên
 * không cần import động theo `NEXT_RUNTIME`.
 */
import { initServerMonitoring } from "@/core/monitoring/setup/init-server";

export function register(): void {
  initServerMonitoring();
}

export { captureServerRequestError as onRequestError } from "@/core/monitoring/request-error";
