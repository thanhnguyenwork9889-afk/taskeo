import type { CalendarDayEvent, CalendarEvent, CalendarRangeEvent, ISODate } from "@/shared/types/types";
import { dayInTimeZone, formatTimeInZone, startOfDayInTimeZone } from "@/shared/utils/time-zone";
import { addIsoDays, isoDaysBetween } from "@/shared/utils/calendar-window";

// Hàm thuần cho thẻ "Lịch làm việc hôm nay" (T020): đổi sự kiện thô của Google Calendar
// (`events.list` lịch `primary`) thành `CalendarEvent` mà giao diện đang vẽ. Dùng chung cho
// server (route API) và client (guard hình dạng, nhãn). Không I/O, không bao giờ ném.
//
// T021 thêm `toRangeCalendarEvents` cho lưới tuần / tháng: cùng một `CalendarEvent` nhưng kèm
// khoảng ngày `date` → `endDate` (**inclusive hai đầu**) để `modules/calendar/services/calendar-grid.ts` rải sự
// kiện vào từng ô ngày. Hai hàm xuất dùng chung guard, bảng màu và cơ chế xếp thứ tự dưới đây.

/** `error.code` của API khi user chưa cấp scope `calendar.readonly`. */
export const CALENDAR_NOT_CONNECTED_CODE = "calendar_not_connected";

/** Số sự kiện tối đa thẻ hiển thị trong một ngày. */
export const TODAY_EVENTS_LIMIT = 20;

/** Cỡ trang (`maxResults`) của mỗi lần gọi `events.list` cho cửa sổ tuần / tháng. */
export const RANGE_EVENTS_PAGE_SIZE = 250;

/**
 * Số trang tối đa đọc theo `nextPageToken` cho một cửa sổ tuần / tháng: chặn vòng lặp vô hạn
 * (Google trả token mãi) và giữ mọi trang trong hạn tổng 10 s của một lần đọc.
 */
export const RANGE_EVENTS_MAX_PAGES = 8;

/**
 * Trần tổng số sự kiện của một cửa sổ tuần / tháng (= cỡ trang × số trang tối đa = 2000), dùng
 * làm lát cắt mặc định của `toRangeCalendarEvents`. Server không bao giờ đọc quá
 * `RANGE_EVENTS_MAX_PAGES` trang `RANGE_EVENTS_PAGE_SIZE` sự kiện, nên số sự kiện thô không vượt
 * trần này và lát cắt không bỏ gì. Không phải `maxResults` (đó là `RANGE_EVENTS_PAGE_SIZE`).
 */
export const RANGE_EVENTS_LIMIT = RANGE_EVENTS_PAGE_SIZE * RANGE_EVENTS_MAX_PAGES;

/**
 * Mặt nạ `fields` cho `events.list`: chỉ xin đúng những gì thẻ dùng.
 * `nextPageToken` và `timeZone` (múi giờ của lịch) ở cấp ngoài phản hồi, phần còn lại nằm trong
 * `items`. Thiếu `nextPageToken` trong mặt nạ thì Google không trả token, và phân trang của cửa
 * sổ tuần / tháng im lặng dừng ở trang đầu.
 * Tên trường khớp `Schema$Events` / `Schema$Event` / `Schema$EventDateTime` (calendar v3).
 */
export const CALENDAR_EVENT_FIELDS =
  "nextPageToken,timeZone,items(id,summary,location,status,colorId,htmlLink,start(dateTime,date),end(dateTime,date))";

/** Nhãn cột giờ của sự kiện cả ngày. */
export const ALL_DAY_LABEL = "Cả ngày";

/** Chữ đứng trước giờ kết thúc ở ngày cuối của sự kiện có giờ kéo nhiều ngày. */
const ENDS_AT_PREFIX = "đến";

/** Nhãn giờ của một sự kiện trong một ngày (dùng cho chip của lưới Lịch và thẻ Tổng quan). */
export function eventTimeLabel(event: CalendarDayEvent): string {
  if (event.allDay === true) return event.start || ALL_DAY_LABEL;
  return event.endsToday === true ? `${ENDS_AT_PREFIX} ${event.end}` : event.start;
}

/** Nhóm thứ tự trong một ngày: cả ngày, rồi sự kiện kết thúc trong ngày, rồi sự kiện có giờ. */
export function dayEventRank(event: CalendarDayEvent): number {
  if (event.allDay === true) return 0;
  return event.endsToday === true ? 1 : 2;
}

