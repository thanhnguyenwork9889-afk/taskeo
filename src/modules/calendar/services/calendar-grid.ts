// Hàm thuần cho lưới ô ngày của trang Lịch: biến một cửa sổ ngày (`calendar-window.ts`) thành dãy ô để vẽ, và
// rải sự kiện có khoảng ngày (`CalendarRangeEvent`) vào từng ô nó phủ.

import { compareDayEvents, eventOnDay } from "@/shared/utils/dates/calendar-events";
import { addIsoDays, isoDaysBetween, type CalendarWindowRange } from "@/shared/utils/dates/calendar-window";
import type { CalendarDayEvent, CalendarRangeEvent, ISODate } from "@/shared/types";

/** Số sự kiện tối đa một ô hiển thị; phần còn lại chỉ đếm vào `hiddenCount` (`+N`). */
export const CELL_EVENT_LIMIT = 3;

/** Hạn hiển thị của cách xem theo ngày: đủ lớn để không bao giờ cắt (trần server là 250 sự kiện). */
export const DAY_VIEW_EVENT_LIMIT = Number.MAX_SAFE_INTEGER;

/** Một ô ngày của lưới tuần (7 ô) hoặc lưới tháng (42 ô). */
export interface CalendarCell {
  date: ISODate;
  /** Ngày này cùng tháng với `window.anchor` — ô không thuộc tháng đang xem thì vẽ mờ. */
  inCurrentMonth: boolean;
  isToday: boolean;
}

/** Bản sao của sự kiện nhìn từ ngày của ô (`eventOnDay`). */
export type CalendarCellEvent = CalendarRangeEvent & CalendarDayEvent;

/** Sự kiện của một ô sau khi cắt theo hạn hiển thị. */
export interface CalendarDayEvents {
  events: CalendarCellEvent[];
  hiddenCount: number;
}

const NO_EVENTS: CalendarCellEvent[] = [];
Object.freeze(NO_EVENTS);

/**
 * Giá trị dùng chung cho ô không có sự kiện: `eventsByDay` không tạo key cho những ngày này, nên nơi vẽ viết
 * `byDay.get(cell.date) ?? EMPTY_DAY_EVENTS`.
 */
export const EMPTY_DAY_EVENTS: CalendarDayEvents = Object.freeze({ events: NO_EVENTS, hiddenCount: 0 });

/** "YYYY-MM" của một ngày ISO: so tháng bằng chuỗi, không phải dựng `Date`. */
function monthKey(date: ISODate): string {
  return date.slice(0, 7);
}

/** Dãy ngày của cửa sổ, `from` → `to` inclusive (tuần 7, tháng 42). */
function windowDates(window: CalendarWindowRange): ISODate[] {
  const span = isoDaysBetween(window.from, window.to);
  const count = span > 0 ? span + 1 : 1;
  const dates: ISODate[] = [];
  for (let offset = 0; offset < count; offset += 1) dates.push(addIsoDays(window.from, offset));
  return dates;
}

/** Các ô ngày của cửa sổ: một ô cho mỗi ngày từ `window.from` tới `window.to` inclusive. */
export function calendarCells(window: CalendarWindowRange, today: ISODate): CalendarCell[] {
  const anchorMonth = monthKey(window.anchor);
  const normalizedToday = addIsoDays(today, 0);
  return windowDates(window).map((date) => ({
    date,
    inCurrentMonth: monthKey(date) === anchorMonth,
    isToday: date === normalizedToday,
  }));
}

/**
 * Khoảng offset (tính từ `windowFrom`) mà sự kiện phủ, đã cắt vào cửa sổ `days` ngày; `null` khi sự kiện nằm
 * hoàn toàn ngoài cửa sổ.
 */
function spanInWindow(
  event: CalendarRangeEvent,
  windowFrom: ISODate,
  days: number,
): { from: number; to: number } | null {
  const start = isoDaysBetween(windowFrom, event.date);
  const length = isoDaysBetween(event.date, event.endDate);
  const end = start + Math.max(0, length);
  if (end < 0 || start > days - 1) return null;
  return { from: Math.max(0, start), to: Math.min(days - 1, end) };
}

/** Hạn hiển thị thực tế: `limit` phải là số nguyên, ngược lại dùng `CELL_EVENT_LIMIT`. */
function cellLimit(limit: number | undefined): number {
  return limit !== undefined && Number.isInteger(limit) ? Math.max(0, limit) : CELL_EVENT_LIMIT;
}

/** Gom sự kiện theo ngày trong cửa sổ, chưa xếp thứ tự và chưa cắt. */
function collectByDay(
  events: readonly CalendarRangeEvent[],
  dates: readonly ISODate[],
  windowFrom: ISODate,
): Map<ISODate, CalendarCellEvent[]> {
  const buckets = new Map<ISODate, CalendarCellEvent[]>();
  for (const event of events) {
    const span = spanInWindow(event, windowFrom, dates.length);
    if (span === null) continue;
    for (let offset = span.from; offset <= span.to; offset += 1) {
      const date = dates[offset] ?? windowFrom;
      const onDay = eventOnDay(event, date);
      const bucket = buckets.get(date);
      if (bucket === undefined) buckets.set(date, [onDay]);
      else bucket.push(onDay);
    }
  }
  return buckets;
}

/**
 * Sự kiện của từng ngày trong cửa sổ, đã xếp theo `compareDayEvents` và cắt còn `limit ?? CELL_EVENT_LIMIT`
 * sự kiện (`limit` không phải số nguyên → `CELL_EVENT_LIMIT`; `limit` ≤ 0 → mọi ô rỗng và `hiddenCount` là
 * tổng sự kiện của ô).
 */
export function eventsByDay(
  events: readonly CalendarRangeEvent[],
  window: CalendarWindowRange,
  limit?: number,
): Map<ISODate, CalendarDayEvents> {
  const dates = windowDates(window);
  const max = cellLimit(limit);
  const byDay = new Map<ISODate, CalendarDayEvents>();
  for (const [date, bucket] of collectByDay(events, dates, window.from)) {
    // `bucket` là mảng của riêng hàm này nên xếp tại chỗ không chạm mảng đầu vào.
    bucket.sort(compareDayEvents);
    const shown = bucket.slice(0, max);
    byDay.set(date, { events: shown, hiddenCount: bucket.length - shown.length });
  }
  return byDay;
}
