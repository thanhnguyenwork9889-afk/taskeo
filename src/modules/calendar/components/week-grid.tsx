// Lưới tuần của trang Lịch + hai thứ dùng chung với lưới tháng: hàng nhãn thứ (`WeekdayHeader`) và khung lưới
// (`CalendarGridFrame`).

import { EMPTY_DAY_EVENTS, type CalendarCell, type CalendarDayEvents } from "../services/calendar-grid";
import { CALENDAR_WEEKDAYS } from "@/shared/constants/labels";
import type { ISODate } from "@/shared/types";
import { card, cx } from "@/shared/components/ui/styles";
import { DayCell, type CalendarGridSize } from "./day-cell";

export interface CalendarGridProps {
  /** Ô ngày của cửa sổ: `calendarCells(window, today)` — tuần 7 ô, tháng 42 ô. */
  cells: readonly CalendarCell[];
  /** `eventsByDay(events, window)`; ngày trống không có key trong map (xem `EMPTY_DAY_EVENTS`). */
  byDay: ReadonlyMap<ISODate, CalendarDayEvents>;
}

interface WeekdayHeaderProps {
  /**
   * `true` khi hàng nhãn chỉ còn là hình trang trí: khung chờ (`CalendarGridSkeleton`) đã có `role="status"`
   * + `aria-label` cho cả vùng, nên nếu hàng nhãn vẫn đọc được thì trình đọc màn hình đọc thêm cả bảy thứ mỗi
   * lần vào vùng trạng thái.
   */
  decorative?: boolean;
}

/** Hàng nhãn thứ. */
export function WeekdayHeader({ decorative = false }: WeekdayHeaderProps) {
  return (
    <div className="grid grid-cols-7 gap-px" aria-hidden={decorative || undefined}>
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
 * Khung dùng chung: thẻ viền + hàng nhãn thứ + vùng 7 cột. Đường kẻ giữa các ô là `gap-px` trên nền `bg-line`
 * (mỗi ô tự có nền trắng / `bg-brand-faint`), nên không có viền nào bị nhân đôi và viền ngoài là viền của
 * `card`.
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
