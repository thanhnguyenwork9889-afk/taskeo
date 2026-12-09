// Helper gộp / nhận diện AbortSignal dùng chung cho các hàm gọi API có hạn chờ phía client (T042).

/** Signal abort khi một trong hai abort (lý do của signal abort trước). Dùng `AbortSignal.any` nếu có. */
export function eitherSignal(a: AbortSignal, b: AbortSignal): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any([a, b]);
  const controller = new AbortController();
  const source = [a, b].find((signal) => signal.aborted);
  if (source) {
    controller.abort(source.reason);
    return controller.signal;
  }
  for (const signal of [a, b]) {
    signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true, signal: controller.signal });
  }
  return controller.signal;
}

/**
 * `signal` đã abort vì hết hạn (`AbortSignal.timeout`). So `reason.name` thay vì `instanceof DOMException`
 * để không lệch realm (jsdom).
 */
export function isTimeoutSignal(signal: AbortSignal): boolean {
  if (!signal.aborted) return false;
  const reason: unknown = signal.reason;
  return typeof reason === "object" && reason !== null && "name" in reason && reason.name === "TimeoutError";
}
