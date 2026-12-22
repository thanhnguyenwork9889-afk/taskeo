import { addIsoDays, calendarWindow, type CalendarView } from "@/shared/utils/calendar-window";
import { CALENDAR_VIEW_LABEL } from "@/shared/constants/labels";
import type { ISODate } from "@/shared/types/types";
import { projectDueDateSchema } from "@/shared/schemas/validation";

// Parser `?view=` / `?date=` của trang /calendar, dùng chung cho server và client (T021, khuôn
// `modules/docs/services/docs-params.ts`): `generateMetadata` trong app/(app)/calendar/page.tsx đọc
// `searchParams` được `string | string[] | undefined`, còn use-calendar-events.ts đọc
// `useSearchParams().getAll("view")` được `string[]`. Hai bên cùng gọi hàm này để `<title>`
// không lệch `<h1>`: với `?view=week&view=month` cả hai đều thấy mảng hai phần tử và cùng về
// mặc định (dùng `.get()` ở client sẽ chỉ thấy "week" và lệch với server). Vì vậy file không có
// JSX và không "use client".
//
// `calendarPageTitle` **không đọc đồng hồ** (quyết định D5): server không biết "hôm nay" theo
// múi giờ thiết bị, nên khi `?date=` vắng thì tiêu đề chỉ nói "tuần này" / "tháng này"; chỉ khi
// URL mang ngày neo tường minh thì tiêu đề mới nêu cửa sổ cụ thể. Đó là điều kiện duy nhất để
// `<title>` luôn khớp `<h1>`.

/** Đường dẫn trang Lịch. */
const CALENDAR_PATH = "/calendar";

/** Cách xem khi `?view=` vắng hoặc không đọc được (quyết định D5). */
export const DEFAULT_CALENDAR_VIEW: CalendarView = "week";

/** Ba giá trị `?view=` nhận được (T087 thêm `day`); cũng là thứ tự nút Tuần / Tháng trên thanh điều hướng. */
export const CALENDAR_VIEWS: readonly CalendarView[] = ["day", "week", "month"];

/**
 * Tiêu đề khi URL không mang ngày neo (`?date=` vắng hoặc không hợp lệ).
 *
 * Ở lại đây, không về `shared/constants/labels.ts`: đây là tiêu đề của riêng trang `/calendar` (một câu
 * hoàn chỉnh cho `<h1>` / `<title>`), không phải nhãn của giá trị enum — đúng lệ
 * `docs-params.ts` giữ `DOCS_LIBRARY_TITLE` tại chỗ và chỉ lấy `DOC_KIND_LABEL` từ `labels.ts`.
 */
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
 * Giá trị `?view=` → cách xem. Thiếu, rỗng, không thuộc hai cách xem (phân biệt hoa thường:
 * "Month" không nhận), hoặc gửi lặp (`?view=week&view=month`: yêu cầu không rõ ràng) →
 * `DEFAULT_CALENDAR_VIEW`. Hàm không bao giờ ném và không trả giá trị ngoài hai cách xem.
 */
export function parseCalendarViewParam(value: string | string[] | null | undefined): CalendarView {
  const raw = Array.isArray(value) ? (value.length === 1 ? value[0] : undefined) : value;
  if (typeof raw !== "string") return DEFAULT_CALENDAR_VIEW;
  const trimmed = raw.trim();
  return CALENDAR_VIEWS.find((view) => view === trimmed) ?? DEFAULT_CALENDAR_VIEW;
}

/**
 * Giá trị `?date=` → ngày neo. Chỉ nhận `YYYY-MM-DD` là ngày **có thật** (chặn `2026-02-29`,
 * `2026-13-40`) với năm 1900–2100; thiếu, rác, hoặc gửi lặp → `null`, tức neo vào hôm nay.
 *
 * Dùng lại `projectDueDateSchema` (`shared/schemas/validation.ts`) vì luật trùng khít: cùng regex
 * `YYYY-MM-DD`, cùng phép kiểm ngày có thật, cùng khoảng năm 1900–2100. Nó mang tên theo hạn dự
 * án nhưng luật bên trong không có gì riêng của dự án, còn hàm `isRealIsoDate` thì không export
 * — tự kiểm lại ở đây chỉ là chép mã.
 */
export function parseCalendarDateParam(value: string | string[] | null | undefined): ISODate | null {
  const raw = Array.isArray(value) ? (value.length === 1 ? value[0] : undefined) : value;
  if (typeof raw !== "string") return null;
  const parsed = projectDueDateSchema.safeParse(raw.trim());
  return parsed.success ? parsed.data : null;
}

/**
 * `YYYY-MM-DD` → `dd/MM` (kèm `/yyyy` khi `withYear`). Tự ghép chuỗi chứ không dùng
 * `formatDayMonth` / `formatFullDate` của `shared/utils/dates.ts`: hai hàm đó đi qua Intl `vi-VN`, cho
 * `formatDayMonth("2026-11-10") === "10-11"` (dấu gạch, vì khuôn chỉ có ngày + tháng) và
 * `formatFullDate("2027-01-03") === "3/1/2027"` (không đệm 0) — đều không khớp khuôn tiêu đề,
 * và còn phụ thuộc bản ICU của máy chạy.
 */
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
  // Tuần vắt qua hai năm thì đầu tuần cũng phải nêu năm, nếu không "28/12 – 03/01/2027" đọc
  // như thể 28/12 thuộc 2027. Vắt qua hai tháng trong cùng một năm thì tháng đã đủ rõ.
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
 * Tiêu đề trang Lịch cho cả `<title>` tab và `<h1>`. **Không đọc đồng hồ** nên cùng input luôn
 * ra cùng chuỗi ở server và client (quyết định D5):
 * - `date === null` → "Lịch tuần này" / "Lịch tháng này";
 * - tuần → "Tuần 10/11 – 16/11/2026" (vắt qua hai năm: "Tuần 28/12/2026 – 03/01/2027");
 * - ngày → "Ngày 10/11/2026";
 * - tháng → "Tháng 11/2026".
 *
 * `date` không đọc được (gọi sai, không qua `parseCalendarDateParam`) → tiêu đề của cửa sổ hiện
 * tại, không bao giờ để giá trị thô lọt ra `<title>`.
 */
export function calendarPageTitle({ view, date }: CalendarUrlParams): string {
  if (date === null) return CALENDAR_CURRENT_WINDOW_TITLE[view];
  if (view === "day") return dayTitle(date);
  return view === "month" ? monthTitle(date) : weekTitle(date);
}

/**
 * URL trang Lịch cho cửa sổ đang xem (nút Trước / Sau / Hôm nay / Tuần / Tháng của P12).
 *
 * Chỉ ghi tham số nào cần: `view=week` là mặc định nên **không** ghi, `date === null` (nút "Hôm
 * nay") thì không có `?date=`. Hai cách xem vẫn phân biệt được khi có ngày neo, vì cửa sổ tháng
 * luôn mang `view=month` còn cửa sổ tuần thì không bao giờ mang `view=`. Nhờ vậy
 * `parseCalendarViewParam` / `parseCalendarDateParam` đọc lại URL ra đúng cửa sổ đã dựng.
 *
 * `date` được `URLSearchParams` encode, nên chuỗi rác không chèn thêm được tham số vào URL.
 */
export function calendarHref({ view, date }: CalendarUrlParams): string {
  const params = new URLSearchParams();
  if (view !== DEFAULT_CALENDAR_VIEW) params.set("view", view);
  if (date !== null) params.set("date", date);
  const query = params.toString();
  return query === "" ? CALENDAR_PATH : `${CALENDAR_PATH}?${query}`;
}
