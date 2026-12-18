import type { CalendarDayEvent, ISODate } from "@/shared/types/types";
import { fetchTodayEvents, shouldRetryTodayCalendar } from "./today-calendar-api";

// Tuỳ chọn TanStack Query cho thẻ "Lịch làm việc hôm nay" (T020). Tách khỏi hook để test được
// "demo / chưa kết nối Calendar thì không gọi API" mà không cần React.
// Key nằm ngay đây (không ở `shared/constants/query-keys.ts`) vì chỉ thẻ này dùng:
// không có bên nào ngoài `modules/dashboard` cần invalidate lịch hôm nay.

/** Lịch hôm nay ít đổi trong một lượt xem; 5 phút để không gọi lại mỗi lần đổi trang. */
export const TODAY_CALENDAR_STALE_TIME_MS = 5 * 60_000;

/** Tiền tố key sự kiện hôm nay (`GET /api/calendar/today`). */
export const CALENDAR_TODAY_QUERY_KEY = ["calendar-today"] as const;

/** Key đầy đủ của lịch hôm nay theo múi giờ + ngày (sang ngày mới hoặc đổi múi giờ là key khác). */
export function calendarTodayQueryKey<P>(params: P): readonly [...typeof CALENDAR_TODAY_QUERY_KEY, P] {
  return [...CALENDAR_TODAY_QUERY_KEY, params];
}

export interface TodayCalendarQueryInput {
  isDemo: boolean;
  calendarConnected: boolean;
  /** Tên múi giờ IANA của thiết bị, gửi qua `?tz=`. */
  timeZone: string;
  /** Ngày đang hiển thị: sang ngày mới là key khác nên dữ liệu cũ không bị dùng lại. */
  today: ISODate;
}

/** Chỉ bật (`enabled`) khi configured + đã cấp quyền Calendar; server đã trả lời thì không retry. */
export function todayCalendarQueryOptions({ isDemo, calendarConnected, timeZone, today }: TodayCalendarQueryInput) {
  return {
    queryKey: calendarTodayQueryKey({ tz: timeZone, today }),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<CalendarDayEvent[]> =>
      fetchTodayEvents({ tz: timeZone }, signal),
    retry: shouldRetryTodayCalendar,
    staleTime: TODAY_CALENDAR_STALE_TIME_MS,
    enabled: !isDemo && calendarConnected,
  };
}
