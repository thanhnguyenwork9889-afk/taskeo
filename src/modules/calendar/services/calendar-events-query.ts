import { CALENDAR_RANGE_QUERY_KEY } from "@/shared/constants/query-keys";
import type { ISODate } from "@/shared/types";
import { fetchCalendarEvents, shouldRetryCalendarEvents, type CalendarEventsPage } from "./calendar-events-api";

// Tuỳ chọn TanStack Query cho lưới trang Lịch.

/** Sự kiện của một cửa sổ ít đổi trong một lượt xem; 5 phút để đổi cửa sổ qua lại không gọi lại API. */
export const CALENDAR_RANGE_STALE_TIME_MS = 5 * 60_000;

export { CALENDAR_RANGE_QUERY_KEY };

/** Phần hai của key: đúng ba thứ phân biệt một cửa sổ lịch với cửa sổ khác (quyết định D9). */
interface CalendarRangeKey {
  /** Tên múi giờ IANA của thiết bị. */
  tz: string;
  /** Ngày đầu cửa sổ (inclusive). */
  from: ISODate;
  /** Ngày cuối cửa sổ (inclusive). */
  to: ISODate;
}

/** Key đầy đủ của một cửa sổ lịch theo múi giờ + hai đầu khoảng. */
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

/** Chỉ bật (`enabled`) khi configured + đã cấp quyền Calendar; server đã trả lời thì không retry. */
export function calendarEventsQueryOptions({ isDemo, calendarConnected, timeZone, from, to }: CalendarEventsQueryInput) {
  return {
    queryKey: calendarRangeQueryKey({ tz: timeZone, from, to }),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<CalendarEventsPage> =>
      fetchCalendarEvents({ from, to, tz: timeZone }, signal),
    retry: shouldRetryCalendarEvents,
    staleTime: CALENDAR_RANGE_STALE_TIME_MS,
    refetchOnWindowFocus: true,
    enabled: !isDemo && calendarConnected,
  };
}
