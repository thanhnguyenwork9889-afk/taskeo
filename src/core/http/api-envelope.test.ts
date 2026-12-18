import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API_READ_TIMEOUT_MESSAGE,
  API_READ_TIMEOUT_MS,
  API_TIMEOUT_CODE,
  API_WRITE_TIMEOUT_MESSAGE,
  API_WRITE_TIMEOUT_MS,
} from "@/shared/constants/timeouts";
import {
  ApiEnvelopeError,
  isApiTimeoutError,
  requestJson,
  shouldRetryApiQuery,
  withRequestTimeout,
} from "./api-envelope";

const URL = "/api/x";
const READ = { status: 0, code: API_TIMEOUT_CODE, message: API_READ_TIMEOUT_MESSAGE };
const WRITE = { status: 0, code: API_TIMEOUT_CODE, message: API_WRITE_TIMEOUT_MESSAGE };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Promise chỉ kết thúc khi `signal` abort (như `fetch` / đọc body thật). */
function hangUntilAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

function stubHangingFetch() {
  const fake = vi.fn((_url: string, init: RequestInit) => hangUntilAbort(init.signal as AbortSignal));
  vi.stubGlobal("fetch", fake);
  return fake;
}

/** Header về ngay, body treo. */
function stubHangingBody(status: number) {
  const fake = vi.fn(async (_url: string, init: RequestInit) => ({
    ok: status < 400,
    status,
    json: () => hangUntilAbort(init.signal as AbortSignal),
  }));
  vi.stubGlobal("fetch", fake);
  return fake;
}

function stubJsonFetch(body: unknown) {
  const fake = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
  vi.stubGlobal("fetch", fake);
  return fake;
}

/** Ghi lại kết cục của `promise` mà không chờ nó. */
function track(promise: Promise<unknown>): { settled: boolean; value?: unknown; error?: unknown } {
  const state: { settled: boolean; value?: unknown; error?: unknown } = { settled: false };
  promise.then(
    (value) => Object.assign(state, { settled: true, value }),
    (error: unknown) => Object.assign(state, { settled: true, error }),
  );
  return state;
}

/** Còn treo ngay trước `timeoutMs`, đúng `timeoutMs` thì reject bằng `expected`. */
async function expectTimeoutAt(promise: Promise<unknown>, timeoutMs: number, expected: object): Promise<void> {
  const state = track(promise);
  await vi.advanceTimersByTimeAsync(timeoutMs - 1);
  expect(state.settled).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(state.error).toBeInstanceOf(ApiEnvelopeError);
  expect(state.error).toMatchObject(expected);
  expect(vi.getTimerCount()).toBe(0);
}

