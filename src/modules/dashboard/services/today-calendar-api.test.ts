import { afterEach, describe, expect, it, vi } from "vitest";
import { CALENDAR_NOT_CONNECTED_CODE, DEFAULT_EVENT_COLOR, EVENT_COLOR_BY_ID } from "@/shared/utils/calendar-events";
import { DEFAULT_TIME_ZONE } from "@/shared/utils/time-zone";
import type { CalendarEvent } from "@/shared/types/types";
import {
  CALENDAR_TODAY_PATH,
  CalendarRequestError,
  fetchTodayEvents,
  shouldRetryTodayCalendar,
  todayCalendarUrl,
} from "./today-calendar-api";
import { API_READ_TIMEOUT_MESSAGE, GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { isApiTimeoutError } from "@/core/http/api-envelope";
import { todayCalendarErrorInfo, todayCalendarViewState } from "./today-calendar-state";

const EVENT: CalendarEvent = {
  id: "e1",
  start: "09:00",
  end: "10:00",
  title: "Họp đầu tuần",
  subtitle: "Phòng A",
  color: "#7960CE",
};

const ALL_DAY: CalendarEvent = { ...EVENT, id: "e2", start: "Cả ngày", end: "", allDay: true };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function stubFetch(response: Response) {
  const fake = vi.fn(async () => response);
  vi.stubGlobal("fetch", fake);
  return fake;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function rejection(promise: Promise<unknown>): Promise<CalendarRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(CalendarRequestError);
    return error as CalendarRequestError;
  }
  throw new Error("expected rejection");
}

describe("CALENDAR_TODAY_PATH", () => {
  it("là /api/calendar/today", () => {
    expect(CALENDAR_TODAY_PATH).toBe("/api/calendar/today");
  });
});

describe("todayCalendarUrl", () => {
  it("mang tz đã encode", () => {
    expect(todayCalendarUrl({ tz: "Asia/Ho_Chi_Minh" })).toBe("/api/calendar/today?tz=Asia%2FHo_Chi_Minh");
    expect(todayCalendarUrl({ tz: DEFAULT_TIME_ZONE })).toContain("tz=Asia%2FHo_Chi_Minh");
  });

  it("encode cả dấu + của tên Etc/GMT", () => {
    expect(todayCalendarUrl({ tz: "Etc/GMT+7" })).toBe("/api/calendar/today?tz=Etc%2FGMT%2B7");
  });

  it("tz rỗng / khoảng trắng → không gửi query, server tự về mặc định", () => {
    expect(todayCalendarUrl({ tz: "" })).toBe(CALENDAR_TODAY_PATH);
    expect(todayCalendarUrl({ tz: "   " })).toBe(CALENDAR_TODAY_PATH);
  });
});

describe("CalendarRequestError", () => {
  it("mang message, status, code và name riêng", () => {
    const error = new CalendarRequestError("x", 403, CALENDAR_NOT_CONNECTED_CODE);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("CalendarRequestError");
    expect(error.message).toBe("x");
    expect(error.status).toBe(403);
    expect(error.code).toBe(CALENDAR_NOT_CONNECTED_CODE);
  });
});

