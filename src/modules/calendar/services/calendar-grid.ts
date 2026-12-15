// Hàm thuần cho lưới ô ngày của trang Lịch (T021): biến một cửa sổ ngày (`calendar-window.ts`)
// thành dãy ô để vẽ, và rải sự kiện có khoảng ngày (`CalendarRangeEvent`) vào từng ô nó phủ.
// Không I/O, không đọc đồng hồ (`today` là tham số), không bao giờ ném.
//
// Mọi phép tính ngày đi qua `addIsoDays` / `isoDaysBetween` của `calendar-window.ts` (nền
// `Date.UTC`), nên kết quả không phụ thuộc `TZ` của máy chạy. Ở đây không có số học ngày riêng.

import { addIsoDays, isoDaysBetween, type CalendarWindowRange } from "@/shared/utils/calendar-window";
import type { CalendarRangeEvent, ISODate } from "@/shared/types/types";

/** Số sự kiện tối đa một ô hiển thị; phần còn lại chỉ đếm vào `hiddenCount` (`+N`). */
export const CELL_EVENT_LIMIT = 3;

/** Một ô ngày của lưới tuần (7 ô) hoặc lưới tháng (42 ô). */
export interface CalendarCell {
  date: ISODate;
  /** Ngày này cùng tháng với `window.anchor` — ô không thuộc tháng đang xem thì vẽ mờ. */
  inCurrentMonth: boolean;
  isToday: boolean;
}

/** Sự kiện của một ô sau khi cắt theo hạn hiển thị. */
export interface CalendarDayEvents {
  events: CalendarRangeEvent[];
  hiddenCount: number;
}

const NO_EVENTS: CalendarRangeEvent[] = [];
Object.freeze(NO_EVENTS);

/**
 * Giá trị dùng chung cho ô không có sự kiện: `eventsByDay` **không** tạo key cho những ngày
 * này, nên nơi vẽ viết `byDay.get(cell.date) ?? EMPTY_DAY_EVENTS`. Đã đóng băng (cả object lẫn
 * mảng rỗng) để mỗi lần render không sinh object mới và không ai sửa được nó.
 */
export const EMPTY_DAY_EVENTS: CalendarDayEvents = Object.freeze({ events: NO_EVENTS, hiddenCount: 0 });

/** "YYYY-MM" của một ngày ISO: so tháng bằng chuỗi, không phải dựng `Date`. */
function monthKey(date: ISODate): string {
  return date.slice(0, 7);
}

/**
 * Dãy ngày của cửa sổ, `from` → `to` inclusive (tuần 7, tháng 42).
 * Cửa sổ suy biến hoặc ngược (`to` trước `from`, mốc không đọc được) → một ngày `from`.
 */
function windowDates(window: CalendarWindowRange): ISODate[] {
  const span = isoDaysBetween(window.from, window.to);
  const count = span > 0 ? span + 1 : 1;
  const dates: ISODate[] = [];
  for (let offset = 0; offset < count; offset += 1) dates.push(addIsoDays(window.from, offset));
  return dates;
}

/**
 * Các ô ngày của cửa sổ: một ô cho mỗi ngày từ `window.from` tới `window.to` inclusive.
 *
 * `inCurrentMonth` so với tháng của `window.anchor` — **kể cả ở chế độ tuần**, nên tuần vắt qua
 * hai tháng sẽ có ô mờ (chủ ý: ô mờ cho biết ngày đó thuộc tháng khác tháng đang neo).
 * `isToday` là ngày bằng `today`; `today` ngoài cửa sổ hoặc không đọc được → không ô nào.
 */
export function calendarCells(window: CalendarWindowRange, today: ISODate): CalendarCell[] {
  const anchorMonth = monthKey(window.anchor);
  const normalizedToday = addIsoDays(today, 0);
  return windowDates(window).map((date) => ({
    date,
    inCurrentMonth: monthKey(date) === anchorMonth,
    isToday: date === normalizedToday,
  }));
}

