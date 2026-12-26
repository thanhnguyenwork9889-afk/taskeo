import { addIsoDays, calendarWindow, type CalendarView } from "@/shared/utils/dates/calendar-window";
import { CALENDAR_VIEW_LABEL } from "@/shared/constants/labels";
import type { ISODate } from "@/shared/types";
import { projectDueDateSchema } from "@/shared/schemas";

/** Đường dẫn trang Lịch. */
const CALENDAR_PATH = "/calendar";

/** Cách xem khi `?view=` vắng hoặc không đọc được. */
const DEFAULT_CALENDAR_VIEW: CalendarView = "week";

/** Ba giá trị `?view=` nhận được; cũng là thứ tự nút Tuần / Tháng trên thanh điều hướng. */
export const CALENDAR_VIEWS: readonly CalendarView[] = ["day", "week", "month"];

/** Tiêu đề khi URL không mang ngày neo (`?date=` vắng hoặc không hợp lệ). */
export const CALENDAR_CURRENT_WINDOW_TITLE: Record<CalendarView, string> = {
  day: "Lịch hôm nay",
  week: "Lịch tuần này",
  month: "Lịch tháng này",
};

/** Cửa sổ đang xem đọc từ URL: `date === null` nghĩa là neo vào hôm nay của thiết bị. */
export interface CalendarUrlParams {
  view: CalendarView;
  date: ISODate | null;
}

/** Dấu nối hai đầu tuần trong tiêu đề: en dash (–), không phải dấu trừ (-). */
const TITLE_RANGE_SEPARATOR = " – ";

const ISO_DATE_PARTS = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Giá trị `?view=` → cách xem; không bao giờ ném. Server (`generateMetadata`) và client cùng gọi để `<title>`
 * không lệch `<h1>`: tham số gửi lặp thì cả hai cùng về mặc định.
 */
export function parseCalendarViewParam(value: string | string[] | null | undefined): CalendarView {
  const raw = Array.isArray(value) ? (value.length === 1 ? value[0] : undefined) : value;
  if (typeof raw !== "string") return DEFAULT_CALENDAR_VIEW;
  const trimmed = raw.trim();
  return CALENDAR_VIEWS.find((view) => view === trimmed) ?? DEFAULT_CALENDAR_VIEW;
}

/** Giá trị `?date=` → ngày neo. */
export function parseCalendarDateParam(value: string | string[] | null | undefined): ISODate | null {
  const raw = Array.isArray(value) ? (value.length === 1 ? value[0] : undefined) : value;
  if (typeof raw !== "string") return null;
  const parsed = projectDueDateSchema.safeParse(raw.trim());
  return parsed.success ? parsed.data : null;
}

/** `YYYY-MM-DD` → `dd/MM` (kèm `/yyyy` khi `withYear`). */
function formatTitleDate(parts: RegExpExecArray, withYear: boolean): string {
  const [, year, month, day] = parts;
  return withYear ? `${day}/${month}/${year}` : `${day}/${month}`;
}

/** Tiêu đề cửa sổ tuần chứa `date`: "Tuần 10/11 – 16/11/2026". */
function weekTitle(date: ISODate): string {
  const { from, to } = calendarWindow("week", date);
  const fromParts = ISO_DATE_PARTS.exec(from);
  const toParts = ISO_DATE_PARTS.exec(to);
  if (fromParts === null || toParts === null) return CALENDAR_CURRENT_WINDOW_TITLE.week;
  // Tuần vắt qua hai năm thì đầu tuần cũng phải nêu năm, nếu không "28/12 – 03/01/2027" đọc như thể 28/12
  // thuộc 2027.
  const sameYear = fromParts[1] === toParts[1];
  return `${CALENDAR_VIEW_LABEL.week} ${formatTitleDate(fromParts, !sameYear)}${TITLE_RANGE_SEPARATOR}${formatTitleDate(toParts, true)}`;
}

/** Tiêu đề cửa sổ ngày: "Ngày 10/11/2026" (ngày neo, đã chuẩn hoá). */
function dayTitle(date: ISODate): string {
  const parts = ISO_DATE_PARTS.exec(addIsoDays(date, 0));
  if (parts === null) return CALENDAR_CURRENT_WINDOW_TITLE.day;
  return `${CALENDAR_VIEW_LABEL.day} ${formatTitleDate(parts, true)}`;
}

/** Tiêu đề cửa sổ tháng chứa `date`: "Tháng 11/2026" (tháng của ngày neo, không của ô đầu lưới). */
function monthTitle(date: ISODate): string {
  const parts = ISO_DATE_PARTS.exec(addIsoDays(date, 0));
  if (parts === null) return CALENDAR_CURRENT_WINDOW_TITLE.month;
  return `${CALENDAR_VIEW_LABEL.month} ${parts[2]}/${parts[1]}`;
}

/**
 * Tiêu đề trang Lịch cho cả `<title>` tab và `<h1>`. Không đọc đồng hồ nên cùng input luôn ra cùng chuỗi ở
 * server và client:
 * - `date === null` → "Lịch hôm nay" / "Lịch tuần này" / "Lịch tháng này";
 * - tuần → "Tuần 10/11 – 16/11/2026" (vắt qua hai năm: "Tuần 28/12/2026 – 03/01/2027");
 * - ngày → "Ngày 10/11/2026";
 * - tháng → "Tháng 11/2026".
 */
export function calendarPageTitle({ view, date }: CalendarUrlParams): string {
  if (date === null) return CALENDAR_CURRENT_WINDOW_TITLE[view];
  if (view === "day") return dayTitle(date);
  return view === "month" ? monthTitle(date) : weekTitle(date);
}

/**
 * Chỉ ghi tham số nào cần: `view=week` là mặc định nên không ghi, `date === null` (nút "Hôm nay") thì không
 * có `?date=`.
 */
export function calendarHref({ view, date }: CalendarUrlParams): string {
  const params = new URLSearchParams();
  if (view !== DEFAULT_CALENDAR_VIEW) params.set("view", view);
  if (date !== null) params.set("date", date);
  const query = params.toString();
  return query === "" ? CALENDAR_PATH : `${CALENDAR_PATH}?${query}`;
}