describe("fetchTodayEvents", () => {
  it("200 → trả sự kiện, gọi đúng URL, Accept JSON và truyền signal", async () => {
    const fake = stubFetch(jsonResponse({ data: { events: [EVENT, ALL_DAY] }, error: null }));
    const controller = new AbortController();
    await expect(fetchTodayEvents({ tz: "UTC" }, controller.signal)).resolves.toEqual([EVENT, ALL_DAY]);
    expect(fake).toHaveBeenCalledWith(
      "/api/calendar/today?tz=UTC",
      expect.objectContaining({ signal: expect.any(AbortSignal), headers: { Accept: "application/json" } }),
    );
  });

  it("200 với mảng rỗng → []", async () => {
    stubFetch(jsonResponse({ data: { events: [] }, error: null }));
    await expect(fetchTodayEvents({ tz: "UTC" })).resolves.toEqual([]);
  });

  it.each([
    ["body không phải object", ["x"]],
    ["data null", { data: null, error: null }],
    ["thiếu events", { data: {}, error: null }],
    ["events là object", { data: { events: {} }, error: null }],
    ["events là chuỗi", { data: { events: "e1" }, error: null }],
    ["phần tử null", { data: { events: [null] }, error: null }],
    ["phần tử là chuỗi", { data: { events: ["e1"] }, error: null }],
    ["phần tử thiếu id", { data: { events: [{ ...EVENT, id: undefined }] }, error: null }],
    ["phần tử thiếu end", { data: { events: [{ ...EVENT, end: undefined }] }, error: null }],
    ["phần tử thiếu color", { data: { events: [{ ...EVENT, color: undefined }] }, error: null }],
    ["id không phải chuỗi", { data: { events: [{ ...EVENT, id: 1 }] }, error: null }],
    ["title là null", { data: { events: [{ ...EVENT, title: null }] }, error: null }],
    ["subtitle là số", { data: { events: [{ ...EVENT, subtitle: 0 }] }, error: null }],
    ["allDay là chuỗi", { data: { events: [{ ...ALL_DAY, allDay: "true" }] }, error: null }],
    ["endsToday là chuỗi", { data: { events: [{ ...EVENT, endsToday: "true" }] }, error: null }],
    ["allDay là số", { data: { events: [{ ...ALL_DAY, allDay: 1 }] }, error: null }],
    ["một phần tử trong nhiều phần tử bị sai", { data: { events: [EVENT, { id: "e3" }] }, error: null }],
    ["color là hex ngoài bảng màu", { data: { events: [{ ...EVENT, color: "#123456" }] }, error: null }],
    ["color là chuỗi tiêm CSS", { data: { events: [{ ...EVENT, color: "red; background: url(x)" }] }, error: null }],
    ["color có khoảng trắng kèm", { data: { events: [{ ...EVENT, color: "  #7960CE " }] }, error: null }],
    ["color là tên thuộc tính Object.prototype", { data: { events: [{ ...EVENT, color: "__proto__" }] }, error: null }],
  ])("200 sai hình dạng (%s) → lỗi hình dạng", async (_label, body) => {
    stubFetch(jsonResponse(body));
    const error = await rejection(fetchTodayEvents({ tz: "UTC" }));
    expect(error.status).toBe(200);
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("200 với mọi màu trong bảng màu của domain → hợp lệ", async () => {
    const events = [DEFAULT_EVENT_COLOR, ...Object.values(EVENT_COLOR_BY_ID)].map((color, index) => ({
      ...EVENT,
      id: `e${index}`,
      color,
    }));
    stubFetch(jsonResponse({ data: { events }, error: null }));
    await expect(fetchTodayEvents({ tz: "UTC" })).resolves.toEqual(events);
  });

  it("200 với allDay = false → hợp lệ", async () => {
    const event = { ...EVENT, allDay: false };
    stubFetch(jsonResponse({ data: { events: [event] }, error: null }));
    await expect(fetchTodayEvents({ tz: "UTC" })).resolves.toEqual([event]);
  });

  it("200 nhưng JSON hỏng → lỗi hình dạng, status 200", async () => {
    stubFetch(new Response("{not json", { status: 200 }));
    const error = await rejection(fetchTodayEvents({ tz: "UTC" }));
    expect(error.status).toBe(200);
  });

  it("403 kèm code calendar_not_connected → giữ status, code, message", async () => {
    stubFetch(
      jsonResponse({ data: null, error: { message: "Chưa kết nối Calendar", code: CALENDAR_NOT_CONNECTED_CODE } }, 403),
    );
    const error = await rejection(fetchTodayEvents({ tz: "UTC" }));
    expect(error.status).toBe(403);
    expect(error.code).toBe(CALENDAR_NOT_CONNECTED_CODE);
    expect(error.message).toBe("Chưa kết nối Calendar");
  });

  it("401 → giữ status 401", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Chưa đăng nhập" } }, 401));
    const error = await rejection(fetchTodayEvents({ tz: "UTC" }));
    expect(error.status).toBe(401);
    expect(error.message).toBe("Chưa đăng nhập");
    expect(error.code).toBeUndefined();
  });

  it("502 → giữ status 502", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Google lỗi" } }, 502));
    const error = await rejection(fetchTodayEvents({ tz: "UTC" }));
    expect(error.status).toBe(502);
    expect(error.message).toBe("Google lỗi");
  });

  it("lỗi với body không phải JSON → giữ status, thông điệp mặc định", async () => {
    stubFetch(new Response("<html>Bad gateway</html>", { status: 503 }));
    const error = await rejection(fetchTodayEvents({ tz: "UTC" }));
    expect(error.status).toBe(503);
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("message rỗng / khoảng trắng, code không phải chuỗi → thông điệp mặc định, bỏ code", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "  ", code: 42 } }, 500));
    const error = await rejection(fetchTodayEvents({ tz: "UTC" }));
    expect(error.status).toBe(500);
    expect(error.message.trim().length).toBeGreaterThan(0);
    expect(error.code).toBeUndefined();
  });

  it("bị huỷ khi đang đọc body → ném lại lý do huỷ", async () => {
    const controller = new AbortController();
    const response = new Response("{}", { status: 200 });
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort();
      throw new DOMException("The operation was aborted.", "AbortError");
    });
    stubFetch(response);
    const error = await fetchTodayEvents({ tz: "UTC" }, controller.signal).catch((reason: unknown) => reason);
    expect(error).not.toBeInstanceOf(CalendarRequestError);
    expect(error).toBe(controller.signal.reason);
  });

  it("bị huỷ khi đọc body của phản hồi lỗi → cũng ném lại lý do huỷ", async () => {
    const controller = new AbortController();
    const response = new Response("{}", { status: 502 });
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort(new DOMException("stop", "AbortError"));
      throw new DOMException("stop", "AbortError");
    });
    stubFetch(response);
    const error = await fetchTodayEvents({ tz: "UTC" }, controller.signal).catch((reason: unknown) => reason);
    expect(error).toBe(controller.signal.reason);
    expect(error).toMatchObject({ name: "AbortError" });
  });
});

