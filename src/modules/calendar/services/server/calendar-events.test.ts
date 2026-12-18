import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CALENDAR_EVENT_FIELDS,
  RANGE_EVENTS_LIMIT,
  RANGE_EVENTS_MAX_PAGES,
  RANGE_EVENTS_PAGE_SIZE,
  TODAY_EVENTS_LIMIT,
} from "@/shared/utils/calendar-events";
import type { CalendarEvent, CalendarRangeEvent } from "@/shared/types/types";

const mocks = vi.hoisted(() => ({
  hasGoogleScope: vi.fn(),
  getGoogleAuth: vi.fn(),
  googleCalendar: vi.fn(),
}));

vi.mock("@/core/google/granted-scopes", () => ({ hasGoogleScope: mocks.hasGoogleScope }));
vi.mock("googleapis", () => ({ google: { calendar: mocks.googleCalendar } }));
vi.mock("@/core/google/client", () => ({ getGoogleAuth: mocks.getGoogleAuth }));

import {
  CALENDAR_TOTAL_TIMEOUT_MS,
  getCalendarEventsInRange,
  getTodayCalendarEvents,
  type CalendarEventsClient,
  type CalendarEventsDeps,
  type CalendarWindow,
  type TodayEventsWindow,
} from "./calendar-events";
import { GOOGLE_SCOPES } from "@/core/google/scopes";
import { withGoogleDeadline } from "@/core/google/deadline";

const USER = "user-1";
const SECRET_TOKEN = "ya29.SECRET-ACCESS-TOKEN";
const SECRET_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events?access_token=leak";

const WINDOW: TodayEventsWindow = {
  timeZone: "Asia/Ho_Chi_Minh",
  timeMin: "2026-11-30T17:00:00Z",
  timeMax: "2026-12-01T17:00:00Z",
};

/** Dữ liệu thô kiểu Google: đảo thứ tự, có sự kiện cả ngày và một sự kiện đã huỷ. */
const RAW_ITEMS = [
  {
    id: "evt-chieu",
    summary: "Họp đánh giá",
    location: "Phòng 3",
    colorId: "7",
    start: { dateTime: "2026-12-01T07:30:00Z" },
    end: { dateTime: "2026-12-01T08:30:00Z" },
  },
  {
    id: "evt-ca-ngay",
    summary: "Nghỉ phép",
    start: { date: "2026-12-01" },
    end: { date: "2026-12-02" },
  },
  {
    id: "evt-sang",
    summary: "Daily",
    start: { dateTime: "2026-12-01T02:00:00Z" },
    end: { dateTime: "2026-12-01T02:15:00Z" },
  },
  { id: "evt-huy", status: "cancelled", start: { dateTime: "2026-12-01T01:00:00Z" } },
];

/**
 * Kỳ vọng viết tay cho `RAW_ITEMS` (cố tình **không** gọi lại `toTodayCalendarEvents`, nếu không
 * lỗi map / sắp xếp trong `getTodayCalendarEvents` sẽ tự khớp với chính nó):
 * sự kiện cả ngày lên trước, phần còn lại theo giờ bắt đầu, sự kiện `cancelled` bị bỏ.
 * Giờ là HH:mm theo `WINDOW.timeZone` (UTC+7); màu lấy theo `colorId` (7 = Peacock), vắng thì màu brand.
 */
const EXPECTED_EVENTS: CalendarEvent[] = [
  {
    id: "evt-ca-ngay",
    title: "Nghỉ phép",
    subtitle: "",
    color: "#7960CE",
    start: "Cả ngày",
    end: "",
    allDay: true,
  },
  { id: "evt-sang", title: "Daily", subtitle: "", color: "#7960CE", start: "09:00", end: "09:15" },
  {
    id: "evt-chieu",
    title: "Họp đánh giá",
    subtitle: "Phòng 3",
    color: "#039BE5",
    start: "14:30",
    end: "15:30",
  },
];

/** Chữ ký `events.list` thật: mock khai đúng kiểu này nên `params` / `options` được kiểm kiểu. */
type EventsList = CalendarEventsClient["events"]["list"];
type EventsListResult = Awaited<ReturnType<EventsList>>;

function fakeCalendar() {
  const list = vi.fn<EventsList>();
  const calendar: CalendarEventsClient = { events: { list } };
  return { calendar, list };
}

/** Phản hồi cố tình sai kiểu (`items` null / object / chuỗi): vượt khỏi `Schema$Events` nên phải ép kiểu. */
function mockRawData(list: ReturnType<typeof fakeCalendar>["list"], data: unknown) {
  list.mockResolvedValue({ data } as EventsListResult);
}

function fakeDeps(calendar: CalendarEventsClient, overrides: Partial<CalendarEventsDeps> = {}) {
  const hasCalendarScope = vi.fn<CalendarEventsDeps["hasCalendarScope"]>().mockResolvedValue(true);
  const getCalendar = vi.fn<CalendarEventsDeps["getCalendar"]>().mockResolvedValue(calendar);
  const deps: CalendarEventsDeps = { hasCalendarScope, getCalendar, ...overrides };
  return { deps, hasCalendarScope, getCalendar };
}

