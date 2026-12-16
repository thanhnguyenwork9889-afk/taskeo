/**
 * Chạy `fn` trên từng phần tử với tối đa `limit` việc đang chạy cùng lúc.
 *
 * - Kết quả giữ đúng thứ tự đầu vào (`result[i]` ứng với `items[i]`).
 * - Một việc reject (hoặc ném đồng bộ) không chặn việc khác: lỗi nằm ở phần tử `rejected`.
 * - Khi `signal` abort, không mở việc mới. Việc đang chạy được chờ cho xong
 *   (hàm không huỷ chúng; `fn` tự theo dõi signal nếu cần). Mỗi việc chưa mở
 *   trả `{ status: "rejected", reason: signal.reason }`.
 * - `limit` phải là số nguyên >= 1, nếu không Promise trả về reject với RangeError.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal,
): Promise<PromiseSettledResult<R>[]> {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError("limit phải là số nguyên >= 1");
  }

  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;

  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next;
      next += 1;
      if (signal?.aborted) {
        results[index] = { status: "rejected", reason: signal.reason };
        continue;
      }
      try {
        results[index] = { status: "fulfilled", value: await fn(items[index], index) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }

  const workerCount = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workerCount }, worker));
  return results;
}
