"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useUI, useViewer } from "@/shared/components/layout/ui-context";
import { calendarCells, DAY_VIEW_EVENT_LIMIT, eventsByDay, type CalendarCell, type CalendarDayEvents } from "../services/calendar-grid";
import { calendarWindow, type CalendarWindowRange } from "@/shared/utils/dates/calendar-window";
import { sampleRangeEvents } from "@/modules/workspace";
import { deviceTimeZone } from "@/shared/utils/dates/time-zone";
import type { CalendarRangeEvent, ISODate } from "@/shared/types";
import { calendarEventsQueryOptions } from "../services/calendar-events-query";
import { calendarTruncated, calendarViewState, type CalendarViewState } from "../services/calendar-events-state";
import { parseCalendarDateParam, parseCalendarViewParam, type CalendarUrlParams } from "../services/calendar-params";

// Nối dây trang Lịch: URL → cửa sổ ngày → sự kiện → ô lưới. Hai hook tách nhau vì chúng cần hai vòng
// `<Suspense>` khác nhau:
// - `useCalendarWindow()` chỉ đọc URL + `useUI()` (context đồng bộ), nên tiêu đề và thanh điều hướng vẽ được
//   ngay, không chờ gì;
// - `useCalendarEvents(params)` gọi `useViewer()` (đọc Promise phiên đăng nhập bằng `use()`) nên phải nằm
//   trong `<Suspense>`; chỉ phần lưới chờ, không phải cả trang.

/** Mảng rỗng dùng chung: để `useMemo` của `byDay` không chạy lại chỉ vì một mảng rỗng mới. */
const NO_EVENTS: readonly CalendarRangeEvent[] = Object.freeze([]);

/** Cửa sổ đang xem: tham số URL thô (`date` có thể `null`) + cửa sổ ngày đã dựng từ nó. */
export interface CalendarWindowParams extends CalendarUrlParams {
  window: CalendarWindowRange;
}

/** Cửa sổ đang xem, đọc từ `?view=` / `?date=`. */
export function useCalendarWindow(): CalendarWindowParams {
  const search = useSearchParams();
  const { today } = useUI();
  const view = parseCalendarViewParam(search.getAll("view"));
  const date = parseCalendarDateParam(search.getAll("date"));
  const window = useMemo(() => calendarWindow(view, date ?? today), [view, date, today]);
  return { view, date, window };
}

interface CalendarEventsGrid {
  state: CalendarViewState;
  /** Ô ngày của cửa sổ: tuần 7, tháng 42 (`calendarCells`). */
  cells: CalendarCell[];
  /** Sự kiện theo ngày; ngày trống không có key (nơi vẽ dùng `?? EMPTY_DAY_EVENTS`). */
  byDay: ReadonlyMap<ISODate, CalendarDayEvents>;
  /**
   * Danh sách đang vẽ bị server cắt ở trần `RANGE_EVENTS_LIMIT`. Chỉ `true` khi lưới đang hiện dữ liệu thật
   * (`calendarTruncated`); demo, đang tải, đang lỗi → `false`.
   */
  truncated: boolean;
  error: unknown;
  retry: () => void;
  retrying: boolean;
}

/**
 * Sự kiện của cửa sổ đang xem, đã xếp vào ô lưới. Gọi `useViewer()` nên chỉ được dùng bên trong `<Suspense>`.
 */
export function useCalendarEvents({ window }: CalendarWindowParams): CalendarEventsGrid {
  const { isDemo, calendarConnected } = useViewer();
  const { today } = useUI();
  const [timeZone] = useState(deviceTimeZone);
  const result = useQuery(
    calendarEventsQueryOptions({
      isDemo,
      calendarConnected,
      timeZone,
      from: window.from,
      to: window.to,
    }),
  );
  const demoEvents = useMemo(() => (isDemo ? sampleRangeEvents(today) : null), [isDemo, today]);
  const events = demoEvents ?? result.data?.events ?? NO_EVENTS;
  const state = calendarViewState({
    isDemo,
    calendarConnected,
    status: result.status,
    error: result.error,
    hasData: result.data !== undefined,
    count: events.length,
  });
  const cells = useMemo(() => calendarCells(window, today), [window, today]);
  const byDay = useMemo(
    () => eventsByDay(events, window, window.view === "day" ? DAY_VIEW_EVENT_LIMIT : undefined),
    [events, window],
  );
  const truncated = calendarTruncated(state, result.data?.truncated);
  return { state, cells, byDay, truncated, error: result.error, retry: () => void result.refetch(), retrying: result.isFetching };
}