/** So hai chuỗi theo code point: tất định ở mọi máy, khác `localeCompare` (phụ thuộc ICU). */
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Khoá giờ trong nhóm: cả ngày không xét giờ, "đến HH:mm" xét giờ kết thúc, còn lại giờ bắt đầu. */
function dayEventTime(event: CalendarDayEvent): string {
  if (event.allDay === true) return "";
  return event.endsToday === true ? event.end : event.start;
}

/** Thứ tự trong một ngày, dùng chung cho lưới Lịch và thẻ Tổng quan: nhóm, giờ, tiêu đề, id. */
export function compareDayEvents(a: CalendarDayEvent, b: CalendarDayEvent): number {
  return (
    dayEventRank(a) - dayEventRank(b) ||
    compareText(dayEventTime(a), dayEventTime(b)) ||
    compareText(a.title, b.title) ||
    compareText(a.id, b.id)
  );
}

/**
 * Sự kiện nhìn từ ngày `day`. Chỉ sự kiện **có giờ kéo nhiều ngày** bị đổi (bản sao mới): ngày
 * đầu chỉ còn giờ bắt đầu (`end` rỗng), ngày giữa thành "Cả ngày", ngày cuối mang `endsToday` (hoặc "Cả ngày" nếu
 * sự kiện kết thúc đúng nửa đêm cuối ngày đó). Mọi trường hợp khác trả lại chính `event`.
 */
export function eventOnDay<T extends CalendarRangeEvent>(event: T, day: ISODate): T & CalendarDayEvent {
  const offset = isoDaysBetween(event.date, day);
  const length = isoDaysBetween(event.date, event.endDate);
  if (event.allDay === true || length <= 0 || offset < 0) return event;
  if (offset === 0) return { ...event, end: "" };
  if (offset >= length && event.endsAtMidnight !== true) return { ...event, endsToday: true };
  return { ...event, start: ALL_DAY_LABEL, end: "", allDay: true };
}

/** Tiêu đề hiển thị khi sự kiện không có `summary`. */
export const UNTITLED_EVENT_TITLE = "Sự kiện không có tiêu đề";

/** Màu viền mặc định (màu brand, cũng là màu của `SAMPLE_EVENTS`). */
export const DEFAULT_EVENT_COLOR = "#7960CE";

/**
 * 11 `colorId` sự kiện chuẩn của Google → hex. Màu là **xấp xỉ** bảng chuẩn: khớp tuyệt đối
 * thì phải gọi `colors.get` (thêm một request Google mỗi lần tải thẻ, thêm một điểm lỗi),
 * trong khi màu chỉ dùng làm viền trái — quyết định không làm (2026-12-17).
 */
export const EVENT_COLOR_BY_ID: Record<string, string> = {
  "1": "#7986CB", // Lavender
  "2": "#33B679", // Sage
  "3": "#8E24AA", // Grape
  "4": "#E67C73", // Flamingo
  "5": "#F6BF26", // Banana
  "6": "#F4511E", // Tangerine
  "7": "#039BE5", // Peacock
  "8": "#616161", // Graphite
  "9": "#3F51B5", // Blueberry
  "10": "#0B8043", // Basil
  "11": "#D50000", // Tomato
};

/** Mọi màu viền hợp lệ: 11 màu Google cộng màu mặc định. */
const EVENT_COLORS: ReadonlySet<string> = new Set([DEFAULT_EVENT_COLOR, ...Object.values(EVENT_COLOR_BY_ID)]);

/**
 * `value` có đúng là một màu trong bảng trên không. Client dùng để kiểm phản hồi
 * `/api/calendar/today`: `color` chảy vào `style` nên không nhận chuỗi lạ, kể cả từ Google.
 */
export function isEventColor(value: unknown): value is string {
  return typeof value === "string" && EVENT_COLORS.has(value);
}

/** `colorId` của Google → hex trong bảng; không có trong bảng (kể cả tên của `Object.prototype`) → màu mặc định. */
function eventColor(colorId: string): string {
  return Object.hasOwn(EVENT_COLOR_BY_ID, colorId) ? EVENT_COLOR_BY_ID[colorId] : DEFAULT_EVENT_COLOR;
}

/** Mốc bắt đầu / kết thúc như Google trả (`Schema$EventDateTime`). */
interface RawEventDateTime {
  /** RFC3339 khi sự kiện có giờ. */
  dateTime?: string | null;
  /** YYYY-MM-DD khi sự kiện cả ngày. */
  date?: string | null;
}

/**
 * Hình dạng tối thiểu của một sự kiện Google mà `toTodayCalendarEvents` cần. Không có `status`:
 * `toRawCalendarEvent` dùng `status` để loại sự kiện đã huỷ rồi bỏ luôn, không mang theo.
 */
