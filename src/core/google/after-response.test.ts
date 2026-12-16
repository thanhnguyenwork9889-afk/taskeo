import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ after: vi.fn() }));

vi.mock("next/server", () => ({ after: mocks.after }));

import { keepAliveAfterResponse } from "./after-response";

const CONTEXT = "Việc nền thất bại";
const OUTSIDE_SCOPE = "`after` was called outside a request scope. Read more: https://nextjs.org/docs/messages/x";

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  mocks.after.mockReset();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  errorSpy.mockRestore();
});

describe("keepAliveAfterResponse", () => {
  it("chạy task, đăng ký đúng một promise với after() và trả lại chính promise đó", async () => {
    const task = vi.fn(() => Promise.resolve());

    const returned = keepAliveAfterResponse(task, CONTEXT);

    expect(mocks.after).toHaveBeenCalledTimes(1);
    expect(mocks.after).toHaveBeenCalledWith(returned);
    await expect(returned).resolves.toBeUndefined();
    expect(task).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("after() ném lỗi ngoài request scope: không ném, không log, task vẫn chạy", async () => {
    mocks.after.mockImplementation(() => {
      throw new Error(OUTSIDE_SCOPE);
    });
    const task = vi.fn(() => Promise.resolve());

    const returned = keepAliveAfterResponse(task, CONTEXT);

    await expect(returned).resolves.toBeUndefined();
    expect(task).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("after() ném lỗi khác: log đúng một dòng, không ném, task vẫn chạy", async () => {
    mocks.after.mockImplementation(() => {
      throw new Error("boom SECRET");
    });
    const task = vi.fn(() => Promise.resolve());

    const returned = keepAliveAfterResponse(task, CONTEXT);

    await expect(returned).resolves.toBeUndefined();
    expect(task).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[0]).toBe(CONTEXT);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("SECRET");
  });

  it("task reject: promise trả về vẫn resolve, log một dòng không lộ message, không unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const returned = keepAliveAfterResponse(() => Promise.reject(new Error("Bearer ya29.SECRET")), CONTEXT);

      await expect(returned).resolves.toBeUndefined();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(mocks.after).toHaveBeenCalledWith(returned);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy.mock.calls[0]?.[0]).toBe(CONTEXT);
      expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("SECRET");
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("task ném đồng bộ: cũng được bắt, promise resolve", async () => {
    const returned = keepAliveAfterResponse(() => {
      throw new Error("sync");
    }, CONTEXT);

    await expect(returned).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});