describe("shouldRetryTodayCalendar", () => {
  it.each([400, 401, 403, 404, 500, 502, 503])("không retry khi server đã trả lời %i", (status) => {
    expect(shouldRetryTodayCalendar(0, new CalendarRequestError("x", status))).toBe(false);
  });

  it("lỗi mạng retry tối đa 1 lần", () => {
    const error = new TypeError("Failed to fetch");
    expect(shouldRetryTodayCalendar(0, error)).toBe(true);
    expect(shouldRetryTodayCalendar(1, error)).toBe(false);
  });
});

/** `fetch` treo tới khi signal của nó abort, như trình duyệt: reject bằng `signal.reason`. */
function hangingFetch() {
  const fake = vi.fn(
    (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
  );
  vi.stubGlobal("fetch", fake);
  return fake;
}

const run = (signal?: AbortSignal) => fetchTodayEvents({ tz: "UTC" }, signal);

describe("fetchTodayEvents · hạn chờ (T066)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("request treo → lỗi quá hạn đúng hạn, không sớm hơn", async () => {
    vi.useFakeTimers();
    hangingFetch();
    let settled: unknown;
    void run().catch((reason: unknown) => {
      settled = reason;
    });
    await vi.advanceTimersByTimeAsync(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["GET /api/calendar/today"] - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(isApiTimeoutError(settled)).toBe(true);
    expect((settled as Error).message).toBe(API_READ_TIMEOUT_MESSAGE);
    expect(shouldRetryTodayCalendar(0, settled)).toBe(false);
    expect(todayCalendarErrorInfo(settled).canRetry).toBe(true);
    const input = { isDemo: false, calendarConnected: true, status: "error", error: settled, hasData: false, count: 0 } as const;
    expect(todayCalendarViewState(input)).toBe("error");
  });

  it("signal ngoài abort trước hạn → giữ lỗi abort gốc", async () => {
    hangingFetch();
    const controller = new AbortController();
    const result = run(controller.signal).catch((reason: unknown) => reason);
    controller.abort();
    const error = await result;
    expect(error).toBe(controller.signal.reason);
    expect(isApiTimeoutError(error)).toBe(false);
  });
});