/** Promise treo mãi, đúng kiểu trả về của `events.list`. */
function neverResolves(): Promise<EventsListResult> {
  return new Promise<EventsListResult>(() => {});
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function namedError(name: string): Error {
  const error = new Error(`chi tiết nội bộ ${SECRET_TOKEN}`);
  error.name = name;
  return error;
}

function fakeGaxiosError(status: number) {
  const error = new Error(`Request failed: Bearer ${SECRET_TOKEN} ${SECRET_URL}`);
  return Object.assign(error, {
    status,
    config: { url: SECRET_URL, headers: { Authorization: `Bearer ${SECRET_TOKEN}` } },
    response: { status, data: { error: { message: SECRET_TOKEN } } },
  });
}

/**
 * Lỗi gaxios thật khi Google từ chối refresh token (người dùng gỡ quyền / token hết hạn):
 * 400 + `response.data.error = "invalid_grant"` (T026).
 */
function fakeRevokedError() {
  const error = new Error(`invalid_grant ${SECRET_TOKEN}`);
  return Object.assign(error, {
    name: "GaxiosError",
    status: 400,
    [Symbol.for("gaxios-gaxios-error")]: true,
    config: { url: "https://oauth2.googleapis.com/token", data: `refresh_token=${SECRET_TOKEN}` },
    response: {
      status: 400,
      data: { error: "invalid_grant", error_description: "Token has been expired or revoked." },
    },
  });
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  mocks.hasGoogleScope.mockReset();
  mocks.getGoogleAuth.mockReset();
  mocks.googleCalendar.mockReset();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Đúng một dòng log, đúng thông báo, chỉ các trường an toàn, và tuyệt đối không có token / URL. */
function expectSafeLog(expectedMessage: string, expected: Record<string, unknown>) {
  expect(errorSpy).toHaveBeenCalledTimes(1);
  const [message, fields] = errorSpy.mock.calls[0] as [string, Record<string, unknown>];
  expect(message).toBe(expectedMessage);
  expect(fields).toEqual(expected);
  expect(fields).not.toHaveProperty("message");
  const json = JSON.stringify(errorSpy.mock.calls);
  expect(json).not.toContain(SECRET_TOKEN);
  expect(json).not.toContain("chi tiết nội bộ");
  expect(json).not.toContain("googleapis.com");
  expect(json).not.toContain("Bearer");
  expect(json).not.toContain("access_token");
}

const TODAY_LOG_MESSAGE = "[google/calendar] Không lấy được sự kiện hôm nay";
const RANGE_LOG_MESSAGE = "[google/calendar] Không lấy được sự kiện trong khoảng";

function expectSafeSingleLog(expected: Record<string, unknown>) {
  expectSafeLog(TODAY_LOG_MESSAGE, expected);
}

describe("getTodayCalendarEvents", () => {
  it("chưa có calendar.readonly → not_connected, không gọi getCalendar, không log", async () => {
    const { calendar, list } = fakeCalendar();
    const { deps, hasCalendarScope, getCalendar } = fakeDeps(calendar);
    hasCalendarScope.mockResolvedValue(false);

    await expect(getTodayCalendarEvents(USER, WINDOW, deps)).resolves.toEqual({ status: "not_connected" });
    expect(hasCalendarScope).toHaveBeenCalledWith(USER);
    expect(getCalendar).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("gọi events.list đúng tham số lịch primary, có signal chưa huỷ", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockResolvedValue({ data: { items: [] } });
    const { deps, getCalendar } = fakeDeps(calendar);

    await expect(getTodayCalendarEvents(USER, WINDOW, deps)).resolves.toEqual({ status: "ok", events: [] });
    expect(getCalendar).toHaveBeenCalledWith(USER);
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith(
      {
        calendarId: "primary",
        singleEvents: true,
        orderBy: "startTime",
        showDeleted: false,
        timeMin: WINDOW.timeMin,
        timeMax: WINDOW.timeMax,
        timeZone: WINDOW.timeZone,
        maxResults: TODAY_EVENTS_LIMIT,
        fields: CALENDAR_EVENT_FIELDS,
      },
      { signal: expect.any(AbortSignal) },
    );
    // `orderBy: "startTime"` chỉ hợp lệ khi `singleEvents: true` (nếu không Google trả 400).
    const [params, options] = list.mock.calls[0] ?? [];
    expect(params?.singleEvents).toBe(true);
    expect(params?.orderBy).toBe("startTime");
    expect(params?.fields).toBe(CALENDAR_EVENT_FIELDS);
    expect(options?.signal?.aborted).toBe(false);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("items có dữ liệu → map đúng, cả ngày lên trước, bỏ sự kiện đã huỷ", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockResolvedValue({ data: { timeZone: WINDOW.timeZone, items: RAW_ITEMS } });
    const { deps } = fakeDeps(calendar);

    const result = await getTodayCalendarEvents(USER, WINDOW, deps);
    // Thứ tự id khẳng định riêng: lỗi sắp xếp hiện ngay trong thông báo lỗi.
    expect(result.status === "ok" ? result.events.map((event) => event.id) : null).toEqual([
      "evt-ca-ngay",
      "evt-sang",
      "evt-chieu",
    ]);
    expect(result).toEqual({ status: "ok", events: EXPECTED_EVENTS });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("sự kiện bắt đầu từ hôm trước và còn sang hôm sau → Cả ngày theo ngày của cửa sổ", async () => {
    const { calendar, list } = fakeCalendar();
    const long = { id: "long", start: { dateTime: "2026-11-30T15:00:00Z" }, end: { dateTime: "2026-12-02T02:00:00Z" } };
    list.mockResolvedValue({ data: { items: [long] } });
    const { deps } = fakeDeps(calendar);

    const result = await getTodayCalendarEvents(USER, WINDOW, deps);

    expect(result).toMatchObject({ status: "ok", events: [{ id: "long", start: "Cả ngày", end: "", allDay: true }] });
  });

  it.each([
    ["items vắng", {}],
    ["items null", { items: null }],
    ["items là object", { items: { id: "x" } }],
    ["items là chuỗi", { items: "nope" }],
    ["data rỗng", undefined],
  ])("%s → ok với danh sách rỗng, không log", async (_label, data) => {
    const { calendar, list } = fakeCalendar();
    mockRawData(list, data ?? {});
    const { deps } = fakeDeps(calendar);

    await expect(getTodayCalendarEvents(USER, WINDOW, deps)).resolves.toEqual({ status: "ok", events: [] });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("getCalendar ném GoogleNotConnectedError → not_connected, không log", async () => {
    const { calendar, list } = fakeCalendar();
    const { deps, getCalendar } = fakeDeps(calendar);
    getCalendar.mockRejectedValue(namedError("GoogleNotConnectedError"));

    await expect(getTodayCalendarEvents(USER, WINDOW, deps)).resolves.toEqual({ status: "not_connected" });
    expect(list).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("GoogleScopeMissingError → not_connected, không log", async () => {
    const { calendar } = fakeCalendar();
    const { deps, getCalendar } = fakeDeps(calendar);
    getCalendar.mockRejectedValue(namedError("GoogleScopeMissingError"));

    await expect(getTodayCalendarEvents(USER, WINDOW, deps)).resolves.toEqual({ status: "not_connected" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([403, 500])("lỗi gaxios %i mang token / URL → error, đúng một dòng log an toàn", async (status) => {
    const { calendar, list } = fakeCalendar();
    list.mockRejectedValue(fakeGaxiosError(status));
    const { deps } = fakeDeps(calendar);

    await expect(getTodayCalendarEvents(USER, WINDOW, deps)).resolves.toEqual({ status: "error" });
    expectSafeSingleLog({ userId: USER, error: "GaxiosError", status });
  });

  it("token bị thu hồi (400 invalid_grant) → not_connected, không console.error", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockRejectedValue(fakeRevokedError());
    const { deps } = fakeDeps(calendar);

    await expect(getTodayCalendarEvents(USER, WINDOW, deps)).resolves.toEqual({ status: "not_connected" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("lỗi lạ mang token trong message → log chỉ có tên lỗi", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockRejectedValue(namedError("TypeError"));
    const { deps } = fakeDeps(calendar);

    await expect(getTodayCalendarEvents(USER, WINDOW, deps)).resolves.toEqual({ status: "error" });
    expectSafeSingleLog({ userId: USER, error: "TypeError" });
  });

  it("hasCalendarScope ném → error, log an toàn, không gọi getCalendar", async () => {
    const { calendar } = fakeCalendar();
    const { deps, hasCalendarScope, getCalendar } = fakeDeps(calendar);
    hasCalendarScope.mockRejectedValue(namedError("PrismaClientKnownRequestError"));

    await expect(getTodayCalendarEvents(USER, WINDOW, deps)).resolves.toEqual({ status: "error" });
    expect(getCalendar).not.toHaveBeenCalled();
    expectSafeSingleLog({ userId: USER, error: "PrismaClientKnownRequestError" });
  });

  it("quá hạn tổng mặc định → error, signal huỷ bằng TimeoutError, dọn timer", async () => {
    vi.useFakeTimers();
    const { calendar, list } = fakeCalendar();
    const late = deferred<EventsListResult>();
    list.mockReturnValue(late.promise);
    const { deps } = fakeDeps(calendar);

    const pending = getTodayCalendarEvents(USER, WINDOW, deps);
    await vi.advanceTimersByTimeAsync(CALENDAR_TOTAL_TIMEOUT_MS - 1);
    expect(errorSpy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await expect(pending).resolves.toEqual({ status: "error" });
    expect(CALENDAR_TOTAL_TIMEOUT_MS).toBe(10_000);
    expect(vi.getTimerCount()).toBe(0);
    const signal = list.mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(true);
    expect(signal?.reason).toMatchObject({ name: "TimeoutError" });

    // Kết quả muộn bị bỏ qua: không đổi kết quả, không log thêm.
    late.resolve({ data: { items: RAW_ITEMS } });
    await vi.advanceTimersByTimeAsync(0);
    expectSafeSingleLog({ userId: USER, error: "TimeoutError" });
  });

  it("totalTimeoutMs nhỏ + events.list treo → error, signal bị abort", async () => {
    vi.useFakeTimers();
    const { calendar, list } = fakeCalendar();
    list.mockReturnValue(neverResolves());
    const { deps } = fakeDeps(calendar, { totalTimeoutMs: 50 });

    const pending = getTodayCalendarEvents(USER, WINDOW, deps);
    await vi.advanceTimersByTimeAsync(50);

    await expect(pending).resolves.toEqual({ status: "error" });
    expect(list.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expectSafeSingleLog({ userId: USER, error: "TimeoutError" });
  });

  it("getCalendar resolve muộn (sau hạn) → không gọi events.list", async () => {
    vi.useFakeTimers();
    const { calendar, list } = fakeCalendar();
    const late = deferred<CalendarEventsClient>();
    const { deps, getCalendar } = fakeDeps(calendar);
    getCalendar.mockReturnValue(late.promise);

    const pending = getTodayCalendarEvents(USER, WINDOW, deps);
    await vi.advanceTimersByTimeAsync(CALENDAR_TOTAL_TIMEOUT_MS);
    await expect(pending).resolves.toEqual({ status: "error" });

    late.resolve(calendar);
    await vi.advanceTimersByTimeAsync(0);
    expect(list).not.toHaveBeenCalled();
  });
});

/**
 * Cửa sổ rộng 42 ngày (trần `CALENDAR_RANGE_MAX_DAYS`, đúng lưới tháng 11/2026):
 * 26/10/2026 → 06/12/2026 theo giờ VN (UTC+7), nên `timeMax` là 00:00 ngày 07/12 địa phương.
 */
const RANGE_WINDOW: CalendarWindow = {
  timeZone: "Asia/Ho_Chi_Minh",
  timeMin: "2026-10-25T17:00:00Z",
  timeMax: "2026-12-06T17:00:00Z",
};

/** Một sự kiện cả ngày kéo dài nhiều ngày (`end.date` exclusive) và một sự kiện có giờ. */
const RANGE_RAW_ITEMS = [
  {
    id: "evt-hop",
    summary: "Họp đánh giá",
    location: "Phòng 3",
    colorId: "7",
    start: { dateTime: "2026-11-11T07:30:00Z" },
    end: { dateTime: "2026-11-11T08:30:00Z" },
  },
  {
    id: "evt-nghi",
    summary: "Nghỉ phép",
    start: { date: "2026-11-10" },
    // Exclusive: sự kiện phủ 10/11 → 12/11, nên `endDate` phải là `2026-11-12`.
    end: { date: "2026-11-13" },
  },
];

/**
 * Kỳ vọng viết tay cho `RANGE_RAW_ITEMS` (không gọi lại `toRangeCalendarEvents`):
 * cả ngày lên trước, giờ theo UTC+7, `endDate` đã quy về inclusive.
 */
const RANGE_EXPECTED: CalendarRangeEvent[] = [
  {
    id: "evt-nghi",
    title: "Nghỉ phép",
    subtitle: "",
    color: "#7960CE",
    start: "Cả ngày",
    end: "",
    allDay: true,
    date: "2026-11-10",
    endDate: "2026-11-12",
  },
  {
    id: "evt-hop",
    title: "Họp đánh giá",
    subtitle: "Phòng 3",
    color: "#039BE5",
    start: "14:30",
    end: "15:30",
    date: "2026-11-11",
    endDate: "2026-11-11",
  },
];

/** `config` / `response.config` mang token ở nhiều dạng header: không được rò ra log. */
function tokenCarryingError(status: number) {
  const error = new Error(`Request failed ${SECRET_URL}`);
  const config = { url: SECRET_URL, headers: { authorization: `Bearer ${SECRET_TOKEN}` } };
  return Object.assign(error, {
    status,
    config,
    response: { status, config, data: { error: { message: `token ${SECRET_TOKEN}` } } },
  });
}

describe("getCalendarEventsInRange", () => {
  it("chưa có calendar.readonly → not_connected, không gọi getCalendar, không log", async () => {
    const { calendar, list } = fakeCalendar();
    const { deps, hasCalendarScope, getCalendar } = fakeDeps(calendar);
    hasCalendarScope.mockResolvedValue(false);

    await expect(getCalendarEventsInRange(USER, RANGE_WINDOW, deps)).resolves.toEqual({
      status: "not_connected",
    });
    expect(hasCalendarScope).toHaveBeenCalledWith(USER);
    expect(getCalendar).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("gọi events.list đúng tham số cửa sổ 42 ngày, maxResults = RANGE_EVENTS_PAGE_SIZE", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockResolvedValue({ data: { items: [] } });
    const { deps, getCalendar } = fakeDeps(calendar);

    await expect(getCalendarEventsInRange(USER, RANGE_WINDOW, deps)).resolves.toEqual({
      status: "ok",
      events: [],
      truncated: false,
    });
    expect(getCalendar).toHaveBeenCalledWith(USER);
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith(
      {
        calendarId: "primary",
        singleEvents: true,
        orderBy: "startTime",
        showDeleted: false,
        timeMin: RANGE_WINDOW.timeMin,
        timeMax: RANGE_WINDOW.timeMax,
        timeZone: RANGE_WINDOW.timeZone,
        maxResults: RANGE_EVENTS_PAGE_SIZE,
        fields: CALENDAR_EVENT_FIELDS,
      },
      { signal: expect.any(AbortSignal) },
    );
    const [params, options] = list.mock.calls[0] ?? [];
    expect(params?.maxResults).toBe(RANGE_EVENTS_PAGE_SIZE);
    expect(RANGE_EVENTS_PAGE_SIZE).toBe(250);
    // `orderBy: "startTime"` chỉ hợp lệ khi `singleEvents: true` (nếu không Google trả 400).
    expect(params?.singleEvents).toBe(true);
    expect(params?.orderBy).toBe("startTime");
    expect(params?.showDeleted).toBe(false);
    expect(params?.fields).toBe(CALENDAR_EVENT_FIELDS);
    expect(options?.signal?.aborted).toBe(false);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("hai hàm dùng cùng tham số events.list, chỉ khác maxResults", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockResolvedValue({ data: { items: [] } });
    const { deps } = fakeDeps(calendar);

    await getTodayCalendarEvents(USER, RANGE_WINDOW, deps);
    await getCalendarEventsInRange(USER, RANGE_WINDOW, deps);

    const [todayParams, rangeParams] = list.mock.calls.map(([params]) => params);
    expect({ ...todayParams, maxResults: undefined }).toEqual({ ...rangeParams, maxResults: undefined });
    expect(todayParams?.maxResults).toBe(TODAY_EVENTS_LIMIT);
    expect(rangeParams?.maxResults).toBe(RANGE_EVENTS_PAGE_SIZE);
  });

  it("items có dữ liệu → ok với khoảng ngày inclusive, cả ngày lên trước", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockResolvedValue({ data: { timeZone: RANGE_WINDOW.timeZone, items: RANGE_RAW_ITEMS } });
    const { deps } = fakeDeps(calendar);

    const result = await getCalendarEventsInRange(USER, RANGE_WINDOW, deps);
    expect(result.status === "ok" ? result.events.map((event) => event.id) : null).toEqual([
      "evt-nghi",
      "evt-hop",
    ]);
    expect(result).toEqual({ status: "ok", events: RANGE_EXPECTED, truncated: false });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["items vắng", {}],
    ["items null", { items: null }],
    ["items là object", { items: { id: "x" } }],
    ["data rỗng", undefined],
  ])("%s → ok với danh sách rỗng, không log", async (_label, data) => {
    const { calendar, list } = fakeCalendar();
    mockRawData(list, data ?? {});
    const { deps } = fakeDeps(calendar);

    await expect(getCalendarEventsInRange(USER, RANGE_WINDOW, deps)).resolves.toEqual({
      status: "ok",
      events: [],
      truncated: false,
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each(["GoogleScopeMissingError", "GoogleNotConnectedError"])(
    "getCalendar ném %s → not_connected, không log",
    async (name) => {
      const { calendar, list } = fakeCalendar();
      const { deps, getCalendar } = fakeDeps(calendar);
      getCalendar.mockRejectedValue(namedError(name));

      await expect(getCalendarEventsInRange(USER, RANGE_WINDOW, deps)).resolves.toEqual({
        status: "not_connected",
      });
      expect(list).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
    },
  );

  it.each([403, 500])("lỗi gaxios %i → error, đúng một dòng log an toàn", async (status) => {
    const { calendar, list } = fakeCalendar();
    list.mockRejectedValue(fakeGaxiosError(status));
    const { deps } = fakeDeps(calendar);

    await expect(getCalendarEventsInRange(USER, RANGE_WINDOW, deps)).resolves.toEqual({ status: "error" });
    expectSafeLog(RANGE_LOG_MESSAGE, { userId: USER, error: "GaxiosError", status });
  });

  it("token bị thu hồi (400 invalid_grant) → not_connected, không console.error", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockRejectedValue(fakeRevokedError());
    const { deps } = fakeDeps(calendar);

    await expect(getCalendarEventsInRange(USER, RANGE_WINDOW, deps)).resolves.toEqual({
      status: "not_connected",
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("lỗi mang token trong config.headers.authorization / response.config → không đối số log nào chứa token", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockRejectedValue(tokenCarryingError(403));
    const { deps } = fakeDeps(calendar);

    await expect(getCalendarEventsInRange(USER, RANGE_WINDOW, deps)).resolves.toEqual({ status: "error" });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    // Từng đối số một: không chỉ dòng thông báo mà cả object trường kèm theo.
    const loggedArgs: unknown[] = errorSpy.mock.calls.flat();
    for (const arg of loggedArgs) {
      const text = typeof arg === "string" ? arg : JSON.stringify(arg);
      expect(text).not.toContain(SECRET_TOKEN);
      expect(text).not.toContain(SECRET_URL);
      expect(text).not.toContain("Bearer");
      expect(text).not.toContain("authorization");
    }
    expectSafeLog(RANGE_LOG_MESSAGE, { userId: USER, error: "GaxiosError", status: 403 });
  });

  it("lỗi lạ mang token trong message → log chỉ có tên lỗi", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockRejectedValue(namedError("TypeError"));
    const { deps } = fakeDeps(calendar);

    await expect(getCalendarEventsInRange(USER, RANGE_WINDOW, deps)).resolves.toEqual({ status: "error" });
    expectSafeLog(RANGE_LOG_MESSAGE, { userId: USER, error: "TypeError" });
  });

  it("quá hạn tổng → error, request đang bay bị abort, dọn timer", async () => {
    vi.useFakeTimers();
    const { calendar, list } = fakeCalendar();
    const late = deferred<EventsListResult>();
    list.mockReturnValue(late.promise);
    const { deps } = fakeDeps(calendar, { totalTimeoutMs: 50 });

    const pending = getCalendarEventsInRange(USER, RANGE_WINDOW, deps);
    await vi.advanceTimersByTimeAsync(49);
    expect(errorSpy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await expect(pending).resolves.toEqual({ status: "error" });
    const signal = list.mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(true);
    expect(signal?.reason).toMatchObject({ name: "TimeoutError" });
    expect(vi.getTimerCount()).toBe(0);

    // Kết quả muộn bị bỏ qua: không đổi kết quả, không log thêm.
    late.resolve({ data: { items: RANGE_RAW_ITEMS } });
    await vi.advanceTimersByTimeAsync(0);
    expectSafeLog(RANGE_LOG_MESSAGE, { userId: USER, error: "TimeoutError" });
  });

  it("hạn tổng mặc định vẫn là 10 s khi deps không ghi đè", async () => {
    vi.useFakeTimers();
    const { calendar, list } = fakeCalendar();
    list.mockReturnValue(neverResolves());
    const { deps } = fakeDeps(calendar);

    const pending = getCalendarEventsInRange(USER, RANGE_WINDOW, deps);
    await vi.advanceTimersByTimeAsync(CALENDAR_TOTAL_TIMEOUT_MS - 1);
    expect(errorSpy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await expect(pending).resolves.toEqual({ status: "error" });
    expect(list.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expectSafeLog(RANGE_LOG_MESSAGE, { userId: USER, error: "TimeoutError" });
  });

  it("hasCalendarScope ném → error, log an toàn, không gọi getCalendar", async () => {
    const { calendar } = fakeCalendar();
    const { deps, hasCalendarScope, getCalendar } = fakeDeps(calendar);
    hasCalendarScope.mockRejectedValue(namedError("PrismaClientKnownRequestError"));

    await expect(getCalendarEventsInRange(USER, RANGE_WINDOW, deps)).resolves.toEqual({ status: "error" });
    expect(getCalendar).not.toHaveBeenCalled();
    expectSafeLog(RANGE_LOG_MESSAGE, { userId: USER, error: "PrismaClientKnownRequestError" });
  });

  it("thiếu calendar.readonly ở defaultDeps → không nạp client / googleapis", async () => {
    mocks.hasGoogleScope.mockResolvedValue(false);

    await expect(getCalendarEventsInRange(USER, RANGE_WINDOW)).resolves.toEqual({ status: "not_connected" });
    expect(mocks.hasGoogleScope).toHaveBeenCalledWith(USER, GOOGLE_SCOPES.calendarRead);
    expect(mocks.getGoogleAuth).not.toHaveBeenCalled();
    expect(mocks.googleCalendar).not.toHaveBeenCalled();
  });
});

/** Sự kiện có giờ (30 phút) bắt đầu `startIso`, nằm trong `RANGE_WINDOW`. */
function timedItem(id: string, startIso: string) {
  const end = new Date(Date.parse(startIso) + 30 * 60_000).toISOString();
  return { id, summary: id, start: { dateTime: startIso }, end: { dateTime: end } };
}

/** Một trang phản hồi `events.list`; `nextPageToken` vắng khi không truyền (có thể sai kiểu). */
function page(items: unknown, nextPageToken?: unknown): EventsListResult {
  const data: Record<string, unknown> = { items };
  if (nextPageToken !== undefined) data.nextPageToken = nextPageToken;
  return { data } as EventsListResult;
}

/** `count` sự kiện có giờ liên tiếp (cách 1 phút) từ `baseMs`, id `${prefix}-${i}`. */
function manyItems(prefix: string, count: number, baseMs: number) {
  return Array.from({ length: count }, (_, i) =>
    timedItem(`${prefix}-${i}`, new Date(baseMs + i * 60_000).toISOString()),
  );
}

function sentParams(list: ReturnType<typeof fakeCalendar>["list"]) {
  return list.mock.calls.map(([params]) => params);
}

function eventIds(result: Awaited<ReturnType<typeof getCalendarEventsInRange>>) {
  return result.status === "ok" ? result.events.map((event) => event.id) : null;
}

const P1 = timedItem("p1", "2026-11-02T02:00:00Z");
const P2 = timedItem("p2", "2026-11-20T02:00:00Z");

describe("getCalendarEventsInRange · phân trang (T038)", () => {
  it("AC1 · 3 trang A → B → hết: đúng pageToken, tham số khác giữ nguyên, cùng signal, gộp đủ", async () => {
    const { calendar, list } = fakeCalendar();
    list
      .mockResolvedValueOnce(page([P1], "tok-A"))
      .mockResolvedValueOnce(page([P2], "tok-B"))
      // Trang cuối có sự kiện cả ngày sớm hơn mọi trang trước: chỉ lên đầu nếu `toEvents` chạy
      // một lần trên mảng đã gộp (map từng trang rồi nối thì thứ tự theo trang).
      .mockResolvedValueOnce(
        page([
          timedItem("p3", "2026-12-01T02:00:00Z"),
          { id: "p3-ca-ngay", start: { date: "2026-10-27" }, end: { date: "2026-10-28" } },
        ]),
      );
    const { deps } = fakeDeps(calendar);

    const result = await getCalendarEventsInRange(USER, RANGE_WINDOW, deps);

    expect(list).toHaveBeenCalledTimes(3);
    const [first, second, third] = sentParams(list);
    expect(first).not.toHaveProperty("pageToken");
    expect(first).toEqual({
      calendarId: "primary",
      singleEvents: true,
      orderBy: "startTime",
      showDeleted: false,
      timeMin: RANGE_WINDOW.timeMin,
      timeMax: RANGE_WINDOW.timeMax,
      timeZone: RANGE_WINDOW.timeZone,
      maxResults: RANGE_EVENTS_PAGE_SIZE,
      fields: CALENDAR_EVENT_FIELDS,
    });
    expect(second).toEqual({ ...first, pageToken: "tok-A" });
    expect(third).toEqual({ ...first, pageToken: "tok-B" });

    const signals = list.mock.calls.map(([, options]) => options?.signal);
    expect(signals[0]).toBeInstanceOf(AbortSignal);
    expect(signals[1]).toBe(signals[0]);
    expect(signals[2]).toBe(signals[0]);
    expect(signals[0]?.aborted).toBe(false);

    expect(eventIds(result)).toEqual(["p3-ca-ngay", "p1", "p2", "p3"]);
    expect(result).toMatchObject({ status: "ok", truncated: false });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("trang giữa có items không phải mảng → bỏ trang đó, vẫn đọc tiếp theo token", async () => {
    const { calendar, list } = fakeCalendar();
    list
      .mockResolvedValueOnce(page([P1], "tok-A"))
      .mockResolvedValueOnce(page({ id: "x" }, "tok-B"))
      .mockResolvedValueOnce(page([P2]));
    const { deps } = fakeDeps(calendar);

    const result = await getCalendarEventsInRange(USER, RANGE_WINDOW, deps);
    expect(list).toHaveBeenCalledTimes(3);
    expect(eventIds(result)).toEqual(["p1", "p2"]);
    expect(result).toMatchObject({ status: "ok", truncated: false });
  });

  it("AC2 · Google luôn trả nextPageToken → đúng 8 lần gọi, truncated: true, ≤ 2000 sự kiện", async () => {
    const { calendar, list } = fakeCalendar();
    const base = Date.parse("2026-10-26T00:00:00Z");
    let n = 0;
    list.mockImplementation(async () => {
      n += 1;
      return page(manyItems(`p${n}`, RANGE_EVENTS_PAGE_SIZE, base + n * 86_400_000), `tok-${n}`);
    });
    const { deps } = fakeDeps(calendar);

    const result = await getCalendarEventsInRange(USER, RANGE_WINDOW, deps);

    expect(RANGE_EVENTS_MAX_PAGES).toBe(8);
    expect(list).toHaveBeenCalledTimes(RANGE_EVENTS_MAX_PAGES);
    expect(sentParams(list).map((params) => params?.pageToken)).toEqual([
      undefined,
      "tok-1",
      "tok-2",
      "tok-3",
      "tok-4",
      "tok-5",
      "tok-6",
      "tok-7",
    ]);
    expect(result).toMatchObject({ status: "ok", truncated: true });
    const events = result.status === "ok" ? result.events : [];
    expect(events).toHaveLength(RANGE_EVENTS_PAGE_SIZE * RANGE_EVENTS_MAX_PAGES);
    expect(events.length).toBeLessThanOrEqual(RANGE_EVENTS_LIMIT);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("đủ 8 trang, trang cuối hết token → truncated: false", async () => {
    const { calendar, list } = fakeCalendar();
    let n = 0;
    list.mockImplementation(async () => {
      n += 1;
      const next = n < RANGE_EVENTS_MAX_PAGES ? `tok-${n}` : undefined;
      return page([timedItem(`p${n}`, `2026-11-0${n}T02:00:00Z`)], next);
    });
    const { deps } = fakeDeps(calendar);

    const result = await getCalendarEventsInRange(USER, RANGE_WINDOW, deps);
    expect(list).toHaveBeenCalledTimes(RANGE_EVENTS_MAX_PAGES);
    expect(result).toMatchObject({ status: "ok", truncated: false });
    expect(result.status === "ok" ? result.events : []).toHaveLength(RANGE_EVENTS_MAX_PAGES);
  });

  it("trang thứ 8 trả lại đúng token vừa gửi → dừng, truncated: false", async () => {
    const { calendar, list } = fakeCalendar();
    let n = 0;
    list.mockImplementation(async () => {
      n += 1;
      // Trang 8 (đã gửi `tok-7`) trả lại `tok-7`.
      const next = `tok-${Math.min(n, RANGE_EVENTS_MAX_PAGES - 1)}`;
      return page([timedItem(`p${n}`, `2026-11-0${n}T02:00:00Z`)], next);
    });
    const { deps } = fakeDeps(calendar);

    const result = await getCalendarEventsInRange(USER, RANGE_WINDOW, deps);
    expect(list).toHaveBeenCalledTimes(RANGE_EVENTS_MAX_PAGES);
    expect(result).toMatchObject({ status: "ok", truncated: false });
  });

  it("AC3 · trang 2 ném lỗi gaxios → error, không trả nửa chừng, đúng một dòng log an toàn", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockResolvedValueOnce(page([P1], "tok-A")).mockRejectedValueOnce(fakeGaxiosError(500));
    const { deps } = fakeDeps(calendar);

    await expect(getCalendarEventsInRange(USER, RANGE_WINDOW, deps)).resolves.toEqual({ status: "error" });
    expect(list).toHaveBeenCalledTimes(2);
    expect(sentParams(list)[1]?.pageToken).toBe("tok-A");
    expectSafeLog(RANGE_LOG_MESSAGE, { userId: USER, error: "GaxiosError", status: 500 });
  });

  it("AC3 · trang 2 invalid_grant → not_connected, không log", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockResolvedValueOnce(page([P1], "tok-A")).mockRejectedValueOnce(fakeRevokedError());
    const { deps } = fakeDeps(calendar);

    await expect(getCalendarEventsInRange(USER, RANGE_WINDOW, deps)).resolves.toEqual({
      status: "not_connected",
    });
    expect(list).toHaveBeenCalledTimes(2);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("AC3 · trang 2 treo quá hạn tổng → error, signal của trang 2 bị abort bằng TimeoutError", async () => {
    vi.useFakeTimers();
    const { calendar, list } = fakeCalendar();
    list.mockResolvedValueOnce(page([P1], "tok-A")).mockReturnValueOnce(neverResolves());
    const { deps } = fakeDeps(calendar, { totalTimeoutMs: 50 });

    const pending = getCalendarEventsInRange(USER, RANGE_WINDOW, deps);
    await vi.advanceTimersByTimeAsync(50);

    await expect(pending).resolves.toEqual({ status: "error" });
    expect(list).toHaveBeenCalledTimes(2);
    const signal = list.mock.calls[1]?.[1]?.signal;
    expect(signal?.aborted).toBe(true);
    expect(signal?.reason).toMatchObject({ name: "TimeoutError" });
    expect(vi.getTimerCount()).toBe(0);
    expectSafeLog(RANGE_LOG_MESSAGE, { userId: USER, error: "TimeoutError" });
  });

  it("trang 1 về sau hạn tổng (kèm token) → không gọi trang 2", async () => {
    vi.useFakeTimers();
    const { calendar, list } = fakeCalendar();
    const late = deferred<EventsListResult>();
    list.mockReturnValueOnce(late.promise).mockResolvedValue(page([]));
    const { deps } = fakeDeps(calendar, { totalTimeoutMs: 50 });

    const pending = getCalendarEventsInRange(USER, RANGE_WINDOW, deps);
    await vi.advanceTimersByTimeAsync(50);
    await expect(pending).resolves.toEqual({ status: "error" });

    late.resolve(page([P1], "tok-A"));
    await vi.advanceTimersByTimeAsync(0);
    expect(list).toHaveBeenCalledTimes(1);
    expectSafeLog(RANGE_LOG_MESSAGE, { userId: USER, error: "TimeoutError" });
  });

  it.each([
    ["rỗng", ""],
    ["null", null],
    ["số", 42],
    ["object", { token: "x" }],
  ])("AC4 · nextPageToken %s → dừng sau trang 1, truncated: false", async (_label, token) => {
    const { calendar, list } = fakeCalendar();
    list.mockResolvedValueOnce(page([P1], token)).mockResolvedValue(page([P2]));
    const { deps } = fakeDeps(calendar);

    const result = await getCalendarEventsInRange(USER, RANGE_WINDOW, deps);
    expect(list).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ status: "ok", truncated: false });
    expect(eventIds(result)).toEqual(["p1"]);
  });

  it("R6 · chu kỳ token A → B → A → dừng ở trang 3, không đọc lại trang, không gộp trùng", async () => {
    const { calendar, list } = fakeCalendar();
    list
      .mockResolvedValueOnce(page([P1], "tok-A"))
      .mockResolvedValueOnce(page([P2], "tok-B"))
      .mockResolvedValueOnce(page([timedItem("p3", "2026-11-25T02:00:00Z")], "tok-A"))
      .mockResolvedValue(page([timedItem("lap", "2026-11-26T02:00:00Z")], "tok-B"));
    const { deps } = fakeDeps(calendar);

    const result = await getCalendarEventsInRange(USER, RANGE_WINDOW, deps);
    expect(list).toHaveBeenCalledTimes(3);
    expect(result).toMatchObject({ status: "ok", truncated: false });
    expect(eventIds(result)).toEqual(["p1", "p2", "p3"]);
  });

  it("AC4 · nextPageToken trùng token vừa gửi → dừng, không gọi thêm", async () => {
    const { calendar, list } = fakeCalendar();
    list
      .mockResolvedValueOnce(page([P1], "tok-A"))
      .mockResolvedValueOnce(page([P2], "tok-A"))
      .mockResolvedValue(page([timedItem("lap", "2026-11-25T02:00:00Z")], "tok-A"));
    const { deps } = fakeDeps(calendar);

    const result = await getCalendarEventsInRange(USER, RANGE_WINDOW, deps);
    expect(list).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ status: "ok", truncated: false });
    expect(eventIds(result)).toEqual(["p1", "p2"]);
  });

  it("AC5 · fields có nextPageToken; today gọi đúng một lần, không gửi pageToken dù phản hồi có token", async () => {
    expect(CALENDAR_EVENT_FIELDS).toContain("nextPageToken");
    const { calendar, list } = fakeCalendar();
    list.mockResolvedValue({ data: { items: RAW_ITEMS, nextPageToken: "tok-A" } });
    const { deps } = fakeDeps(calendar);

    const result = await getTodayCalendarEvents(USER, WINDOW, deps);
    expect(list).toHaveBeenCalledTimes(1);
    expect(sentParams(list)[0]).not.toHaveProperty("pageToken");
    expect(result).toEqual({ status: "ok", events: EXPECTED_EVENTS });
    expect(result).not.toHaveProperty("truncated");
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe("defaultDeps", () => {
  it("thiếu calendar.readonly → kiểm đúng scope, không nạp client / googleapis", async () => {
    mocks.hasGoogleScope.mockResolvedValue(false);

    await expect(getTodayCalendarEvents(USER, WINDOW)).resolves.toEqual({ status: "not_connected" });
    expect(mocks.hasGoogleScope).toHaveBeenCalledWith(USER, GOOGLE_SCOPES.calendarRead);
    expect(mocks.hasGoogleScope).toHaveBeenCalledTimes(1);
    expect(mocks.getGoogleAuth).not.toHaveBeenCalled();
    expect(mocks.googleCalendar).not.toHaveBeenCalled();
  });

  it("có scope → dùng client Calendar theo user", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockResolvedValue({ data: { items: RAW_ITEMS } });
    mocks.hasGoogleScope.mockResolvedValue(true);
    mocks.getGoogleAuth.mockResolvedValue({ kind: "oauth2" });
    mocks.googleCalendar.mockReturnValue(calendar);

    await expect(getTodayCalendarEvents(USER, WINDOW)).resolves.toMatchObject({ status: "ok" });
    expect(mocks.getGoogleAuth).toHaveBeenCalledWith(USER);
    expect(mocks.googleCalendar).toHaveBeenCalledWith(
      expect.objectContaining({ version: "v3", auth: { kind: "oauth2" }, retry: false }),
    );
  });
});

describe("request bị client bỏ (T066)", () => {
  it("getTodayCalendarEvents: abort → error, không log", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockReturnValue(neverResolves());
    const { deps } = fakeDeps(calendar);
    const request = new AbortController();

    const pending = withGoogleDeadline(60_000, request.signal, () => getTodayCalendarEvents(USER, WINDOW, deps));
    await vi.waitFor(() => expect(list).toHaveBeenCalled());
    request.abort();

    await expect(pending).resolves.toEqual({ status: "error" });
    expect(console.error).not.toHaveBeenCalled();
  });
  it("getCalendarEventsInRange: abort → error, không log", async () => {
    const { calendar, list } = fakeCalendar();
    list.mockReturnValue(neverResolves());
    const { deps } = fakeDeps(calendar);
    const request = new AbortController();

    const pending = withGoogleDeadline(60_000, request.signal, () => getCalendarEventsInRange(USER, RANGE_WINDOW, deps));
    await vi.waitFor(() => expect(list).toHaveBeenCalled());
    request.abort();

    await expect(pending).resolves.toEqual({ status: "error" });
    expect(console.error).not.toHaveBeenCalled();
  });
});
