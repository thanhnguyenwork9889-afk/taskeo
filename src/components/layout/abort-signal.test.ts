import { afterEach, describe, expect, it, vi } from "vitest";
import { eitherSignal, isTimeoutSignal } from "./abort-signal";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Chờ `signal` abort (hẹn giờ thật của `AbortSignal.timeout`). */
function waitForAbort(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
}

/**
 * Thay `AbortSignal` toàn cục bằng object kế thừa static, không có `any`. Stub không gọi được như hàm/constructor
 * và `instanceof AbortSignal` sai trong các ca dùng stub — chỉ dùng static `any` / `abort` / `timeout`.
 */
function stubNoAbortSignalAny(): void {
  vi.stubGlobal("AbortSignal", Object.assign(Object.create(AbortSignal), { any: undefined, timeout: AbortSignal.timeout }));
}

describe.each([
  ["có AbortSignal.any", () => {}],
  ["không có AbortSignal.any", stubNoAbortSignalAny],
])("eitherSignal (%s)", (_name, setup) => {
  it("chưa signal nào abort → kết quả chưa abort", () => {
    setup();
    const combined = eitherSignal(new AbortController().signal, new AbortController().signal);
    expect(combined.aborted).toBe(false);
  });

  it("signal thứ hai abort → kết quả abort với lý do của nó", () => {
    setup();
    const a = new AbortController();
    const b = new AbortController();
    const combined = eitherSignal(a.signal, b.signal);
    b.abort("lý do b");
    expect(combined.aborted).toBe(true);
    expect(combined.reason).toBe("lý do b");
  });

  it("giữ lý do của signal abort trước, signal abort sau không ghi đè", () => {
    setup();
    const a = new AbortController();
    const b = new AbortController();
    const combined = eitherSignal(a.signal, b.signal);
    a.abort("trước");
    b.abort("sau");
    expect(combined.reason).toBe("trước");
  });

  it("một signal đã abort sẵn → kết quả abort ngay với lý do đó", () => {
    setup();
    const combined = eitherSignal(new AbortController().signal, AbortSignal.abort("có sẵn"));
    expect(combined.aborted).toBe(true);
    expect(combined.reason).toBe("có sẵn");
  });
});

describe("isTimeoutSignal", () => {
  it("AbortSignal.timeout hết hạn → true", async () => {
    const signal = AbortSignal.timeout(1);
    await waitForAbort(signal);
    expect(isTimeoutSignal(signal)).toBe(true);
  });

  it("controller.abort() thường → false", () => {
    const controller = new AbortController();
    controller.abort();
    expect(isTimeoutSignal(controller.signal)).toBe(false);
  });

  it("chưa abort → false", () => {
    expect(isTimeoutSignal(new AbortController().signal)).toBe(false);
  });

  it("lý do không phải object (chuỗi 'TimeoutError') → false", () => {
    expect(isTimeoutSignal(AbortSignal.abort("TimeoutError"))).toBe(false);
  });

  it("lý do là object có name TimeoutError (khác realm) → true", () => {
    expect(isTimeoutSignal(AbortSignal.abort({ name: "TimeoutError" }))).toBe(true);
  });
});
