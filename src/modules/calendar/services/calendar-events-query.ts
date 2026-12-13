import type { ISODate } from "@/shared/types/types";
import { fetchCalendarEvents, shouldRetryCalendarEvents, type CalendarEventsPage } from "./calendar-events-api";

// Tuỳ chọn TanStack Query cho lưới trang Lịch (T021). Tách khỏi hook để test được
// "demo / chưa cấp quyền Calendar thì không gọi API" mà không cần React.
// Key nằm ngay đây (không ở `shared/constants/query-keys.ts`) vì chỉ trang Lịch dùng:
// không có bên nào ngoài `features/calendar` cần invalidate cửa sổ lịch.

/** Sự kiện của một cửa sổ ít đổi trong một lượt xem; 5 phút để đổi cửa sổ qua lại không gọi lại API. */
export const CALENDAR_RANGE_STALE_TIME_MS = 5 * 60_000;

/** Tiền tố key sự kiện theo cửa sổ ngày (`GET /api/calendar/events`). */
export const CALENDAR_RANGE_QUERY_KEY = ["calendar-range"] as const;

/** Phần hai của key: đúng ba thứ phân biệt một cửa sổ lịch với cửa sổ khác (quyết định D9). */
export interface CalendarRangeKey {
  /** Tên múi giờ IANA của thiết bị. */
  tz: string;
  /** Ngày đầu cửa sổ (inclusive). */
  from: ISODate;
  /** Ngày cuối cửa sổ (inclusive). */
  to: ISODate;
}

/**
 * Key đầy đủ của một cửa sổ lịch theo múi giờ + hai đầu khoảng.
 *
 * Tham số có kiểu cố định chứ không generic: key là hợp đồng giữa `queryFn` và mọi chỗ
 * invalidate, nên hình dạng của nó phải là một thứ duy nhất đã biết — generic không ràng buộc
 * cho phép đưa bất kỳ thứ gì vào key và hai nơi vẫn "đúng kiểu" mà không bao giờ khớp nhau.
 */
export function calendarRangeQueryKey(
  params: CalendarRangeKey,
): readonly [...typeof CALENDAR_RANGE_QUERY_KEY, CalendarRangeKey] {
  return [...CALENDAR_RANGE_QUERY_KEY, params];
}

export interface CalendarEventsQueryInput {
  isDemo: boolean;
  calendarConnected: boolean;
  /** Tên múi giờ IANA của thiết bị, gửi qua `?tz=`. */
  timeZone: string;
  /** Ngày đầu cửa sổ (inclusive). */
  from: ISODate;
  /** Ngày cuối cửa sổ (inclusive). */
  to: ISODate;
}

/**
 * Chỉ bật (`enabled`) khi configured + đã cấp quyền Calendar; server đã trả lời thì không retry.
 *
 * Key là `["calendar-range", { tz, from, to }]` — **không** mang `view` (quyết định D9): cách xem
 * chỉ đổi cách vẽ, còn cửa sổ đã nằm trong `from` / `to`, nên tuần ⇄ tháng tự là hai key khác và
 * đổi qua lại trong `staleTime` không gọi thêm request.
 */
export function calendarEventsQueryOptions({ isDemo, calendarConnected, timeZone, from, to }: CalendarEventsQueryInput) {
  return {
    queryKey: calendarRangeQueryKey({ tz: timeZone, from, to }),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<CalendarEventsPage> =>
      fetchCalendarEvents({ from, to, tz: timeZone }, signal),
    retry: shouldRetryCalendarEvents,
    staleTime: CALENDAR_RANGE_STALE_TIME_MS,
    enabled: !isDemo && calendarConnected,
  };
}
