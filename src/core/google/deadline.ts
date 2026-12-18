import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

// Route import tĩnh file này: chỉ được import `server-only`, `node:async_hooks` và helper thuần cục bộ.

export type DeadlineOutcome<T> = { ok: true; value: T } | { ok: false; error: unknown };

function timeoutError(message: string): Error {
  const error = new Error(message);
  error.name = "TimeoutError";
  return error;
}

/**
 * Request đã bị client bỏ (signal truyền vào `withGoogleDeadline` abort). Khác `TimeoutError`:
 * không phải lỗi của Google hay của server. `code` để GaxiosError bọc lỗi này chép lại, nhờ đó
 * `classifyDriveError` vẫn nhận ra.
 */
export class RequestAbortedError extends Error {
  readonly code = "RequestAbortedError";

  constructor() {
    super("Request đã bị client huỷ");
    this.name = "RequestAbortedError";
  }
}

interface RequestDeadline {
  /** Mốc hết hạn theo `performance.now()` (đồng hồ đơn điệu). */
  readonly expiresAt: number;
  readonly signal: AbortSignal | undefined;
}

const requestDeadline = new AsyncLocalStorage<RequestDeadline>();

function remainingMs(deadline: RequestDeadline): number {
  return Math.max(0, deadline.expiresAt - performance.now());
}

/**
 * Đặt hạn tổng `totalMs` cho mọi `runWithDeadline` gọi bên trong `run` (phần gọi Google của một
 * request). `signal` là `request.signal` của route **đọc**: abort thì lời gọi đang chạy bị huỷ và
 * không lời gọi mới nào bắt đầu. Route **ghi** truyền `undefined`. Lồng nhau thì lấy hạn sớm hơn
 * và gộp signal (lớp trong không nới được lớp ngoài). Trả về đúng kết quả của `run`.
 */
export function withGoogleDeadline<T>(totalMs: number, signal: AbortSignal | undefined, run: () => T): T {
  const outer = requestDeadline.getStore();
  const signals = [outer?.signal, signal].filter((item) => item !== undefined);
  return requestDeadline.run(
    {
      expiresAt: Math.min(performance.now() + totalMs, outer?.expiresAt ?? Number.POSITIVE_INFINITY),
      signal: signals.length > 1 ? AbortSignal.any(signals) : signals[0],
    },
    run,
  );
}

/** Bọc đúng phần gọi Google của một service; route ghi truyền vào để đồng hồ hạn tổng không tính thời gian DB trước đó. */
export type GooglePhase = <T>(run: () => Promise<T>) => Promise<T>;

/** `GooglePhase` mặc định của service: không đặt hạn tổng. */
export const withoutGoogleDeadline: GooglePhase = (run) => run();

/** `GooglePhase` của route ghi: hạn tổng `totalMs` tính từ lúc phần Google bắt đầu, không theo `request.signal`. */
export function googlePhase(totalMs: number): GooglePhase {
  return (run) => withGoogleDeadline(totalMs, undefined, run);
}

/** Phần còn lại (ms, không âm) của hạn tổng; `undefined` khi không ở trong `withGoogleDeadline`. */
export function remainingGoogleDeadlineMs(): number | undefined {
  const current = requestDeadline.getStore();
  return current === undefined ? undefined : remainingMs(current);
}

/** Chạy `run` ngoài hạn tổng của request: cho việc nền còn sống sau response (`after()`). */
export function outsideGoogleDeadline<T>(run: () => T): T {
  return requestDeadline.exit(run);
}

/**
 * Chạy `work(signal)` trong hạn tổng `timeoutMs`; không bao giờ ném.
 *
 * - Xong trước hạn → `{ ok: true, value }`; signal KHÔNG bị huỷ.
 * - `work` ném / reject trước hạn → `{ ok: false, error }` và huỷ signal (AbortError mặc định) để
 *   các request song song khác còn đang bay bị huỷ theo.
 * - Hết hạn → `controller.abort(TimeoutError)` huỷ request đang chạy (signal được chuyển tới
 *   gaxios) và trả ngay `{ ok: false, error: TimeoutError }`, kể cả khi lỗi về trước là AbortError
 *   do chính việc huỷ gây ra. Kết quả muộn của `work` (resolve hay reject) bị bỏ qua, không thành
 *   unhandled rejection (`Promise.race` đã gắn handler).
 *
 * Bên trong `withGoogleDeadline`:
 * - hạn của lượt = `min(timeoutMs, phần còn lại của hạn tổng)`;
 * - hạn tổng đã hết hoặc signal của request đã abort → `{ ok: false }` ngay, **không** gọi `work`;
 * - signal của request abort khi đang chạy → `controller.abort(RequestAbortedError)` và trả
 *   `{ ok: false, error: RequestAbortedError }`.
 *
 * `work` phải tự gọi `signal.throwIfAborted()` giữa các bước để không bắt đầu lời gọi mới sau hạn.
 * Nơi gọi tự phân loại và log `error` — tuyệt đối không log `message` / `config` của nó.
 */
export async function runWithDeadline<T>(
  work: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<DeadlineOutcome<T>> {
  const request = requestDeadline.getStore();
  const requestSignal = request?.signal;
  if (requestSignal?.aborted) return { ok: false, error: new RequestAbortedError() };
  const stepMs = request === undefined ? timeoutMs : Math.min(timeoutMs, remainingMs(request));
  if (request !== undefined && stepMs <= 0) return { ok: false, error: timeoutError(timeoutMessage) };

  const controller = new AbortController();
  /** Lý do lượt chạy bị huỷ từ ngoài `work` (hết hạn / request bị bỏ); cái đến trước thắng. */
  let cancelled: Error | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onRequestAbort: (() => void) | undefined;
  const deadline = new Promise<never>((_, reject) => {
    const cancel = (error: Error) => {
      if (cancelled) return;
      cancelled = error;
      controller.abort(error);
      reject(error);
    };
    timer = setTimeout(() => cancel(timeoutError(timeoutMessage)), stepMs);
    onRequestAbort = () => cancel(new RequestAbortedError());
    requestSignal?.addEventListener("abort", onRequestAbort, { once: true });
  });
  try {
    // `work()` trong async wrapper: lỗi ném đồng bộ cũng thành promise bị từ chối.
    const value = await Promise.race([(async () => work(controller.signal))(), deadline]);
    return { ok: true, value };
  } catch (error) {
    const reported: unknown = cancelled ?? error;
    if (!controller.signal.aborted) controller.abort();
    return { ok: false, error: reported };
  } finally {
    clearTimeout(timer);
    if (onRequestAbort) requestSignal?.removeEventListener("abort", onRequestAbort);
  }
}
