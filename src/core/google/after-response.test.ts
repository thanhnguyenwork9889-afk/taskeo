import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { filterSentryEvent } from "@/shared/utils/sentry-event-filter";

const mocks = vi.hoisted(() => ({ after: vi.fn(), report: vi.fn() }));

vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("../monitoring/report-server-error", () => ({ reportServerError: mocks.report }));

import { keepAliveAfterResponse } from "./after-response";
import { remainingGoogleDeadlineMs, runWithDeadline, withGoogleDeadline } from "./deadline";

const CONTEXT = "Việc nền thất bại";
const OUTSIDE_SCOPE = "`after` was called outside a request scope. Read more: https://nextjs.org/docs/messages/x";

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  mocks.after.mockReset();
  mocks.report.mockReset();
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
    expect(mocks.report).not.toHaveBeenCalled();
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
    expect(mocks.report).not.toHaveBeenCalled();
  });

  it("after() ném lỗi khác: log đúng một dòng, không ném, task vẫn chạy", async () => {
    const failure = new Error("boom SECRET");
    mocks.after.mockImplementation(() => {
      throw failure;
    });
    const task = vi.fn(() => Promise.resolve());

    const returned = keepAliveAfterResponse(task, CONTEXT);

    await expect(returned).resolves.toBeUndefined();
    expect(task).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]?.[0]).toBe(CONTEXT);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("SECRET");
    expect(mocks.report).toHaveBeenCalledExactlyOnceWith(failure, CONTEXT);
  });

  it("task reject: promise trả về vẫn resolve, log một dòng không lộ message, không unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const failure = new Error("Bearer ya29.SECRET");
      const returned = keepAliveAfterResponse(() => Promise.reject(failure), CONTEXT);

      await expect(returned).resolves.toBeUndefined();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(mocks.after).toHaveBeenCalledWith(returned);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy.mock.calls[0]?.[0]).toBe(CONTEXT);
      expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("SECRET");
      expect(unhandled).not.toHaveBeenCalled();
      expect(mocks.report).toHaveBeenCalledExactlyOnceWith(failure, CONTEXT);
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("task chạy ngoài ngữ cảnh hạn của request: không bị hạn hay signal của request cắt", async () => {
    vi.useFakeTimers();
    try {
      const request = new AbortController();
      let remaining: number | undefined = -1;
      let outcome: unknown;

      const returned = withGoogleDeadline(100, request.signal, () =>
        keepAliveAfterResponse(async () => {
          await new Promise((resolve) => setTimeout(resolve, 500));
          remaining = remainingGoogleDeadlineMs();
          outcome = await runWithDeadline(async () => "dọn xong", 1_000, "hết hạn");
        }, CONTEXT),
      );
      request.abort();
      await vi.advanceTimersByTimeAsync(500);
      await returned;

      expect(remaining).toBeUndefined();
      expect(outcome).toEqual({ ok: true, value: "dọn xong" });
    } finally {
      vi.useRealTimers();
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

/** Tag `context` ngoài danh sách của bộ lọc bị bỏ âm thầm, nên đối chiếu mọi lời gọi trong src. */
describe("keepAliveAfterResponse contexts in src", () => {
  const srcDir = join(process.cwd(), "src");
  const sources = readdirSync(srcDir, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.endsWith("after-response.ts"))
    .map((file) => readFileSync(join(srcDir, file), "utf8"));
  // Đối số cuối là chuỗi ngay trước dấu `)` đóng lời gọi.
  const contexts = sources.flatMap((source) =>
    source
      .split(/\bkeepAliveAfterResponse\(/)
      .slice(1)
      .map((call) => /,\s*"([^"\n]*)",?\s*\)/.exec(call)?.[1]),
  );

  it("finds the call sites", () => {
    expect(contexts.length).toBeGreaterThan(0);
  });

  it.each(contexts)("%s survives the event filter", (context) => {
    expect(context).toBeDefined();
    expect(filterSentryEvent({ tags: { context } }).tags).toEqual({ context });
  });
});
