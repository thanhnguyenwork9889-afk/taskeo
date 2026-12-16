/**
 * Đánh dấu lỗi app đã tự báo, để không gửi Sentry lần nữa (T062). Đánh dấu ngay trên object vì
 * instrumentation có thể nằm ở bundle khác nơi đánh dấu. Không `server-only`: chạy cả ở Edge.
 */
const REPORTED = Symbol.for("taskeo.error-reported");

export function markReported(error: unknown): void {
  if (typeof error !== "object" || error === null || !Object.isExtensible(error)) return;
  Object.defineProperty(error, REPORTED, { value: true });
}

export function isReported(error: unknown): boolean {
  return typeof error === "object" && error !== null && REPORTED in error;
}
