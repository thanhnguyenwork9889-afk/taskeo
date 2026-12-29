"use client";

import { useQuery } from "@tanstack/react-query";
import { useUI, useViewer } from "@/shared/components/layout/ui-context";
import { deviceTimeZone } from "@/shared/utils/dates/time-zone";
import { SAMPLE_EVENTS } from "@/modules/workspace";
import type { CalendarDayEvent } from "@/shared/types";
import { todayCalendarQueryOptions } from "../services/today-calendar/today-calendar-query";
import { todayCalendarViewState, type TodayCalendarViewState } from "../services/today-calendar/today-calendar-state";

interface TodayCalendarList {
  state: TodayCalendarViewState;
  events: CalendarDayEvent[];
  error: unknown;
  retry: () => void;
  retrying: boolean;
}

/**
 * Sự kiện hôm nay cho thẻ Tổng quan: gọi `GET /api/calendar/today` (chỉ khi configured + đã cấp quyền
 * Calendar) rồi chọn trạng thái hiển thị. Dùng `useViewer()` nên phải nằm trong `<Suspense>`.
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

/** Sự kiện hôm nay đã biết (demo: dữ liệu mẫu); `null` khi đang tải, lỗi hoặc chưa kết nối. */
export function useKnownTodayEvents(): CalendarDayEvent[] | null {
  const { state, events } = useTodayCalendar();
  if (state === "demo") return SAMPLE_EVENTS;
  return state === "list" || state === "empty" ? events : null;
}
