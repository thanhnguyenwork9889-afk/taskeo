import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "@/shared/types";
import { shouldRetryTodayCalendar } from "../../../services/today-calendar/today-calendar-api";
import {
  CALENDAR_TODAY_QUERY_KEY,
  TODAY_CALENDAR_STALE_TIME_MS,
  calendarTodayQueryKey,
  todayCalendarQueryOptions,
  type TodayCalendarQueryInput,
} from "../../../services/today-calendar/today-calendar-query";

const BASE: TodayCalendarQueryInput = {
  isDemo: false,
  calendarConnected: true,
  timeZone: "Asia/Ho_Chi_Minh",
  today: "2026-11-30",
};

const EVENT: CalendarEvent = {
  id: "e1",
  start: "09:00",
  end: "10:00",
  title: "Họp đầu tuần",
  subtitle: "",
  color: "#7960CE",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("calendarTodayQueryKey", () => {
  it("CALENDAR_TODAY_QUERY_KEY là tiền tố của key lịch hôm nay", () => {
    const params = { tz: "Asia/Ho_Chi_Minh", today: "2026-11-30" };
    const key = calendarTodayQueryKey(params);
    expect(CALENDAR_TODAY_QUERY_KEY).toEqual(["calendar-today"]);
    expect(key).toEqual(["calendar-today", params]);
    expect(key.slice(0, CALENDAR_TODAY_QUERY_KEY.length)).toEqual([...CALENDAR_TODAY_QUERY_KEY]);
  });

  it("key lịch hôm nay đổi theo ngày và múi giờ", () => {
    const key = calendarTodayQueryKey({ tz: "UTC", today: "2026-11-30" });
    expect(key).not.toEqual(calendarTodayQueryKey({ tz: "UTC", today: "2026-12-01" }));
    expect(key).not.toEqual(calendarTodayQueryKey({ tz: "Asia/Ho_Chi_Minh", today: "2026-11-30" }));
  });
});

describe("todayCalendarQueryOptions", () => {
  it("demo → không gọi API (enabled false), kể cả khi đã kết nối", () => {
    expect(todayCalendarQueryOptions({ ...BASE, isDemo: true }).enabled).toBe(false);
    expect(todayCalendarQueryOptions({ ...BASE, isDemo: true, calendarConnected: false }).enabled).toBe(false);
  });

  it("chưa kết nối Calendar → không gọi API", () => {
    expect(todayCalendarQueryOptions({ ...BASE, calendarConnected: false }).enabled).toBe(false);
  });

  it("configured + đã kết nối → gọi API", () => {
    expect(todayCalendarQueryOptions(BASE).enabled).toBe(true);
  });

  it("queryKey mang tiền tố calendar-today, ngày và múi giờ", () => {
    const { queryKey } = todayCalendarQueryOptions(BASE);
    expect(queryKey).toEqual(["calendar-today", { tz: "Asia/Ho_Chi_Minh", today: "2026-11-30" }]);
    expect(queryKey.slice(0, CALENDAR_TODAY_QUERY_KEY.length)).toEqual([...CALENDAR_TODAY_QUERY_KEY]);
  });

  it("sang ngày mới → key khác", () => {
    const today = todayCalendarQueryOptions(BASE).queryKey;
    const tomorrow = todayCalendarQueryOptions({ ...BASE, today: "2026-12-01" }).queryKey;
    expect(tomorrow).not.toEqual(today);
  });

  it("đổi múi giờ → key khác", () => {
    const here = todayCalendarQueryOptions(BASE).queryKey;
    const there = todayCalendarQueryOptions({ ...BASE, timeZone: "America/New_York" }).queryKey;
    expect(there).not.toEqual(here);
  });

  it("staleTime 5 phút, retry dùng shouldRetryTodayCalendar", () => {
    const options = todayCalendarQueryOptions(BASE);
    expect(options.staleTime).toBe(300_000);
    expect(options.refetchOnWindowFocus).toBe(true);
    expect(TODAY_CALENDAR_STALE_TIME_MS).toBe(300_000);
    expect(options.retry).toBe(shouldRetryTodayCalendar);
  });

  it("queryFn gọi /api/calendar/today với tz và signal của TanStack", async () => {
    const fake = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: { events: [EVENT] }, error: null }), { status: 200 }));
    vi.stubGlobal("fetch", fake);
    const controller = new AbortController();
    const { queryFn } = todayCalendarQueryOptions(BASE);
    await expect(queryFn({ signal: controller.signal })).resolves.toEqual([EVENT]);
    expect(fake).toHaveBeenCalledWith(
      "/api/calendar/today?tz=Asia%2FHo_Chi_Minh",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const sent = fake.mock.calls[0]?.[1]?.signal;
    expect(sent?.aborted).toBe(false);
    controller.abort();
    expect(sent?.aborted).toBe(true);
  });
});
