// Hàm thuần cho cửa sổ ngày của trang Lịch (T021): tuần 7 ngày bắt đầu thứ Hai, tháng là
// lưới 6×7 = 42 ngày cố định. Chỉ làm số học trên chuỗi YYYY-MM-DD, không I/O, không đọc
// đồng hồ.
//
// Vì sao tự tính bằng `Date.UTC` thay vì dùng `addDays` / `parseISODate` của `shared/utils/dates.ts`:
// hai hàm đó đi qua `new Date(year, month, day)` tức giờ **địa phương**, nên kết quả gắn với
// `TZ` của máy chạy (máy dev, CI, server) và với các mốc chuyển DST của múi giờ đó. Cửa sổ lịch
// phải là cùng một dãy ngày ở mọi máy, nên ở đây mọi phép tính đi qua `Date.UTC` và các getter
// `getUTC*` — không có chỗ nào đọc múi giờ địa phương. `shared/utils/time-zone.ts` mới là nơi lo
// chuyện đổi cửa sổ ngày này thành mốc thật theo múi giờ thiết bị.
//
// Hợp đồng đầu vào: các hàm nhận `ISODate` đã validate ở biên (`listCalendarEventsQuerySchema`
// cho route, `parseCalendarDateParam` cho URL). Không hàm nào ném:
// - chuỗi khớp `YYYY-MM-DD` nhưng tràn (`2026-02-30`, `2026-13-01`) → **chuẩn hoá** theo lệ
//   `Date.UTC` (`2026-03-02`, `2027-01-01`);
// - chuỗi không khớp khuôn (`""`, `"hôm nay"`, `"2026-1-1"`, có cả giờ) → hàm trả giá trị
//   trung tính đã ghi ở JSDoc từng hàm (nguyên chuỗi đầu vào, `0`, hoặc cửa sổ một ngày).

import type { ISODate } from "@/shared/types/types";

/** Thứ bắt đầu tuần: 1 = thứ Hai (quyết định D7). Mọi nơi khác phải đi qua `startOfWeek`. */
export const WEEK_START_DAY = 1;

/** Số ngày một tuần. */
const DAYS_PER_WEEK = 7;

/** Lưới tháng cố định 6 hàng để chiều cao trang không nhảy khi đổi tháng (quyết định D4). */
const MONTH_GRID_ROWS = 6;

/** Số ngày một cửa sổ tháng: đúng 42 ô của lưới 6×7. */
const MONTH_WINDOW_DAYS = MONTH_GRID_ROWS * DAYS_PER_WEEK;

/**
 * Trần số ngày của một cửa sổ, dùng chung với `GET /api/calendar/events` (quyết định D2):
 * đúng bằng cửa sổ tháng, rộng hơn là 400.
 */
export const CALENDAR_RANGE_MAX_DAYS = MONTH_WINDOW_DAYS;

/** Cách xem lịch: theo ngày, tuần hoặc tháng. */
export type CalendarView = "day" | "week" | "month";