describe("withRequestTimeout", () => {
  const options = { timeoutMs: 1_000, message: "quá lâu" };

  it("run treo → ApiEnvelopeError status 0, code timeout, đúng câu truyền vào", async () => {
    const promise = withRequestTimeout(hangUntilAbort, options);
    await expectTimeoutAt(promise, 1_000, { status: 0, code: API_TIMEOUT_CODE, message: "quá lâu" });
  });

  it("run xong → trả giá trị, timer được dọn, signal không bị abort sau đó", async () => {
    let received: AbortSignal | undefined;
    const result = await withRequestTimeout(async (signal) => {
      received = signal;
      return 42;
    }, options);
    expect(result).toBe(42);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(received?.aborted).toBe(false);
  });

  it("run ném lỗi thường → ném lại nguyên lỗi, timer được dọn", async () => {
    const boom = new TypeError("mạng");
    const promise = withRequestTimeout(() => Promise.reject(boom), options);
    await expect(promise).rejects.toBe(boom);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("signal ngoài abort → ném lý do abort gốc, timer được dọn", async () => {
    const outer = new AbortController();
    const state = track(withRequestTimeout(hangUntilAbort, { ...options, signal: outer.signal }));
    outer.abort("người dùng bỏ");
    await vi.advanceTimersByTimeAsync(0);
    expect(state.error).toBe("người dùng bỏ");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("signal ngoài đã abort sẵn → ném lý do đó", async () => {
    const promise = withRequestTimeout(hangUntilAbort, { ...options, signal: AbortSignal.abort("có sẵn") });
    await expect(promise).rejects.toBe("có sẵn");
  });

  it("signal ngoài abort trước, hẹn giờ nổ khi run chưa kịp reject → vẫn là lý do abort gốc", async () => {
    const outer = new AbortController();
    // `run` reject chậm, sau cả hạn chờ, bằng lý do abort của signal nhận được (như `fetch`).
    const slowReject = (signal: AbortSignal) =>
      new Promise<never>((_resolve, reject) => setTimeout(() => reject(signal.reason), 2_000));
    const state = track(withRequestTimeout(slowReject, { ...options, signal: outer.signal }));
    outer.abort("trước");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(state.error).toBe("trước");
  });

  it("quá hạn trước, signal ngoài abort sau → vẫn là lỗi quá hạn", async () => {
    const outer = new AbortController();
    const slowReject = () =>
      new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error("muộn")), 2_000));
    const state = track(withRequestTimeout(slowReject, { ...options, signal: outer.signal }));
    await vi.advanceTimersByTimeAsync(1_000);
    outer.abort("sau");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(state.error).toMatchObject({ status: 0, code: API_TIMEOUT_CODE });
  });
});

describe("requestJson — hạn chờ", () => {
  const parse = (body: unknown) => body;

  it.each([undefined, "GET", "get"])("method %s treo → hạn đọc, câu đọc", async (method) => {
    stubHangingFetch();
    await expectTimeoutAt(requestJson(URL, { method }, parse), API_READ_TIMEOUT_MS, READ);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])("%s treo → hạn ghi, câu ghi", async (method) => {
    stubHangingFetch();
    await expectTimeoutAt(requestJson(URL, { method }, parse), API_WRITE_TIMEOUT_MS, WRITE);
  });

  it.each([200, 500])("header %s về nhưng body treo → quá hạn", async (status) => {
    stubHangingBody(status);
    await expectTimeoutAt(requestJson(URL, {}, parse), API_READ_TIMEOUT_MS, READ);
  });

  it("timeoutMs ghi đè hạn mặc định, giữ câu theo method", async () => {
    stubHangingFetch();
    const promise = requestJson(URL, { method: "POST" }, parse, { timeoutMs: 40_000 });
    await expectTimeoutAt(promise, 40_000, WRITE);
  });

  it("init.signal abort → lỗi abort gốc (không thành lỗi quá hạn), fetch bị huỷ", async () => {
    const fake = stubHangingFetch();
    const outer = new AbortController();
    const state = track(requestJson(URL, { signal: outer.signal }, parse));
    outer.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.error).toBe(outer.signal.reason);
    expect(fake.mock.calls[0][1].signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("init.signal abort lúc đang đọc body → lỗi abort gốc", async () => {
    stubHangingBody(200);
    const outer = new AbortController();
    const state = track(requestJson(URL, { signal: outer.signal }, parse));
    await vi.advanceTimersByTimeAsync(1);
    outer.abort("đổi trang");
    await vi.advanceTimersByTimeAsync(0);
    expect(state.error).toBe("đổi trang");
  });

  it("thành công → timer được dọn", async () => {
    stubJsonFetch({ ok: 1 });
    await expect(requestJson(URL, {}, parse)).resolves.toEqual({ ok: 1 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("không sửa init của nơi gọi", async () => {
    stubJsonFetch({ ok: 1 });
    const init: RequestInit = { method: "POST" };
    await requestJson(URL, init, parse);
    expect(init).toEqual({ method: "POST" });
  });
});

describe("isApiTimeoutError / shouldRetryApiQuery", () => {
  const timeout = new ApiEnvelopeError("x", 0, API_TIMEOUT_CODE);

  it("lỗi quá hạn của client → true, không thử lại", () => {
    expect(isApiTimeoutError(timeout)).toBe(true);
    expect(shouldRetryApiQuery(0, timeout)).toBe(false);
  });

  it.each([
    ["server trả 504 code timeout", new ApiEnvelopeError("x", 504, API_TIMEOUT_CODE)],
    ["status 0 không code", new ApiEnvelopeError("x", 0)],
    ["lỗi mạng", new TypeError("Failed to fetch")],
    ["không phải lỗi", null],
  ])("%s → không phải quá hạn, vẫn thử lại 1 lần", (_name, error) => {
    expect(isApiTimeoutError(error)).toBe(false);
    expect(shouldRetryApiQuery(0, error)).toBe(true);
    expect(shouldRetryApiQuery(1, error)).toBe(false);
  });
});
