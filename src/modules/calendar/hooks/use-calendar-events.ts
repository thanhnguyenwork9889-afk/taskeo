"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useUI, useViewer } from "@/shared/components/layout/ui-context";
import { calendarCells, DAY_VIEW_EVENT_LIMIT, eventsByDay, type CalendarCell, type CalendarDayEvents } from "../services/calendar-grid";
import { calendarWindow, type CalendarWindowRange } from "@/shared/utils/calendar-window";
import { sampleRangeEvents } from "@/modules/workspace";
import { deviceTimeZone } from "@/shared/utils/time-zone";
import type { CalendarRangeEvent, ISODate } from "@/shared/types/types";
import { calendarEventsQueryOptions } from "../services/calendar-events-query";
import { calendarTruncated, calendarViewState, type CalendarViewState } from "../services/calendar-events-state";
import { parseCalendarDateParam, parseCalendarViewParam, type CalendarUrlParams } from "../services/calendar-params";

// Nối dây trang Lịch (T021 · P12): URL → cửa sổ ngày → sự kiện → ô lưới.
//
// Hai hook tách nhau vì chúng cần hai vòng `<Suspense>` khác nhau:
// - `useCalendarWindow()` chỉ đọc URL + `useUI()` (context đồng bộ), nên tiêu đề và thanh điều
//   hướng vẽ được ngay, không chờ gì;
// - `useCalendarEvents(params)` gọi `useViewer()` (đọc Promise phiên đăng nhập bằng `use()`) nên
//   **phải** nằm trong `<Suspense>`; chỉ phần lưới chờ, không phải cả trang.
//   Nó nhận `params` thay vì tự đọc URL lần hai, nhờ vậy `<h1>`, thanh điều hướng và lưới chắc
//   chắn nói về cùng một cửa sổ.

/** Mảng rỗng dùng chung: để `useMemo` của `byDay` không chạy lại chỉ vì một mảng rỗng mới. */
const NO_EVENTS: readonly CalendarRangeEvent[] = Object.freeze([]);

/** Cửa sổ đang xem: tham số URL thô (`date` có thể `null`) + cửa sổ ngày đã dựng từ nó. */
export interface CalendarWindowParams extends CalendarUrlParams {
  window: CalendarWindowRange;
}

/**
 * Cửa sổ đang xem, đọc từ `?view=` / `?date=`.
 *
 * `getAll` (không phải `get`): `generateMetadata` phía server thấy cả mảng khi URL gửi lặp
 * (`?view=week&view=month`), nên client cũng phải đưa cả mảng vào parser — nếu dùng `get()` thì
 * client chỉ thấy "week" và `<title>` lệch `<h1>` (quyết định D5).
 *
 * `date === null` (URL không có `?date=`) → neo vào hôm nay của thiết bị (`useUI().today`), còn
 * `date` trả về vẫn là `null` để `calendarPageTitle` nói "Lịch tuần này" và `calendarHref` không
 * ghi `?date=` — URL "Hôm nay" luôn sạch.
 */
export function useCalendarWindow(): CalendarWindowParams {
  const search = useSearchParams();
  const { today } = useUI();
  const view = parseCalendarViewParam(search.getAll("view"));
  const date = parseCalendarDateParam(search.getAll("date"));
  // Memo để `window` giữ nguyên tham chiếu giữa các lần render, nhờ đó `useMemo` của
  // `cells` / `byDay` bên dưới mới có tác dụng.
  const window = useMemo(() => calendarWindow(view, date ?? today), [view, date, today]);
  return { view, date, window };
}

export interface CalendarEventsGrid {
  state: CalendarViewState;
  /** Ô ngày của cửa sổ: tuần 7, tháng 42 (`calendarCells`). */
  cells: CalendarCell[];
  /** Sự kiện theo ngày; ngày trống **không có key** (nơi vẽ dùng `?? EMPTY_DAY_EVENTS`). */
  byDay: ReadonlyMap<ISODate, CalendarDayEvents>;
  /**
   * Danh sách đang vẽ bị server cắt ở trần `RANGE_EVENTS_LIMIT` (T038). Chỉ `true` khi lưới đang
   * hiện dữ liệu thật (`calendarTruncated`); demo, đang tải, đang lỗi → `false`.
   */
  truncated: boolean;
  error: unknown;
  retry: () => void;
  retrying: boolean;
}

/**
 * Sự kiện của cửa sổ đang xem, đã xếp vào ô lưới.
 *
 * Chế độ demo: sự kiện lấy từ `sampleRangeEvents(today)` chứ không từ query (query đã
 * `enabled: false` nên không có request `/api/calendar/events` nào) — hai lớp chặn, như thẻ
 * "Lịch làm việc hôm nay". Dữ liệu mẫu vẫn đi qua `calendarCells` + `eventsByDay` để lưới vẽ
 * được y như dữ liệu thật; nó neo vào tuần của hôm nay, nên cửa sổ khác sẽ rỗng (đúng với
 * dữ liệu mẫu, không phải lỗi).
 *
 * Gọi `useViewer()` nên chỉ được dùng bên trong `<Suspense>`.
 */
export function useCalendarEvents({ window }: CalendarWindowParams): CalendarEventsGrid {
  const { isDemo, calendarConnected } = useViewer();
  const { today } = useUI();
  // `useState` chứ không `useMemo`: múi giờ thiết bị là thứ đọc **một lần** rồi không đổi trong
  // vòng đời trang, còn `useMemo` chỉ là gợi ý (React được phép bỏ cache và tính lại). Mỗi lần
  // tính lại là một `Intl.DateTimeFormat` mới (~34 KB native, xem `shared/utils/time-zone.ts`) và
  // không có gì bảo đảm chuỗi cũ được giữ cho query key.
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
  // Cách xem theo ngày liệt kê đủ mọi sự kiện, hai lưới còn lại cắt ở `CELL_EVENT_LIMIT` và hiện `+N`.
  const byDay = useMemo(
    () => eventsByDay(events, window, window.view === "day" ? DAY_VIEW_EVENT_LIMIT : undefined),
    [events, window],
  );
  const truncated = calendarTruncated(state, result.data?.truncated);
  return { state, cells, byDay, truncated, error: result.error, retry: () => void result.refetch(), retrying: result.isFetching };
}
