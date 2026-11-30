import type { CalendarEvent } from "@/domain/types";
import { formatTimeInZone } from "@/domain/time-zone";

// Hàm thuần cho thẻ "Lịch làm việc hôm nay" (T020): đổi sự kiện thô của Google Calendar
// (`events.list` lịch `primary`) thành `CalendarEvent` mà giao diện đang vẽ. Dùng chung cho
// server (route API) và client (guard hình dạng, nhãn). Không I/O, không bao giờ ném.

/** `error.code` của API khi user chưa cấp scope `calendar.readonly`. */
export const CALENDAR_NOT_CONNECTED_CODE = "calendar_not_connected";

/** Số sự kiện tối đa thẻ hiển thị trong một ngày. */
export const TODAY_EVENTS_LIMIT = 20;

/**
 * Mặt nạ `fields` cho `events.list`: chỉ xin đúng những gì thẻ dùng.
 * `timeZone` là múi giờ của lịch (cấp ngoài phản hồi), phần còn lại nằm trong `items`.
 * Tên trường khớp `Schema$Events` / `Schema$Event` / `Schema$EventDateTime` (calendar v3).
 */
export const CALENDAR_EVENT_FIELDS =
  "timeZone,items(id,summary,location,status,colorId,start(dateTime,date),end(dateTime,date))";

/** Nhãn cột giờ của sự kiện cả ngày. */
export const ALL_DAY_LABEL = "Cả ngày";

/** Tiêu đề hiển thị khi sự kiện không có `summary`. */
export const UNTITLED_EVENT_TITLE = "Sự kiện không có tiêu đề";

/** Màu viền mặc định (màu brand, cũng là màu của `SAMPLE_EVENTS`). */
export const DEFAULT_EVENT_COLOR = "#7960CE";

/**
 * 11 `colorId` sự kiện chuẩn của Google → hex. Màu là **xấp xỉ** bảng chuẩn: khớp tuyệt đối
 * thì phải gọi `colors.get` (thêm một request Google mỗi lần tải thẻ, thêm một điểm lỗi),
 * trong khi màu chỉ dùng làm viền trái — đã quyết định để sau.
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
    start,
    end: toRawDateTime(value.end),
  };
}

/** Mốc để xếp thứ tự; ISO không đọc được → xếp cuối. */
function startValue(iso: string): number {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? Number.MAX_SAFE_INTEGER : time;
}

interface SortableEvent {
  event: CalendarEvent;
  /** Sự kiện cả ngày lên trước (thẻ chỉ hiện một ngày nên không so giữa hai nhóm). */
  group: number;
  value: number;
}

/** `null` khi sự kiện có giờ mà không ra được giờ nào: thẻ không vẽ nổi một dòng giờ rỗng. */
function toSortable(raw: RawCalendarEvent, timeZone: string): SortableEvent | null {
  const base = {
    id: raw.id ?? "",
    title: (raw.summary ?? "").trim() || UNTITLED_EVENT_TITLE,
    subtitle: (raw.location ?? "").trim(),
    color: eventColor(raw.colorId ?? ""),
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
  return { event: { ...base, start, end }, group: 1, value: startValue(startAt) };
}

/**
 * Sự kiện thô của Google → danh sách thẻ vẽ được: xếp theo mốc bắt đầu thật (sự kiện cả ngày
 * lên trước), rồi cắt còn `limit`. `limit` vắng hoặc không phải số nguyên (NaN, ∞, 2.5) →
 * `TODAY_EVENTS_LIMIT`; `limit` 0 hoặc âm → mảng rỗng. `raw` là dữ liệu từ mạng nên tự thu hẹp
 * kiểu bằng guard: phần tử lạ chỉ bị bỏ, không ném. Không sửa `raw`.
 */
export function toTodayCalendarEvents(
  raw: readonly unknown[],
  options: { timeZone: string; limit?: number },
): CalendarEvent[] {
  const requested = options.limit;
  const limit = requested !== undefined && Number.isInteger(requested) ? requested : TODAY_EVENTS_LIMIT;
  if (limit <= 0) return [];
  return raw
    .map(toRawCalendarEvent)
    .filter((event): event is RawCalendarEvent => event !== null)
    .map((event) => toSortable(event, options.timeZone))
    .filter((sortable): sortable is SortableEvent => sortable !== null)
    .sort((a, b) => a.group - b.group || a.value - b.value)
    .slice(0, limit)
    .map((sortable) => sortable.event);
}