interface RawCalendarEvent {
  id?: string | null;
  summary?: string | null;
  location?: string | null;
  colorId?: string | null;
  htmlLink?: string | null;
  start?: RawEventDateTime | null;
  end?: RawEventDateTime | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Chỉ nhận chuỗi; kiểu khác (số, object…) coi như vắng. */
function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toRawDateTime(value: unknown): RawEventDateTime | null {
  if (!isRecord(value)) return null;
  return { dateTime: text(value.dateTime) || null, date: text(value.date) || null };
}

/**
 * Dữ liệu từ mạng → `RawCalendarEvent`. `null` khi: không phải object, đã huỷ,
 * thiếu `id`, hoặc mốc bắt đầu thiếu cả `dateTime` và `date`.
 */
function toRawCalendarEvent(value: unknown): RawCalendarEvent | null {
  if (!isRecord(value)) return null;
  if (text(value.status) === "cancelled") return null;
  const id = text(value.id).trim();
  const start = toRawDateTime(value.start);
  if (!id || !start || (!start.dateTime && !start.date)) return null;
  return {
    id,
    summary: text(value.summary),
    location: text(value.location),
    colorId: text(value.colorId),
    htmlLink: text(value.htmlLink),
    start,
    end: toRawDateTime(value.end),
  };
}

/** Mốc để xếp thứ tự; ISO không đọc được → xếp cuối. */
function startValue(iso: string): number {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? Number.MAX_SAFE_INTEGER : time;
}

interface SortableEvent<T extends CalendarEvent = CalendarEvent> {
  event: T;
  /** Nhóm thứ tự (`dayEventRank`): sự kiện cả ngày lên trước. */
  group: number;
  value: number;
}

/** Máy chủ Google Calendar mà `htmlLink` được phép trỏ tới: `www.google.com/calendar/…` hoặc `calendar.google.com`. */
const CALENDAR_LINK_HOSTS = ["www.google.com", "calendar.google.com"] as const;

/**
 * `htmlLink` của Google → URL an toàn để đặt vào `href` (T087): chỉ `https:`, đúng máy chủ Google Calendar, không
 * có thông tin đăng nhập trong URL; `www.google.com` còn phải ở dưới `/calendar`. Không hợp lệ → `null`.
 * Trả về `href` đã chuẩn hoá (`URL.href`), không trả lại chuỗi thô.
 */
export function safeCalendarLink(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.port !== "") return null;
  if (!(CALENDAR_LINK_HOSTS as readonly string[]).includes(url.hostname)) return null;
  if (url.hostname === "www.google.com" && url.pathname !== "/calendar" && !url.pathname.startsWith("/calendar/")) return null;
  return url.href;
}

/** `null` khi sự kiện có giờ mà không ra được giờ nào: thẻ không vẽ nổi một dòng giờ rỗng. */
function toSortable(raw: RawCalendarEvent, timeZone: string): SortableEvent | null {
  const base = {
    id: raw.id ?? "",
    title: (raw.summary ?? "").trim() || UNTITLED_EVENT_TITLE,
    subtitle: (raw.location ?? "").trim(),
    color: eventColor(raw.colorId ?? ""),
    ...(safeCalendarLink(raw.htmlLink) !== null && { htmlLink: safeCalendarLink(raw.htmlLink) as string }),
  };
  const startAt = raw.start?.dateTime;
  if (!startAt) {
    const date = raw.start?.date ?? "";
    return { event: { ...base, start: ALL_DAY_LABEL, end: "", allDay: true }, group: 0, value: startValue(date) };
  }
  const start = formatTimeInZone(startAt, timeZone);
  if (!start) return null;
  const endAt = raw.end?.dateTime;
  const end = endAt ? formatTimeInZone(endAt, timeZone) : "";
  return { event: { ...base, start, end }, group: 2, value: startValue(startAt) };
}

/** `limit` vắng hoặc không phải số nguyên (NaN, ∞, 2.5) → `fallback`. */
function resolveLimit(requested: number | undefined, fallback: number): number {
  return requested !== undefined && Number.isInteger(requested) ? requested : fallback;
}

/** Thứ tự mặc định: nhóm, rồi mốc bắt đầu thật. */
function compareSortable(a: SortableEvent, b: SortableEvent): number {
  return a.group - b.group || a.value - b.value;
}

/** Thứ tự của thẻ theo ngày: nhóm "Cả ngày" / "đến HH:mm" xếp như lưới, sự kiện có giờ theo mốc thật. */
function compareDaySortable(a: SortableEvent, b: SortableEvent): number {
  if (a.group !== b.group || a.group === 2) return compareSortable(a, b);
  return compareDayEvents(a.event, b.event);
}

