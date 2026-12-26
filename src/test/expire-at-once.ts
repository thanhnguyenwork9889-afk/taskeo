import { vi } from "vitest";

/** File test gọi hàm này phải `vi.restoreAllMocks()` sau mỗi test. */
export function expireAtOnce(ms: number): void {
  const original = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, delay?: number) =>
    original(run, delay === ms ? 0 : delay)) as typeof setTimeout);
}

/** Response không bao giờ về; reject với `signal.reason` khi request bị abort, như `fetch` thật. */
export function hangUntilAbort(init: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
  });
}
