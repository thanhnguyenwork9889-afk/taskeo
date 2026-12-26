// Helper gộp AbortSignal dùng chung cho các hàm gọi API có hạn chờ phía client.

/**
 * Chạy `run` với một signal abort khi `a` hoặc `b` abort (giữ lý do của signal abort trước; signal đã abort
 * sẵn → signal gộp abort ngay).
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
