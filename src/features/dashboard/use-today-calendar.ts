"use client";

import { useQuery } from "@tanstack/react-query";
import { useUI, useViewer } from "@/components/layout/ui-context";
import { DEFAULT_TIME_ZONE } from "@/domain/time-zone";
import type { CalendarEvent } from "@/domain/types";
import { todayCalendarQueryOptions } from "./today-calendar-query";
import { todayCalendarViewState, type TodayCalendarViewState } from "./today-calendar-state";

/**
 * Múi giờ IANA của thiết bị, gửi lên server qua `?tz=` để biên "hôm nay" trùng đồng hồ trình duyệt.
 * Giá trị chỉ đi vào query key và URL fetch, **không** in ra HTML, nên không gây lệch hydration —
 * thêm nữa `AppShell` chỉ render nội dung trang sau khi mount nên server không vẽ thẻ này.
 * Runtime không có dữ liệu múi giờ (trả rỗng) → dùng cùng mặc định với server.
 */
export function deviceTimeZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && zone.trim() ? zone.trim() : DEFAULT_TIME_ZONE;
}

export interface TodayCalendarList {
  state: TodayCalendarViewState;
  events: CalendarEvent[];
  error: unknown;
  retry: () => void;
  retrying: boolean;
}

/**
 * Sự kiện hôm nay cho thẻ Tổng quan: gọi `GET /api/calendar/today` (chỉ khi configured + đã cấp
 * quyền Calendar) rồi chọn trạng thái hiển thị. Dùng `useViewer()` nên phải nằm trong `<Suspense>`.
 */
export function useTodayCalendar(): TodayCalendarList {
  const { isDemo, calendarConnected } = useViewer();
  const { today } = useUI();
  const options = todayCalendarQueryOptions({ isDemo, calendarConnected, timeZone: deviceTimeZone(), today });
  const result = useQuery(options);
  const events = result.data ?? [];
  const state = todayCalendarViewState({
    isDemo,
    calendarConnected,
    status: result.status,
    error: result.error,
    hasData: result.data !== undefined,
    count: events.length,
  });
  return { state, events, error: result.error, retry: () => void result.refetch(), retrying: result.isFetching };
}