/** Khoảng ngày đang xem; `from` và `to` **inclusive cả hai đầu**. */
export interface CalendarWindowRange {
  view: CalendarView;
  /** Ngày neo (đã chuẩn hoá): quyết định tuần / tháng nào đang xem. */
  anchor: ISODate;
  from: ISODate;
  to: ISODate;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const DAY_MS = 86_400_000;

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

/**
 * Mốc UTC 00:00 từ các phần ngày (`monthIndex` 0-based như `Date.UTC`).
 * `Date.UTC` dịch năm 0–99 sang 1900–1999, nên năm hai chữ số được đặt lại cho đúng.
 */
function utcTimeFromParts(year: number, monthIndex: number, day: number): number {
  const time = Date.UTC(year, monthIndex, day);
  if (year >= 100 || Number.isNaN(time)) return time;
  const fixed = new Date(time);
  fixed.setUTCFullYear(year);
  return fixed.getTime();
}

/** Mốc UTC 00:00 của một ngày ISO, hoặc `NaN` khi chuỗi không khớp `YYYY-MM-DD`. */
function utcTime(date: ISODate): number {
  const match = ISO_DATE.exec(date);
  if (match === null) return Number.NaN;
  return utcTimeFromParts(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Mốc UTC → YYYY-MM-DD, chỉ qua getter UTC nên không phụ thuộc múi giờ máy chạy. */
function isoFromUtcTime(time: number): ISODate {
  const date = new Date(time);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/**
 * Ngày ISO cách `date` đúng `days` ngày (âm là lùi), tính bằng `Date.UTC` nên 1 ngày luôn là
 * 24 h và không chạm giờ địa phương.
 * `date` không đọc được, hoặc `days` không hữu hạn / ra ngoài tầm `Date` → trả nguyên `date`.
 */
export function addIsoDays(date: ISODate, days: number): ISODate {
  const time = utcTime(date);
  if (Number.isNaN(time) || !Number.isFinite(days)) return date;
  const shifted = time + Math.trunc(days) * DAY_MS;
  if (!Number.isFinite(shifted) || Number.isNaN(new Date(shifted).getUTCDate())) return date;
  return isoFromUtcTime(shifted);
}

/**
 * Thứ của một ngày theo lệ ISO-8601: 1 = thứ Hai … 7 = Chủ nhật.
 * `date` không đọc được → `0` (không phải thứ nào).
 */
export function isoWeekday(date: ISODate): number {
  const time = utcTime(date);
  if (Number.isNaN(time)) return 0;
  // `getUTCDay()` đánh 0 = Chủ nhật, dịch về 1 = thứ Hai … 7 = Chủ nhật.
  return ((new Date(time).getUTCDay() + 6) % DAYS_PER_WEEK) + 1;
}

/**
 * Thứ Hai của tuần chứa `date` (`WEEK_START_DAY`). Chủ nhật **lùi 6 ngày** chứ không tiến 1.
 * `date` không đọc được → trả nguyên `date`.
 */
export function startOfWeek(date: ISODate): ISODate {
  const weekday = isoWeekday(date);
  if (weekday === 0) return date;
  return addIsoDays(date, WEEK_START_DAY - weekday);
}

/** Ngày 1 của tháng chứa `date`; `date` không đọc được → trả nguyên `date`. */
function startOfMonth(date: ISODate): ISODate {
  const time = utcTime(date);
  if (Number.isNaN(time)) return date;
  const value = new Date(time);
  return isoFromUtcTime(utcTimeFromParts(value.getUTCFullYear(), value.getUTCMonth(), 1));
}

/**
 * Cửa sổ ngày để vẽ lịch quanh ngày neo `anchor`:
 * - `day`: đúng một ngày (`from === to === anchor`; T087);
 * - `week`: 7 ngày, `from` là thứ Hai của tuần chứa `anchor`;
 * - `month`: **đúng 42 ngày** (6 hàng cố định), `from` là thứ Hai của tuần chứa ngày 1 của
 *   tháng chứa `anchor` — nên cửa sổ luôn phủ cả tháng và còn ngày tràn hai đầu.
 *
 * `anchor` trong kết quả là chuỗi đã chuẩn hoá. `anchor` không đọc được → cửa sổ một ngày
 * (`from === to === anchor`) thay vì ném: biên đã lọc trước, và cửa sổ suy biến vẫn vẽ / gọi
 * API được mà không vượt `CALENDAR_RANGE_MAX_DAYS`.
 */
export function calendarWindow(view: CalendarView, anchor: ISODate): CalendarWindowRange {
  const normalized = addIsoDays(anchor, 0);
  if (isoWeekday(normalized) === 0) return { view, anchor: normalized, from: normalized, to: normalized };
  if (view === "day") return { view, anchor: normalized, from: normalized, to: normalized };
  const days = view === "month" ? MONTH_WINDOW_DAYS : DAYS_PER_WEEK;
  const from = startOfWeek(view === "month" ? startOfMonth(normalized) : normalized);
  return { view, anchor: normalized, from, to: addIsoDays(from, days - 1) };
}

/**
 * Ngày cách `date` đúng `months` tháng, **kẹp về ngày cuối tháng đích**: 31/01 + 1 tháng →
 * 28/02 (29/02 năm nhuận), 31/03 + 1 tháng → 30/04. `date` không đọc được → trả nguyên `date`.
 */
function addIsoMonths(date: ISODate, months: number): ISODate {
  const time = utcTime(date);
  if (Number.isNaN(time)) return date;
  const value = new Date(time);
  const year = value.getUTCFullYear();
  const monthIndex = value.getUTCMonth() + months;
  // Ngày 0 của tháng sau = ngày cuối của tháng đích (`Date.UTC` tự cuốn tháng tràn qua năm).
  const lastDay = new Date(utcTimeFromParts(year, monthIndex + 1, 0)).getUTCDate();
  return isoFromUtcTime(utcTimeFromParts(year, monthIndex, Math.min(value.getUTCDate(), lastDay)));
}

/**
 * Cửa sổ liền trước (`-1`) hoặc liền sau (`1`): `day` dịch neo 1 ngày, `week` dịch neo 7 ngày, `month` dịch neo một
 * tháng có kẹp ngày cuối tháng. Luôn trả cửa sổ tính lại qua `calendarWindow`, không sửa
 * `window` đưa vào.
 */
export function shiftCalendarWindow(window: CalendarWindowRange, direction: 1 | -1): CalendarWindowRange {
  const anchor =
    window.view === "month"
      ? addIsoMonths(window.anchor, direction)
      : addIsoDays(window.anchor, direction * (window.view === "day" ? 1 : DAYS_PER_WEEK));
  return calendarWindow(window.view, anchor);
}

/**
 * Số ngày giữa hai mốc: `from === to` → `0`, một tuần inclusive → `6`, cửa sổ tháng → `41`.
 * Âm khi `to` trước `from`. Một trong hai mốc không đọc được → `0`.
 */
export function isoDaysBetween(from: ISODate, to: ISODate): number {
  const start = utcTime(from);
  const end = utcTime(to);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / DAY_MS);
}
