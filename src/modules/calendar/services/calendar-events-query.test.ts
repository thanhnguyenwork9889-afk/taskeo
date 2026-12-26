import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarRangeEvent } from "@/shared/types/types";
import { shouldRetryCalendarEvents } from "./calendar-events-api";
import {
  CALENDAR_RANGE_QUERY_KEY,
  CALENDAR_RANGE_STALE_TIME_MS,
  calendarEventsQueryOptions,
  calendarRangeQueryKey,
  type CalendarEventsQueryInput,
} from "./calendar-events-query";

const BASE: CalendarEventsQueryInput = {
  isDemo: false,
  calendarConnected: true,
  timeZone: "Asia/Ho_Chi_Minh",
  from: "2026-11-30",
  to: "2026-12-06",
};

const EVENT: CalendarRangeEvent = {
  id: "e1",
  start: "09:00",
  end: "10:00",
  title: "Họp đầu tuần",
  subtitle: "",
  color: "#7960CE",
  date: "2026-11-30",
  endDate: "2026-11-30",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("calendarRangeQueryKey", () => {
  it("CALENDAR_RANGE_QUERY_KEY là tiền tố của key cửa sổ lịch", () => {
    const params = { tz: "Asia/Ho_Chi_Minh", from: "2026-11-30", to: "2026-12-06" };
    const key = calendarRangeQueryKey(params);
    expect(CALENDAR_RANGE_QUERY_KEY).toEqual(["calendar-range"]);
    expect(key).toEqual(["calendar-range", params]);
    expect(key.slice(0, CALENDAR_RANGE_QUERY_KEY.length)).toEqual([...CALENDAR_RANGE_QUERY_KEY]);
  });

  it("phần hai của key chỉ gồm tz, from, to — không nhận thêm thứ gì khác", () => {
    const [, params] = calendarRangeQueryKey({ tz: "Asia/Ho_Chi_Minh", from: "2026-11-30", to: "2026-12-06" });
    expect(Object.keys(params).sort()).toEqual(["from", "to", "tz"]);
  });
});

describe("calendarEventsQueryOptions", () => {
  it("demo → không gọi API (enabled false), kể cả khi đã kết nối", () => {
    expect(calendarEventsQueryOptions({ ...BASE, isDemo: true }).enabled).toBe(false);
    expect(calendarEventsQueryOptions({ ...BASE, isDemo: true, calendarConnected: false }).enabled).toBe(false);
  });

  it("chưa cấp quyền Calendar → không gọi API", () => {
    expect(calendarEventsQueryOptions({ ...BASE, calendarConnected: false }).enabled).toBe(false);
  });

  it("configured + đã cấp quyền → gọi API", () => {
    expect(calendarEventsQueryOptions(BASE).enabled).toBe(true);
  });

  it("queryKey mang tiền tố calendar-range, múi giờ và hai đầu cửa sổ", () => {
    const { queryKey } = calendarEventsQueryOptions(BASE);
    expect(queryKey).toEqual(["calendar-range", { tz: "Asia/Ho_Chi_Minh", from: "2026-11-30", to: "2026-12-06" }]);
    expect(queryKey.slice(0, CALENDAR_RANGE_QUERY_KEY.length)).toEqual([...CALENDAR_RANGE_QUERY_KEY]);
  });

  it("cùng cửa sổ → hai key bằng nhau (đổi qua lại không gọi lại API trong staleTime)", () => {
    const first = calendarEventsQueryOptions(BASE).queryKey;
    const second = calendarEventsQueryOptions({ ...BASE }).queryKey;
    expect(second).toEqual(first);
  });

  it("hai cửa sổ khác nhau → hai key khác nhau", () => {
    const week = calendarEventsQueryOptions(BASE).queryKey;
    const nextWeek = calendarEventsQueryOptions({ ...BASE, from: "2026-12-07", to: "2026-12-13" }).queryKey;
    const month = calendarEventsQueryOptions({ ...BASE, from: "2026-11-30", to: "2027-01-10" }).queryKey;
    expect(nextWeek).not.toEqual(week);
    expect(month).not.toEqual(week);
    expect(month).not.toEqual(nextWeek);
  });

  it("đổi riêng from hoặc riêng to cũng ra key khác", () => {
    const base = calendarEventsQueryOptions(BASE).queryKey;
    expect(calendarEventsQueryOptions({ ...BASE, from: "2026-11-29" }).queryKey).not.toEqual(base);
    expect(calendarEventsQueryOptions({ ...BASE, to: "2026-12-07" }).queryKey).not.toEqual(base);
  });

  it("đổi múi giờ → key khác (tz nằm trong key)", () => {
    const here = calendarEventsQueryOptions(BASE).queryKey;
    const there = calendarEventsQueryOptions({ ...BASE, timeZone: "America/New_York" }).queryKey;
    expect(there).not.toEqual(here);
    expect(JSON.stringify(here)).toContain("Asia/Ho_Chi_Minh");
  });

  it("view không nằm trong key: cùng from/to với hai cách xem ra cùng key (quyết định D9)", () => {
    // Cách xem chỉ đổi cách vẽ; cửa sổ đã nằm trong from/to nên tuần ⇄ tháng tự là hai key khác.
    // Thừa `view` trong input (người gọi ở P12 có sẵn biến đó) cũng không được lọt vào key.
    const asWeek = calendarEventsQueryOptions({ ...BASE, view: "week" } as CalendarEventsQueryInput).queryKey;
    const asMonth = calendarEventsQueryOptions({ ...BASE, view: "month" } as CalendarEventsQueryInput).queryKey;
    expect(asMonth).toEqual(asWeek);
    expect(JSON.stringify(asWeek)).not.toContain("week");
    expect(JSON.stringify(asWeek)).not.toContain("month");
    expect(JSON.stringify(asWeek)).not.toContain("view");
  });

  it("staleTime 5 phút, retry dùng shouldRetryCalendarEvents", () => {
    const options = calendarEventsQueryOptions(BASE);
    expect(options.staleTime).toBe(300_000);
    expect(options.refetchOnWindowFocus).toBe(true);
    expect(CALENDAR_RANGE_STALE_TIME_MS).toBe(300_000);
    expect(options.retry).toBe(shouldRetryCalendarEvents);
  });

  it("queryFn gọi /api/calendar/events với from, to, tz và signal của TanStack", async () => {
    const fake = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ data: { events: [EVENT] }, error: null }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fake);
    const controller = new AbortController();
    const { queryFn } = calendarEventsQueryOptions(BASE);
    await expect(queryFn({ signal: controller.signal })).resolves.toEqual({ events: [EVENT], truncated: false });
    expect(fake).toHaveBeenCalledWith(
      "/api/calendar/events?from=2026-11-30&to=2026-12-06&tz=Asia%2FHo_Chi_Minh",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const sent = fake.mock.calls[0]?.[1]?.signal;
    expect(sent?.aborted).toBe(false);
    controller.abort();
    expect(sent?.aborted).toBe(true);
  });

  it("queryFn đưa truncated của server xuống", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ data: { events: [EVENT], truncated: true }, error: null }), { status: 200 })),
    );
    const { queryFn } = calendarEventsQueryOptions(BASE);
    await expect(queryFn({ signal: new AbortController().signal })).resolves.toEqual({ events: [EVENT], truncated: true });
  });
});
