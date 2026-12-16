import { describe, expect, it, vi } from "vitest";

// Không mock next/server: ghim chuỗi lỗi thật của Next khi `after()` gọi ngoài request scope.
// Test đỏ nghĩa là Next đã đổi chuỗi: cập nhật OUTSIDE_SCOPE_MESSAGE trong after-response.ts.
vi.mock("server-only", () => ({}));

import { after } from "next/server";
import { keepAliveAfterResponse, OUTSIDE_SCOPE_MESSAGE } from "./after-response";

describe("after() thật của Next ngoài request scope", () => {
  it("ném lỗi có chứa chuỗi mà keepAliveAfterResponse nhận diện", () => {
    let message = "";
    try {
      after(() => undefined);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain(OUTSIDE_SCOPE_MESSAGE);
  });

  it("keepAliveAfterResponse ngoài request scope: task chạy, không log, không ném", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const task = vi.fn(() => Promise.resolve());
    try {
      await expect(keepAliveAfterResponse(task, "ctx")).resolves.toBeUndefined();

      expect(task).toHaveBeenCalledTimes(1);
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