/** So hai chuỗi theo code point: tất định ở mọi máy, khác `localeCompare` (phụ thuộc ICU). */
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Thứ tự hiển thị trong một ô: sự kiện cả ngày lên trước, rồi `start` tăng dần, rồi `title`,
 * rồi `id`. Bốn khoá nên là **thứ tự toàn phần**: cùng tập sự kiện luôn ra cùng dãy, kể cả khi
 * đầu vào đảo thứ tự.
 */
function compareCellEvents(a: CalendarRangeEvent, b: CalendarRangeEvent): number {
  const allDayFirst = Number(b.allDay === true) - Number(a.allDay === true);
  return allDayFirst || compareText(a.start, b.start) || compareText(a.title, b.title) || compareText(a.id, b.id);
}

/**
 * Khoảng offset (tính từ `windowFrom`) mà sự kiện phủ, đã cắt vào cửa sổ `days` ngày; `null`
 * khi sự kiện nằm hoàn toàn ngoài cửa sổ. Cắt trước khi lặp nên chi phí theo số ngày **giao
 * nhau**, không phải cả cửa sổ cho mỗi sự kiện.
 * `endDate` trước `date` hoặc không đọc được → coi như sự kiện một ngày.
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
): Map<ISODate, CalendarRangeEvent[]> {
  const buckets = new Map<ISODate, CalendarRangeEvent[]>();
  for (const event of events) {
    const span = spanInWindow(event, windowFrom, dates.length);
    if (span === null) continue;
    for (let offset = span.from; offset <= span.to; offset += 1) {
      const date = dates[offset] ?? windowFrom;
      const bucket = buckets.get(date);
      if (bucket === undefined) buckets.set(date, [event]);
      else bucket.push(event);
    }
  }
  return buckets;
}

/**
 * Sự kiện của từng ngày trong cửa sổ, đã xếp theo `compareCellEvents` và cắt còn
 * `limit ?? CELL_EVENT_LIMIT` sự kiện (`limit` không phải số nguyên → `CELL_EVENT_LIMIT`;
 * `limit` ≤ 0 → mọi ô rỗng và `hiddenCount` là tổng sự kiện của ô).
 *
 * Một sự kiện xuất hiện ở **mọi** ngày từ `event.date` tới `event.endDate` còn nằm trong
 * `[window.from, window.to]`, nên sự kiện cả ngày nhiều ngày có mặt ở nhiều ô (nơi vẽ phải ghép
 * `cell.date` với `event.id` làm key React). Sự kiện ngoài hẳn cửa sổ không vào ô nào.
 *
 * Map **chỉ có key cho ngày có sự kiện**: ngày trống không có key, nơi vẽ dùng
 * `?? EMPTY_DAY_EVENTS`. Không sửa `events` và không sửa phần tử nào của nó.
 *
 * **Hạn chế đã biết (để sau, ngoài phạm vi T021):** mọi ô nhận đúng cùng một object sự kiện,
 * nên ô không biết mình là ngày đầu / ngày giữa / ngày cuối của sự kiện. Với sự kiện **có giờ**
 * kéo dài nhiều ngày, ô giữa và ô cuối vẫn mang `start` là giờ bắt đầu của **ngày đầu** (một
 * sự kiện 22:00 → hết tuần hiện "22:00" ở mọi ô) và `compareCellEvents` cũng xếp theo chuỗi đó,
 * nên nó rơi xuống dưới các sự kiện buổi sáng của những ngày sau. Sửa đúng cần một kiểu riêng
 * cho "sự kiện trong một ô" (vị trí trong khoảng + nhãn theo vị trí), kéo theo `event-chip.tsx`
 * và thứ tự trong ô — chưa làm ở nhiệm vụ này.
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
    bucket.sort(compareCellEvents);
    const shown = bucket.slice(0, max);
    byDay.set(date, { events: shown, hiddenCount: bucket.length - shown.length });
  }
  return byDay;
}
