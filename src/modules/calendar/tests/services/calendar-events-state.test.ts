import { describe, expect, it } from "vitest";
import { CALENDAR_NOT_CONNECTED_CODE } from "@/shared/utils/dates/calendar-events";
import { CalendarEventsRequestError } from "../../services/calendar-events-api";
import { calendarErrorInfo, calendarTruncated, calendarViewState, type CalendarStateInput } from "../../services/calendar-events-state";

const BASE: CalendarStateInput = {
  isDemo: false,
  calendarConnected: true,
  status: "success",
  error: null,
  hasData: true,
  count: 4,
};

describe("calendarViewState", () => {
  it.each<[string, Partial<CalendarStateInput>, ReturnType<typeof calendarViewState>]>([
    ["demo thắng mọi thứ", { isDemo: true, calendarConnected: false, status: "error", error: new Error("x") }, "demo"],
    ["demo khi đang tải", { isDemo: true, status: "pending", hasData: false, count: 0 }, "demo"],
    ["chưa cấp quyền Calendar", { calendarConnected: false }, "connect"],
    ["chưa cấp quyền Calendar dù đang tải", { calendarConnected: false, status: "pending" }, "connect"],
    [
      "403 calendar_not_connected dù phiên nói đã kết nối",
      { status: "error", error: new CalendarEventsRequestError("x", 403, CALENDAR_NOT_CONNECTED_CODE) },
      "connect",
    ],
    [
      "403 calendar_not_connected khi chưa có dữ liệu",
      {
        status: "error",
        error: new CalendarEventsRequestError("x", 403, CALENDAR_NOT_CONNECTED_CODE),
        hasData: false,
        count: 0,
      },
      "connect",
    ],
    [
      "403 không có code → lỗi",
      { status: "error", error: new CalendarEventsRequestError("x", 403), hasData: false, count: 0 },
      "error",
    ],
    [
      "code đúng nhưng status khác 403 → lỗi",
      {
        status: "error",
        error: new CalendarEventsRequestError("x", 400, CALENDAR_NOT_CONNECTED_CODE),
        hasData: false,
        count: 0,
      },
      "error",
    ],
    ["502 khi chưa có dữ liệu", { status: "error", error: new CalendarEventsRequestError("x", 502), hasData: false, count: 0 }, "error"],
    ["lỗi mạng khi chưa có dữ liệu", { status: "error", error: new TypeError("Failed to fetch"), hasData: false, count: 0 }, "error"],
    [
      "refetch nền lỗi, còn dữ liệu có sự kiện → giữ danh sách",
      { status: "error", error: new CalendarEventsRequestError("x", 502), count: 2 },
      "list",
    ],
    [
      "refetch nền lỗi, cửa sổ cũ không có sự kiện → giữ rỗng",
      { status: "error", error: new TypeError("Failed to fetch"), count: 0 },
      "empty",
    ],
    ["đang tải", { status: "pending", hasData: false, count: 0 }, "loading"],
    ["xong, cửa sổ không có sự kiện", { count: 0 }, "empty"],
    ["xong, có sự kiện", { count: 7 }, "list"],
  ])("%s", (_label, override, expected) => {
    expect(calendarViewState({ ...BASE, ...override })).toBe(expected);
  });
});

describe("calendarTruncated", () => {
  it.each<[ReturnType<typeof calendarViewState>, boolean]>([
    ["list", true],
    ["empty", true],
    ["demo", false],
    ["connect", false],
    ["loading", false],
    ["error", false],
  ])("trạng thái %s + dữ liệu bị cắt → %s", (state, expected) => {
    expect(calendarTruncated(state, true)).toBe(expected);
  });

  it.each<ReturnType<typeof calendarViewState>>(["list", "empty", "demo", "connect", "loading", "error"])(
    "trạng thái %s + dữ liệu không bị cắt → false",
    (state) => {
      expect(calendarTruncated(state, false)).toBe(false);
    },
  );

  it("chưa có dữ liệu (undefined) → false", () => {
    expect(calendarTruncated("list", undefined)).toBe(false);
  });
});

describe("calendarErrorInfo", () => {
  it("401 → báo hết phiên, không cho thử lại", () => {
    const info = calendarErrorInfo(new CalendarEventsRequestError("Chưa đăng nhập", 401));
    expect(info.canRetry).toBe(false);
    expect(info.message).toBe("Phiên đăng nhập đã hết hạn, hãy tải lại trang để đăng nhập lại.");
  });

  it.each([400, 403, 404])("4xx khác (%i) → hiện thông điệp của API, không cho thử lại", (status) => {
    const info = calendarErrorInfo(new CalendarEventsRequestError("Khoảng ngày không hợp lệ", status));
    expect(info).toMatchObject({ canRetry: false, message: "Khoảng ngày không hợp lệ" });
  });

  it("4xx với thông điệp toàn khoảng trắng → câu mặc định, không hứa thử lại", () => {
    const info = calendarErrorInfo(new CalendarEventsRequestError("   ", 400));
    expect(info.canRetry).toBe(false);
    expect(info.message.trim().length).toBeGreaterThan(0);
  });

  it.each<[string, unknown]>([
    ["500", new CalendarEventsRequestError("Lỗi máy chủ", 500)],
    ["502", new CalendarEventsRequestError("Google lỗi", 502)],
    ["503", new CalendarEventsRequestError("Chưa cấu hình", 503)],
    ["200 sai hình dạng", new CalendarEventsRequestError("x", 200)],
    ["lỗi mạng", new TypeError("Failed to fetch")],
    ["lỗi không phải Error", "sập mạng"],
    ["null", null],
  ])("%s → câu chung, cho thử lại", (_label, error) => {
    const info = calendarErrorInfo(error);
    expect(info.canRetry).toBe(true);
    expect(info.message).toMatch(/thử lại/);
  });

  it("câu chung nói về lịch chung, không nói riêng hôm nay", () => {
    expect(calendarErrorInfo(new TypeError("x")).message).toBe(
      "Có thể Google đang bận hoặc mạng chập chờn. Hãy thử lại sau giây lát.",
    );
  });
});
