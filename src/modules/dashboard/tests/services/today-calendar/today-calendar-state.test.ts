import { describe, expect, it } from "vitest";
import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/dates/calendar-events";
import { CalendarRequestError } from "../../../services/today-calendar/today-calendar-api";
import {
  todayCalendarErrorInfo,
  todayCalendarViewState,
  type TodayCalendarStateInput,
} from "../../../services/today-calendar/today-calendar-state";

const BASE: TodayCalendarStateInput = {
  isDemo: false,
  calendarConnected: true,
  status: "success",
  error: null,
  hasData: true,
  count: 2,
};

describe("todayCalendarViewState", () => {
  it.each<[string, Partial<TodayCalendarStateInput>, ReturnType<typeof todayCalendarViewState>]>([
    ["demo thắng mọi thứ", { isDemo: true, calendarConnected: false, status: "error", error: new Error("x") }, "demo"],
    ["demo khi đang tải", { isDemo: true, status: "pending" }, "demo"],
    ["chưa kết nối Calendar", { calendarConnected: false }, "connect"],
    ["chưa kết nối Calendar dù đang tải", { calendarConnected: false, status: "pending" }, "connect"],
    [
      "403 calendar_not_connected dù phiên nói đã kết nối",
      { status: "error", error: new CalendarRequestError("x", 403, CALENDAR_NOT_CONNECTED_CODE) },
      "connect",
    ],
    ["403 không có code → lỗi", { status: "error", error: new CalendarRequestError("x", 403), hasData: false }, "error"],
    [
      "code đúng nhưng status khác 403 → lỗi",
      { status: "error", error: new CalendarRequestError("x", 400, CALENDAR_NOT_CONNECTED_CODE), hasData: false },
      "error",
    ],
    ["502", { status: "error", error: new CalendarRequestError("x", 502), hasData: false, count: 0 }, "error"],
    ["lỗi mạng", { status: "error", error: new TypeError("Failed to fetch"), hasData: false, count: 0 }, "error"],
    [
      "refetch nền lỗi, còn dữ liệu có sự kiện → giữ danh sách",
      { status: "error", error: new CalendarRequestError("x", 502), count: 2 },
      "list",
    ],
    [
      "refetch nền lỗi, dữ liệu cũ rỗng → giữ rỗng",
      { status: "error", error: new TypeError("Failed to fetch"), count: 0 },
      "empty",
    ],
    ["đang tải", { status: "pending", hasData: false, count: 0 }, "loading"],
    ["xong, lịch trống", { count: 0 }, "empty"],
    ["xong, có sự kiện", { count: 3 }, "list"],
  ])("%s", (_label, override, expected) => {
    expect(todayCalendarViewState({ ...BASE, ...override })).toBe(expected);
  });
});

describe("todayCalendarErrorInfo", () => {
  it("401 → báo hết phiên, không cho thử lại", () => {
    const info = todayCalendarErrorInfo(new CalendarRequestError("Chưa đăng nhập", 401));
    expect(info.canRetry).toBe(false);
    expect(info.message).toBe("Phiên đăng nhập đã hết hạn, hãy tải lại trang để đăng nhập lại.");
  });

  it.each([400, 403, 404])("4xx khác (%i) → hiện thông điệp của API, không cho thử lại", (status) => {
    const info = todayCalendarErrorInfo(new CalendarRequestError("Tham số không hợp lệ", status));
    expect(info).toMatchObject({ canRetry: false, message: "Tham số không hợp lệ" });
  });

  it("4xx với thông điệp toàn khoảng trắng → câu mặc định, không hứa thử lại", () => {
    const info = todayCalendarErrorInfo(new CalendarRequestError("   ", 400));
    expect(info.canRetry).toBe(false);
    expect(info.message.trim().length).toBeGreaterThan(0);
  });

  it.each<[string, unknown]>([
    ["502", new CalendarRequestError("Google lỗi", 502)],
    ["503", new CalendarRequestError("Chưa cấu hình", 503)],
    ["200 sai hình dạng", new CalendarRequestError("x", 200)],
    ["lỗi mạng", new TypeError("Failed to fetch")],
    ["null", null],
  ])("%s → câu chung, cho thử lại", (_label, error) => {
    const info = todayCalendarErrorInfo(error);
    expect(info.canRetry).toBe(true);
    expect(info.message).toMatch(/thử lại/);
  });
});
