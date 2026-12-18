import { afterEach, describe, expect, it, vi } from "vitest";
import { CALENDAR_NOT_CONNECTED_CODE, DEFAULT_EVENT_COLOR, EVENT_COLOR_BY_ID } from "@/shared/utils/calendar-events";
import type { CalendarRangeEvent } from "@/shared/types/types";
import {
  CALENDAR_EVENTS_PATH,
  CalendarEventsRequestError,
  calendarEventsUrl,
  fetchCalendarEvents,
  shouldRetryCalendarEvents,
} from "./calendar-events-api";
import { API_READ_TIMEOUT_MESSAGE, GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { isApiTimeoutError } from "@/core/http/api-envelope";
import { calendarErrorInfo, calendarViewState } from "./calendar-events-state";

const WINDOW = { from: "2026-11-30", to: "2026-12-06", tz: "Asia/Ho_Chi_Minh" } as const;

const EVENT: CalendarRangeEvent = {
  id: "e1",
  start: "09:00",
  end: "10:00",
  title: "Họp đầu tuần",
  subtitle: "Phòng A",
  color: "#7960CE",
  date: "2026-11-30",
  endDate: "2026-11-30",
};

const ALL_DAY: CalendarRangeEvent = {
  ...EVENT,
  id: "e2",
  start: "Cả ngày",
  end: "",
  allDay: true,
  date: "2026-12-01",
  endDate: "2026-12-03",
};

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

async function rejection(promise: Promise<unknown>): Promise<CalendarEventsRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(CalendarEventsRequestError);
    return error as CalendarEventsRequestError;
  }
  throw new Error("expected rejection");
}

describe("CALENDAR_EVENTS_PATH", () => {
  it("là /api/calendar/events", () => {
    expect(CALENDAR_EVENTS_PATH).toBe("/api/calendar/events");
  });
});

describe("calendarEventsUrl", () => {
  it("mang đủ from, to, tz đã encode", () => {
    expect(calendarEventsUrl(WINDOW)).toBe(
      "/api/calendar/events?from=2026-11-30&to=2026-12-06&tz=Asia%2FHo_Chi_Minh",
    );
  });

  it("encode cả dấu + của tên Etc/GMT", () => {
    expect(calendarEventsUrl({ ...WINDOW, tz: "Etc/GMT+7" })).toContain("tz=Etc%2FGMT%2B7");
  });

  it("tz rỗng / khoảng trắng → không gửi tz, from và to vẫn còn", () => {
    expect(calendarEventsUrl({ ...WINDOW, tz: "" })).toBe("/api/calendar/events?from=2026-11-30&to=2026-12-06");
    expect(calendarEventsUrl({ ...WINDOW, tz: "   " })).toBe("/api/calendar/events?from=2026-11-30&to=2026-12-06");
  });

  it("cửa sổ khác → URL khác", () => {
    expect(calendarEventsUrl({ ...WINDOW, from: "2026-12-07", to: "2026-12-13" })).toContain("from=2026-12-07");
  });
});

describe("CalendarEventsRequestError", () => {
  it("mang message, status, code và name riêng", () => {
    const error = new CalendarEventsRequestError("x", 403, CALENDAR_NOT_CONNECTED_CODE);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("CalendarEventsRequestError");
    expect(error.message).toBe("x");
    expect(error.status).toBe(403);
    expect(error.code).toBe(CALENDAR_NOT_CONNECTED_CODE);
  });

  it("không có code → code undefined", () => {
    expect(new CalendarEventsRequestError("x", 502).code).toBeUndefined();
  });
});