/**
 * Khung dùng chung của hai hàm xuất: guard từng phần tử → `toEvent` → xếp theo nhóm rồi theo
 * mốc bắt đầu thật → cắt còn `limit`. `limit` 0 hoặc âm → mảng rỗng. `raw` là dữ liệu từ mạng
 * nên phần tử lạ chỉ bị bỏ, không ném; mọi bước đều tạo mảng mới nên `raw` không bị sửa.
 */
function toSortedEvents<T extends CalendarEvent>(
  raw: readonly unknown[],
  limit: number,
  toEvent: (event: RawCalendarEvent) => SortableEvent<T> | null,
  compare: (a: SortableEvent, b: SortableEvent) => number = compareSortable,
): T[] {
  if (limit <= 0) return [];
  return raw
    .map(toRawCalendarEvent)
    .filter((event): event is RawCalendarEvent => event !== null)
    .map(toEvent)
    .filter((sortable): sortable is SortableEvent<T> => sortable !== null)
    .sort(compare)
    .slice(0, limit)
    .map((sortable) => sortable.event);
}

/**
 * Sự kiện thô của Google → danh sách thẻ vẽ được: xếp theo mốc bắt đầu thật (sự kiện cả ngày
 * lên trước), rồi cắt còn `limit`. Có `day` (ngày thẻ đang hiện) thì sự kiện kéo nhiều ngày
 * được đổi theo `eventOnDay`. `limit` vắng hoặc không phải số nguyên (NaN, ∞, 2.5) →
 * `TODAY_EVENTS_LIMIT`; `limit` 0 hoặc âm → mảng rỗng. `raw` là dữ liệu từ mạng nên tự thu hẹp
 * kiểu bằng guard: phần tử lạ chỉ bị bỏ, không ném. Không sửa `raw`.
 */
export function toTodayCalendarEvents(
  raw: readonly unknown[],
  options: { timeZone: string; limit?: number; day?: ISODate },
): CalendarDayEvent[] {
  const { timeZone, day } = options;
  return toSortedEvents(
    raw,
    resolveLimit(options.limit, TODAY_EVENTS_LIMIT),
    (event) => (day === undefined ? toSortable(event, timeZone) : toDaySortable(event, timeZone, day)),
    day === undefined ? compareSortable : compareDaySortable,
  );
}

