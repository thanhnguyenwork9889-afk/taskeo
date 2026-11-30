// Lưới tuần của trang Lịch (T021 · P11) + hai thứ dùng chung với lưới tháng: hàng nhãn thứ
// (`WeekdayHeader`) và khung lưới (`CalendarGridFrame`). `month-grid.tsx` import lại từ đây
// thay vì chép, nên hai lưới chắc chắn cùng thứ tự cột và cùng cách căn hàng nhãn.
//
// Thuần trình bày: nhận các ô (`calendarCells`) và sự kiện theo ngày (`eventsByDay`) đã tính
// sẵn ở `domain/calendar-grid.ts`, không hook dữ liệu, không đọc đồng hồ, không đổi URL.

import { EMPTY_DAY_EVENTS, type CalendarCell, type CalendarDayEvents } from "@/domain/calendar-grid";
import type { ISODate } from "@/domain/types";
import { card, cx } from "@/components/ui/styles";
import { DayCell, type CalendarGridSize } from "./day-cell";

/**
 * Nhãn 7 cột, **tuần bắt đầu thứ Hai** (quyết định D7, trùng `WEEK_START_DAY` của
 * `domain/calendar-window.ts` nên cột 1 luôn là ngày `window.from`).
 *
 * `short` hiện trên màn hình (ô chỉ rộng ~50 px ở mobile 390 px nên "Thứ Hai" sẽ vỡ), `full`
 * nằm trong `sr-only` để trình đọc màn hình đọc đủ. Không dùng `<abbr title>`: nhiều trình đọc
 * bỏ qua `title`, còn `sr-only` thì luôn được đọc.
 */
export const CALENDAR_WEEKDAYS: readonly { short: string; full: string }[] = [
  { short: "T2", full: "Thứ Hai" },
  { short: "T3", full: "Thứ Ba" },
  { short: "T4", full: "Thứ Tư" },
  { short: "T5", full: "Thứ Năm" },
  { short: "T6", full: "Thứ Sáu" },
  { short: "T7", full: "Thứ Bảy" },
  { short: "CN", full: "Chủ nhật" },
];

/** Props chung của hai lưới: P12 dựng `cells` + `byDay` một lần rồi chọn lưới theo `view`. */
export interface CalendarGridProps {
  /** Ô ngày của cửa sổ: `calendarCells(window, today)` — tuần 7 ô, tháng 42 ô. */
  cells: readonly CalendarCell[];
  /** `eventsByDay(events, window)`; ngày trống **không có key** trong map (xem `EMPTY_DAY_EVENTS`). */
  byDay: ReadonlyMap<ISODate, CalendarDayEvents>;
}

/** Hàng nhãn thứ. `gap-px` giống vùng ô bên dưới để 7 cột của hai hàng thẳng nhau từng pixel. */
export function WeekdayHeader() {
  return (
    <div className="grid grid-cols-7 gap-px">
      {CALENDAR_WEEKDAYS.map((day) => (
        <div key={day.short} className="truncate px-1 py-2 text-center text-xs font-medium text-muted">
          <span aria-hidden>{day.short}</span>
          <span className="sr-only">{day.full}</span>
        </div>
      ))}
    </div>
  );
}

interface CalendarGridFrameProps extends CalendarGridProps {
  size: CalendarGridSize;
  /** Class riêng của vùng ô (lưới tháng dùng để các hàng cao bằng nhau). */
  gridClassName?: string;
}

/**
 * Khung dùng chung: thẻ viền + hàng nhãn thứ + vùng 7 cột.
 *
 * Đường kẻ giữa các ô là `gap-px` trên nền `bg-line` (mỗi ô tự có nền trắng / `bg-brand-faint`),
 * nên không có viền nào bị nhân đôi và viền ngoài là viền của `card`.
 * `grid-cols-7` của Tailwind là `repeat(7, minmax(0, 1fr))`: cột không nở theo chip
 * `whitespace-nowrap`, nên lưới **không tràn ngang** ở mobile dù tiêu đề dài.
 */
export function CalendarGridFrame({ cells, byDay, size, gridClassName }: CalendarGridFrameProps) {
  return (
    <div className={cx(card, "overflow-hidden")}>
      <WeekdayHeader />
      <div className={cx("grid grid-cols-7 gap-px border-t border-line bg-line", gridClassName)}>
        {cells.map((cell) => (
          <DayCell key={cell.date} cell={cell} dayEvents={byDay.get(cell.date) ?? EMPTY_DAY_EVENTS} size={size} />
        ))}
      </div>
    </div>
  );
}

/** Lưới tuần: 7 ô, cao hơn ô lưới tháng vì một tuần chỉ có 7 ô nên hiện được nhiều sự kiện hơn. */
export function WeekGrid({ cells, byDay }: CalendarGridProps) {
  return <CalendarGridFrame cells={cells} byDay={byDay} size="week" />;
}