describe("fetchCalendarEvents", () => {
  it("200 → trả sự kiện, gọi đúng URL, Accept JSON và truyền signal", async () => {
    const fake = stubFetch(jsonResponse({ data: { events: [EVENT, ALL_DAY] }, error: null }));
    const controller = new AbortController();
    await expect(fetchCalendarEvents(WINDOW, controller.signal)).resolves.toEqual({ events: [EVENT, ALL_DAY], truncated: false });
    expect(fake).toHaveBeenCalledWith(
      "/api/calendar/events?from=2026-11-30&to=2026-12-06&tz=Asia%2FHo_Chi_Minh",
      expect.objectContaining({ signal: expect.any(AbortSignal), headers: { Accept: "application/json" } }),
    );
  });

  it("200 với mảng rỗng → []", async () => {
    stubFetch(jsonResponse({ data: { events: [] }, error: null }));
    await expect(fetchCalendarEvents(WINDOW)).resolves.toEqual({ events: [], truncated: false });
  });

  it("200 với allDay = false → hợp lệ", async () => {
    const event = { ...EVENT, allDay: false };
    stubFetch(jsonResponse({ data: { events: [event] }, error: null }));
    await expect(fetchCalendarEvents(WINDOW)).resolves.toEqual({ events: [event], truncated: false });
  });

  it("200 với 29/02 của năm nhuận → hợp lệ (phép kiểm ngày thật, không chỉ đếm chữ số)", async () => {
    const event = { ...EVENT, date: "2028-02-29", endDate: "2028-02-29" };
    stubFetch(jsonResponse({ data: { events: [event] }, error: null }));
    await expect(fetchCalendarEvents(WINDOW)).resolves.toEqual({ events: [event], truncated: false });
  });

  it("200 với ngày biên 01/01 và 31/12 → hợp lệ", async () => {
    const event = { ...EVENT, date: "2026-01-01", endDate: "2026-12-31" };
    stubFetch(jsonResponse({ data: { events: [event] }, error: null }));
    await expect(fetchCalendarEvents(WINDOW)).resolves.toEqual({ events: [event], truncated: false });
  });

  it("200 với mọi màu trong bảng màu của domain → hợp lệ", async () => {
    const events = [DEFAULT_EVENT_COLOR, ...Object.values(EVENT_COLOR_BY_ID)].map((color, index) => ({
      ...EVENT,
      id: `e${index}`,
      color,
    }));
    stubFetch(jsonResponse({ data: { events }, error: null }));
    await expect(fetchCalendarEvents(WINDOW)).resolves.toEqual({ events, truncated: false });
  });

  it("200 với truncated: true → đưa cờ xuống", async () => {
    stubFetch(jsonResponse({ data: { events: [EVENT], truncated: true }, error: null }));
    await expect(fetchCalendarEvents(WINDOW)).resolves.toEqual({ events: [EVENT], truncated: true });
  });

  it("200 với truncated: false → false", async () => {
    stubFetch(jsonResponse({ data: { events: [EVENT], truncated: false }, error: null }));
    await expect(fetchCalendarEvents(WINDOW)).resolves.toEqual({ events: [EVENT], truncated: false });
  });

  it("200 thiếu truncated (server cũ) → coi là false", async () => {
    stubFetch(jsonResponse({ data: { events: [EVENT] }, error: null }));
    const page = await fetchCalendarEvents(WINDOW);
    expect(page.truncated).toBe(false);
  });

  it.each([
    ["truncated là chuỗi", { data: { events: [EVENT], truncated: "yes" }, error: null }],
    ["truncated là chuỗi \"true\"", { data: { events: [EVENT], truncated: "true" }, error: null }],
    ["truncated là số", { data: { events: [EVENT], truncated: 1 }, error: null }],
    ["truncated là null", { data: { events: [EVENT], truncated: null }, error: null }],
    ["truncated là object", { data: { events: [EVENT], truncated: {} }, error: null }],
  ])("200 sai hình dạng (%s) → lỗi hình dạng", async (_label, body) => {
    stubFetch(jsonResponse(body));
    const error = await rejection(fetchCalendarEvents(WINDOW));
    expect(error.status).toBe(200);
    expect(error.message).toBe("Phản hồi lịch không hợp lệ");
  });

  it.each([
    ["body không phải object", ["x"]],
    ["body là null", null],
    ["data null", { data: null, error: null }],
    ["thiếu data", { error: null }],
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
    ["endsAtMidnight là chuỗi", { data: { events: [{ ...ALL_DAY, endsAtMidnight: "true" }] }, error: null }],
    ["allDay là số", { data: { events: [{ ...ALL_DAY, allDay: 1 }] }, error: null }],
    ["allDay là null", { data: { events: [{ ...ALL_DAY, allDay: null }] }, error: null }],
    ["một phần tử trong nhiều phần tử bị sai", { data: { events: [EVENT, { id: "e3" }] }, error: null }],
    ["color là hex ngoài bảng màu", { data: { events: [{ ...EVENT, color: "#123456" }] }, error: null }],
    ["color là chuỗi tiêm CSS", { data: { events: [{ ...EVENT, color: "red; background: url(x)" }] }, error: null }],
    ["color có khoảng trắng kèm", { data: { events: [{ ...EVENT, color: "  #7960CE " }] }, error: null }],
    ["color là tên thuộc tính Object.prototype", { data: { events: [{ ...EVENT, color: "__proto__" }] }, error: null }],
    ["thiếu date", { data: { events: [{ ...EVENT, date: undefined }] }, error: null }],
    ["thiếu endDate", { data: { events: [{ ...EVENT, endDate: undefined }] }, error: null }],
    ["date kiểu dd/MM/yyyy", { data: { events: [{ ...EVENT, date: "10/03/2026" }] }, error: null }],
    ["date không đệm 0", { data: { events: [{ ...EVENT, date: "2026-3-1" }] }, error: null }],
    ["date là số", { data: { events: [{ ...EVENT, date: 20261130 }] }, error: null }],
    ["date là mốc ISO đầy đủ", { data: { events: [{ ...EVENT, date: "2026-11-30T00:00:00Z" }] }, error: null }],
    ["date rỗng", { data: { events: [{ ...EVENT, date: "" }] }, error: null }],
    ["endDate kiểu dd/MM/yyyy", { data: { events: [{ ...EVENT, endDate: "06/12/2026" }] }, error: null }],
    ["endDate là null", { data: { events: [{ ...EVENT, endDate: null }] }, error: null }],
    // Đúng khuôn `YYYY-MM-DD` nhưng **không phải ngày có thật**: lưới ghép sự kiện vào ô theo
    // đúng chuỗi này, nên ngày không tồn tại phải bị từ chối ở guard chứ không được chuẩn hoá
    // âm thầm sang một ngày khác (`2026-02-30` → `2026-03-02`).
    ["date tháng 99 ngày 99", { data: { events: [{ ...EVENT, date: "2026-99-99" }] }, error: null }],
    ["date 30/02", { data: { events: [{ ...EVENT, date: "2026-02-30" }] }, error: null }],
    ["date 29/02 năm không nhuận", { data: { events: [{ ...EVENT, date: "2026-02-29" }] }, error: null }],
    ["date 31/04", { data: { events: [{ ...EVENT, date: "2026-04-31" }] }, error: null }],
    ["date tháng 00", { data: { events: [{ ...EVENT, date: "2026-00-10" }] }, error: null }],
    ["endDate tháng 99 ngày 99", { data: { events: [{ ...EVENT, endDate: "2026-99-99" }] }, error: null }],
    ["endDate 29/02 năm không nhuận", { data: { events: [{ ...EVENT, endDate: "2027-02-29" }] }, error: null }],
  ])("200 sai hình dạng (%s) → lỗi hình dạng", async (_label, body) => {
    stubFetch(jsonResponse(body));
    const error = await rejection(fetchCalendarEvents(WINDOW));
    expect(error.status).toBe(200);
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("200 nhưng JSON hỏng → lỗi hình dạng, status 200", async () => {
    stubFetch(new Response("{not json", { status: 200 }));
    const error = await rejection(fetchCalendarEvents(WINDOW));
    expect(error.status).toBe(200);
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("403 kèm code calendar_not_connected → giữ status, code, message", async () => {
    stubFetch(
      jsonResponse({ data: null, error: { message: "Chưa kết nối Calendar", code: CALENDAR_NOT_CONNECTED_CODE } }, 403),
    );
    const error = await rejection(fetchCalendarEvents(WINDOW));
    expect(error.status).toBe(403);
    expect(error.code).toBe(CALENDAR_NOT_CONNECTED_CODE);
    expect(error.message).toBe("Chưa kết nối Calendar");
  });

  it.each([400, 401, 502, 503])("mã %i → giữ status và thông điệp của API", async (status) => {
    stubFetch(jsonResponse({ data: null, error: { message: "Lỗi từ API" } }, status));
    const error = await rejection(fetchCalendarEvents(WINDOW));
    expect(error.status).toBe(status);
    expect(error.message).toBe("Lỗi từ API");
    expect(error.code).toBeUndefined();
  });

  it("lỗi với body không phải JSON → giữ status, thông điệp mặc định", async () => {
    stubFetch(new Response("<html>Bad gateway</html>", { status: 502 }));
    const error = await rejection(fetchCalendarEvents(WINDOW));
    expect(error.status).toBe(502);
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("body lỗi thiếu message, code không phải chuỗi → thông điệp mặc định, bỏ code", async () => {
    stubFetch(jsonResponse({ data: null, error: { code: 42 } }, 500));
    const error = await rejection(fetchCalendarEvents(WINDOW));
    expect(error.status).toBe(500);
    expect(error.message.trim().length).toBeGreaterThan(0);
    expect(error.code).toBeUndefined();
  });

  it("body lỗi có message toàn khoảng trắng → thông điệp mặc định", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "   " } }, 500));
    const error = await rejection(fetchCalendarEvents(WINDOW));
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("bị huỷ khi đang đọc body → ném lại lý do huỷ", async () => {
    const controller = new AbortController();
    const response = new Response("{}", { status: 200 });
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort();
      throw new DOMException("The operation was aborted.", "AbortError");
    });
    stubFetch(response);
    const error = await fetchCalendarEvents(WINDOW, controller.signal).catch((reason: unknown) => reason);
    expect(error).not.toBeInstanceOf(CalendarEventsRequestError);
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
    const error = await fetchCalendarEvents(WINDOW, controller.signal).catch((reason: unknown) => reason);
    expect(error).toBe(controller.signal.reason);
    expect(error).toMatchObject({ name: "AbortError" });
  });
});

describe("shouldRetryCalendarEvents", () => {
  it.each([400, 401, 403, 404, 500, 502, 503])("không retry khi server đã trả lời %i", (status) => {
    expect(shouldRetryCalendarEvents(0, new CalendarEventsRequestError("x", status))).toBe(false);
  });

  it("lỗi mạng retry tối đa 1 lần", () => {
    const error = new TypeError("Failed to fetch");
    expect(shouldRetryCalendarEvents(0, error)).toBe(true);
    expect(shouldRetryCalendarEvents(1, error)).toBe(false);
    expect(shouldRetryCalendarEvents(2, error)).toBe(false);
  });

  it("lỗi không phải Error cũng chỉ thử lại 1 lần", () => {
    expect(shouldRetryCalendarEvents(0, "sập mạng")).toBe(true);
    expect(shouldRetryCalendarEvents(1, "sập mạng")).toBe(false);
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

const run = (signal?: AbortSignal) => fetchCalendarEvents(WINDOW, signal);

describe("fetchCalendarEvents · hạn chờ (T066)", () => {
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
    await vi.advanceTimersByTimeAsync(GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["GET /api/calendar/events"] - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(isApiTimeoutError(settled)).toBe(true);
    expect((settled as Error).message).toBe(API_READ_TIMEOUT_MESSAGE);
    expect(shouldRetryCalendarEvents(0, settled)).toBe(false);
    expect(calendarErrorInfo(settled).canRetry).toBe(true);
    const input = { isDemo: false, calendarConnected: true, status: "error", error: settled, hasData: false, count: 0 } as const;
    expect(calendarViewState(input)).toBe("error");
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
