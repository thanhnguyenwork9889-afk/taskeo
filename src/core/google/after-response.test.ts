import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ after: vi.fn() }));

vi.mock("next/server", () => ({ after: mocks.after }));

import { keepAliveAfterResponse } from "./after-response";

beforeEach(() => {
  mocks.after.mockReset();
});

describe("keepAliveAfterResponse", () => {
  it("đăng ký đúng promise đó với after() và trả lại chính nó", async () => {
    const task = Promise.resolve();

    const returned = keepAliveAfterResponse(task);

    expect(mocks.after).toHaveBeenCalledTimes(1);
    expect(mocks.after).toHaveBeenCalledWith(task);
    expect(returned).toBe(task);
    await expect(returned).resolves.toBeUndefined();
  });

  it("after() ném (ngoài request scope): không ném, vẫn trả promise", async () => {
    mocks.after.mockImplementation(() => {
      throw new Error("`after` was called outside a request scope.");
    });
    const task = Promise.resolve();

    const returned = keepAliveAfterResponse(task);

    expect(returned).toBe(task);
    await expect(returned).resolves.toBeUndefined();
  });
});
