import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDelayedRuns } from "../../store/delayed-runs";

const DELAY_MS = 1_000;

describe("createDelayedRuns", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("đã bật → chạy đúng một lần khi đủ hạn", () => {
    const runs = createDelayedRuns();
    const task = vi.fn();
    runs.activate();

    runs.schedule(task, DELAY_MS);
    vi.advanceTimersByTime(DELAY_MS - 1);
    expect(task).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    vi.advanceTimersByTime(DELAY_MS);

    expect(task).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("dọn → huỷ mọi hẹn giờ và không nhận thêm", () => {
    const runs = createDelayedRuns();
    const task = vi.fn();
    const dispose = runs.activate();
    runs.schedule(task, DELAY_MS);
    runs.schedule(task, DELAY_MS * 2);

    dispose();
    runs.schedule(task, DELAY_MS);

    expect(vi.getTimerCount()).toBe(0);
    expect(task).not.toHaveBeenCalled();
  });

  it("bật lại sau khi dọn (StrictMode) → nhận hẹn giờ mới", () => {
    const runs = createDelayedRuns();
    const task = vi.fn();
    runs.activate()();
    runs.activate();

    runs.schedule(task, DELAY_MS);
    vi.advanceTimersByTime(DELAY_MS);

    expect(task).toHaveBeenCalledTimes(1);
  });
});
