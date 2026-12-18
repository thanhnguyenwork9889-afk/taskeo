// Service Google giả nhiều bước cho test route (T066 P4a): mỗi bước đi qua `runWithDeadline` thật, nên
// hạn tổng và signal mà route đặt bằng `withGoogleDeadline` đo được ngay ở test route.
// `runWithDeadline` do test route truyền vào: `src/test/` không import code server.
import { expect, vi } from "vitest";

/** Hạn riêng của một bước, dài hơn mọi hạn tổng: chỉ hạn của route mới cắt được sớm hơn. */
const STEP_LIMIT_MS = 60_000;

type GoogleStep = (signal: AbortSignal) => Promise<void>;

/** Lời gọi Google xong ngay. */
export const answers: GoogleStep = async () => undefined;

/** Lời gọi Google xong sau `ms`. */
export function takes(ms: number): GoogleStep {
  return () => new Promise((resolve) => setTimeout(resolve, ms));
}

/** Lời gọi Google treo tới khi bị huỷ. */
export const hangs: GoogleStep = (signal) =>
  new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));

/** Chữ ký của `runWithDeadline` (`core/google/deadline.ts`) mà probe cần. */
type RunWithDeadline = (
  work: GoogleStep,
  timeoutMs: number,
  timeoutMessage: string,
) => Promise<{ ok: boolean }>;

export interface GoogleProbe {
  /** Signal của từng lời gọi Google đã thực sự bắt đầu. */
  readonly signals: AbortSignal[];
  /** Resolve khi lời gọi Google đầu tiên bắt đầu. */
  readonly started: Promise<void>;
  /** Chạy lần lượt mọi bước; `true` khi tất cả thành công. */
  run(): Promise<boolean>;
}

export function googleProbe(runStep: RunWithDeadline, steps: readonly GoogleStep[]): GoogleProbe {
  const signals: AbortSignal[] = [];
  let markStarted: () => void = () => undefined;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  return {
    signals,
    started,
    async run() {
      let succeeded = true;
      for (const step of steps) {
        const outcome = await runStep(
          (signal) => {
            signals.push(signal);
            markStarted();
            return step(signal);
          },
          STEP_LIMIT_MS,
          "hết hạn",
        );
        succeeded = succeeded && outcome.ok;
      }
      return succeeded;
    },
  };
}

/**
 * Hạn tổng của route đúng bằng `limitMs`: bước 1 tốn một phần, bước 2 treo, bước 3 không được gọi,
 * response 502 về đúng lúc hết hạn. Cần probe `[takes(n), hangs, answers]`.
 */
export async function expectRouteDeadline(
  probe: GoogleProbe,
  limitMs: number,
  send: () => Promise<Response>,
): Promise<void> {
  vi.useRealTimers();
  vi.useFakeTimers();
  try {
    let status: number | undefined;
    const pending = send().then((response) => {
      status = response.status;
    });
    await probe.started;
    await vi.advanceTimersByTimeAsync(limitMs - 1);
    expect(status).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(status).toBe(502);
    await pending;
    expect(probe.signals).toHaveLength(2);
    expect(probe.signals[1]?.aborted).toBe(true);
  } finally {
    vi.useRealTimers();
  }
}

/** Client bỏ request đọc: lời gọi đang chạy bị abort, không lời gọi mới. Cần probe `[hangs, answers]`. */
export async function expectRouteAbort(
  probe: GoogleProbe,
  send: (signal: AbortSignal) => Promise<Response>,
): Promise<void> {
  const client = new AbortController();
  const pending = send(client.signal);
  await probe.started;
  client.abort();
  expect((await pending).status).toBe(502);
  expect(probe.signals).toHaveLength(1);
  expect(probe.signals[0]?.reason).toMatchObject({ name: "RequestAbortedError" });
}