/** Dạng ngày lịch Google trả cho sự kiện cả ngày; `calendar-window.ts` không xuất guard nào. */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` → ngày lịch đã chuẩn hoá (`2026-02-30` → `2026-03-02`), dạng khác → `null`. */
function isoDay(value: string): ISODate | null {
  return ISO_DAY.test(value) ? addIsoDays(value, 0) : null;
}

/** Khoảng ngày inclusive một sự kiện phủ; `null` khi không ra được ngày bắt đầu. */
type DayRange = { date: ISODate; endDate: ISODate; endsAtMidnight?: boolean } | null;

/** `endDate` không bao giờ trước `date`: lịch lệch của Google chỉ thu về đúng một ngày. */
function dayRange(date: ISODate, endDate: ISODate | null): DayRange {
  return { date, endDate: endDate !== null && endDate >= date ? endDate : date };
}

/**
 * Khoảng ngày của sự kiện cả ngày. **Đây là chỗ duy nhất trong repo quy `end.date` exclusive
 * của Google về inclusive** (quyết định D3): Google trả sự kiện 10/03 → 12/03 thành
 * `start.date = 2026-03-10`, `end.date = 2026-03-13`, nên `endDate = end.date − 1 ngày`.
 * Thiếu / không đọc được `end.date`, hoặc `end.date` ≤ `start.date` → `endDate = date`.
 * `start.date` không ra được ngày lịch → bỏ sự kiện: `CalendarRangeEvent` phải mang ngày thật
 * để lưới rải được, một chuỗi rác thì không ô nào nhận.
 */
function allDayRange(raw: RawCalendarEvent): DayRange {
  const date = isoDay(raw.start?.date ?? "");
  if (date === null) return null;
  const endExclusive = isoDay(raw.end?.date ?? "");
  return dayRange(date, endExclusive === null ? null : addIsoDays(endExclusive, -1));
}

/**
 * Mốc `endAt` có trùng **đúng mốc bắt đầu** của ngày `endDay` ở `timeZone` không — tức sự kiện
 * kết thúc ngay khi ngày đó bắt đầu nên không phủ một giây nào của nó.
 *
 * So **mốc thật** (`startOfDayInTimeZone`), không so nhãn `formatTimeInZone(...) === "00:00"`:
 * nhãn sai ở hai chỗ. (1) Ngày DST — Asia/Beirut 30/03/2025 bắt đầu lúc nhãn "01:00" vì 00:00
 * không tồn tại, còn America/Havana 02/11/2025 có hai mốc mang nhãn "00:00" mà chỉ mốc đầu là
 * đầu ngày. (2) Nhãn chỉ có phút nên `00:00:30` cũng thành "00:00" dù nó đã phủ ngày mới.
 * Không đọc được mốc nào thì trả `false`: thà để sự kiện phủ thêm một ô còn hơn mất một ô.
 */
function endsWhenDayBegins(endAt: string, endDay: ISODate, timeZone: string): boolean {
  const dayStart = startOfDayInTimeZone(endDay, timeZone);
  if (dayStart === null) return false;
  return Date.parse(endAt) === Date.parse(dayStart);
}

/**
 * Khoảng ngày của sự kiện có giờ, theo ngày lịch ở `timeZone` (17:30Z đã là hôm sau ở Việt Nam).
 * Mốc kết thúc rơi **đúng lúc ngày kết thúc bắt đầu** thì lùi một ngày: sự kiện 22:00 → 00:00
 * chỉ thuộc ngày hôm nay, không được hiện thêm ở ô hôm sau (xem `endsWhenDayBegins`).
 * Thiếu / không đọc được `end.dateTime` → `endDate = date`; `start.dateTime` không đọc được
 * (hoặc múi giờ không dùng được) → bỏ sự kiện, giống cách `toSortable` bỏ sự kiện có giờ mà
 * không ra được giờ nào.
 */
function timedRange(raw: RawCalendarEvent, timeZone: string): DayRange {
  const date = dayInTimeZone(raw.start?.dateTime ?? "", timeZone);
  if (date === null) return null;
  const endAt = raw.end?.dateTime ?? "";
  const endDay = endAt ? dayInTimeZone(endAt, timeZone) : null;
  if (endDay === null) return dayRange(date, null);
  if (!endsWhenDayBegins(endAt, endDay, timeZone)) return dayRange(date, endDay);
  const lastDay = addIsoDays(endDay, -1);
  return lastDay > date ? { date, endDate: lastDay, endsAtMidnight: true } : dayRange(date, lastDay);
}

/** Khoảng ngày của một sự kiện, có giờ hay cả ngày. */
function eventRange(raw: RawCalendarEvent, timeZone: string): DayRange {
  return raw.start?.dateTime ? timedRange(raw, timeZone) : allDayRange(raw);
}

/** `toSortable` rồi đổi theo ngày `day`; khoảng ngày chỉ dùng để tính, không đi ra ngoài. */
function toDaySortable(raw: RawCalendarEvent, timeZone: string, day: ISODate): SortableEvent<CalendarDayEvent> | null {
  const sortable = toSortable(raw, timeZone);
  const range = sortable === null ? null : eventRange(raw, timeZone);
  if (sortable === null || range === null) return sortable;
  const { start, end, allDay, endsToday } = eventOnDay({ ...sortable.event, ...range }, day);
  const event: CalendarDayEvent = {
    ...sortable.event,
    start,
    end,
    ...(allDay === true && { allDay }),
    ...(endsToday === true && { endsToday }),
  };
  return { ...sortable, event, group: dayEventRank(event) };
}

/** `null` khi `toSortable` bỏ sự kiện, hoặc khi không ra được ngày bắt đầu của khoảng. */
function toRangeSortable(raw: RawCalendarEvent, timeZone: string): SortableEvent<CalendarRangeEvent> | null {
  const sortable = toSortable(raw, timeZone);
  if (sortable === null) return null;
  const range = eventRange(raw, timeZone);
  if (range === null) return null;
  return { ...sortable, event: { ...sortable.event, ...range } };
}

/**
 * Sự kiện thô của Google → `CalendarRangeEvent` cho lưới tuần / tháng: y như
 * `toTodayCalendarEvents` (cùng guard, nhãn, màu, thứ tự) nhưng thêm khoảng ngày `date` →
 * `endDate` **inclusive hai đầu**. `limit` vắng hoặc không phải số nguyên →
 * `RANGE_EVENTS_LIMIT`; `limit` 0 hoặc âm → mảng rỗng. Không bao giờ ném, không sửa `raw`.
 */
export function toRangeCalendarEvents(
  raw: readonly unknown[],
  options: { timeZone: string; limit?: number },
): CalendarRangeEvent[] {
  return toSortedEvents(raw, resolveLimit(options.limit, RANGE_EVENTS_LIMIT), (event) =>
    toRangeSortable(event, options.timeZone),
  );
}
