// Helper gộp / nhận diện AbortSignal dùng chung cho các hàm gọi API có hạn chờ phía client (T042).

/**
 * Chạy `run` với một signal abort khi `a` hoặc `b` abort (giữ lý do của signal abort trước; signal đã abort sẵn →
 * signal gộp abort ngay). Dùng `AbortSignal.any` nếu có. Nhánh dự phòng gỡ listener khỏi `a` / `b` ngay khi `run`
 * xong (resolve hay reject), để listener không nằm lại trên signal nguồn tới khi GC; signal gộp giữ nguyên trạng
 * thái sau đó. Trả về / ném lại đúng kết quả của `run`.
 */
export async function withEitherSignal<T>(
  a: AbortSignal,
  b: AbortSignal,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (typeof AbortSignal.any === "function") return run(AbortSignal.any([a, b]));
  const controller = new AbortController();
  const cleanup = new AbortController();
  const source = [a, b].find((signal) => signal.aborted);
  if (source) {
    controller.abort(source.reason);
  } else {
    for (const signal of [a, b]) {
      signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true, signal: cleanup.signal });
    }
  }
  try {
    return await run(controller.signal);
  } finally {
    cleanup.abort();
  }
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
