import { afterEach, describe, expect, it, vi } from "vitest";
import { isTimeoutSignal, withEitherSignal } from "./abort-signal";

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

/** Gọi `withEitherSignal` và trả signal gộp mà `run` nhận được. */
async function combinedOf(a: AbortSignal, b: AbortSignal): Promise<AbortSignal> {
  return withEitherSignal(a, b, async (signal) => signal);
}

describe.each([
  ["có AbortSignal.any", () => {}],
  ["không có AbortSignal.any", stubNoAbortSignalAny],
])("withEitherSignal (%s)", (_name, setup) => {
  it("chưa signal nào abort → signal gộp chưa abort", async () => {
    setup();
    const combined = await combinedOf(new AbortController().signal, new AbortController().signal);
    expect(combined.aborted).toBe(false);
  });

  it("signal thứ hai abort trong lúc run → signal gộp abort với lý do của nó", async () => {
    setup();
    const a = new AbortController();
    const b = new AbortController();
    const combined = await withEitherSignal(a.signal, b.signal, async (signal) => {
      b.abort("lý do b");
      return signal;
    });
    expect(combined.aborted).toBe(true);
    expect(combined.reason).toBe("lý do b");
  });

  it("giữ lý do của signal abort trước, signal abort sau không ghi đè", async () => {
    setup();
    const a = new AbortController();
    const b = new AbortController();
    const combined = await withEitherSignal(a.signal, b.signal, async (signal) => {
      a.abort("trước");
      b.abort("sau");
      return signal;
    });
    expect(combined.reason).toBe("trước");
  });

  it("một signal đã abort sẵn → signal gộp abort ngay với lý do đó", async () => {
    setup();
    const combined = await combinedOf(new AbortController().signal, AbortSignal.abort("có sẵn"));
    expect(combined.aborted).toBe(true);
    expect(combined.reason).toBe("có sẵn");
  });

  it("trả về đúng giá trị của run", async () => {
    setup();
    const result = await withEitherSignal(new AbortController().signal, new AbortController().signal, async () => 42);
    expect(result).toBe(42);
  });

  it("run reject → ném lại nguyên lỗi", async () => {
    setup();
    const error = new Error("hỏng");
    await expect(
      withEitherSignal(new AbortController().signal, new AbortController().signal, async () => {
        throw error;
      }),
    ).rejects.toBe(error);
  });
});

describe("withEitherSignal (không có AbortSignal.any) — gỡ listener khi run xong", () => {
  it("run resolve rồi abort signal nguồn → signal gộp vẫn chưa abort", async () => {
    stubNoAbortSignalAny();
    const a = new AbortController();
    const combined = await combinedOf(a.signal, new AbortController().signal);
    a.abort("muộn");
    expect(combined.aborted).toBe(false);
  });

  it("run reject rồi abort signal nguồn → signal gộp vẫn chưa abort, lỗi ném lại nguyên", async () => {
    stubNoAbortSignalAny();
    const a = new AbortController();
    const b = new AbortController();
    const error = new Error("hỏng");
    let combined: AbortSignal | undefined;
    await expect(
      withEitherSignal(a.signal, b.signal, async (signal) => {
        combined = signal;
        throw error;
      }),
    ).rejects.toBe(error);
    b.abort("muộn");
    expect(combined?.aborted).toBe(false);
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
