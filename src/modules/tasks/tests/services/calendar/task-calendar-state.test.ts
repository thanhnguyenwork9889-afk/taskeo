import { describe, expect, it } from "vitest";
import { taskCalendarControl, type TaskCalendarControl, type TaskCalendarControlInput } from "../../../services/calendar/task-calendar-state";

const BASE: TaskCalendarControlInput = {
  isDemo: false,
  eventsConnected: true,
  dueDate: "2026-12-15",
  pending: false,
};

describe("taskCalendarControl", () => {
  it.each<[string, Partial<TaskCalendarControlInput>, TaskCalendarControl]>([
    ["configured đủ điều kiện → ready", {}, "ready"],
    ["demo → ready", { isDemo: true }, "ready"],
    ["demo không có hạn chót vẫn ready (khoá chỉ ở configured)", { isDemo: true, dueDate: null }, "ready"],
    ["demo chưa cấp calendar.events vẫn ready", { isDemo: true, eventsConnected: false, dueDate: null }, "ready"],
    ["demo đang gửi vẫn ready (demo không gửi gì)", { isDemo: true, pending: true }, "ready"],
    ["chưa cấp calendar.events → connect", { eventsConnected: false }, "connect"],
    ["chưa cấp quyền đứng trước chưa có hạn chót", { eventsConnected: false, dueDate: null }, "connect"],
    ["chưa cấp quyền đứng trước đang gửi", { eventsConnected: false, pending: true }, "connect"],
    ["không có hạn chót → no_due", { dueDate: null }, "no_due"],
    ["không có hạn chót đứng trước đang gửi", { dueDate: null, pending: true }, "no_due"],
    ["đang gửi → pending", { pending: true }, "pending"],
  ])("%s", (_name, overrides, expected) => {
    expect(taskCalendarControl({ ...BASE, ...overrides })).toBe(expected);
  });

  it("không đổi object đầu vào", () => {
    const input = Object.freeze({ ...BASE, dueDate: null });
    expect(taskCalendarControl(input)).toBe("no_due");
    expect(input).toEqual({ ...BASE, dueDate: null });
  });
});
