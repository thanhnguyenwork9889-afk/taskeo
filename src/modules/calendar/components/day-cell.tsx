// Một ô ngày của lưới tuần / tháng (T021 · P11).
//
// Thuần trình bày: nhận đúng một ô (`CalendarCell` của `modules/calendar/services/calendar-grid.ts`) và sự kiện đã
// xếp + đã cắt của ngày đó (`CalendarDayEvents`). Không hook dữ liệu, không đọc đồng hồ —
// "hôm nay" là `cell.isToday` do domain tính sẵn, "thuộc tháng đang xem" là `cell.inCurrentMonth`.

import type { CalendarCell, CalendarDayEvents } from "../services/calendar-grid";
import type { ISODate } from "@/shared/types/types";
import { cx } from "@/shared/components/ui/styles";
import Link from "next/link";
import { calendarHref } from "../services/calendar-params";
import { EventChip } from "./event-chip";

/** Ô của lưới tuần cao hơn ô của lưới tháng: một tuần chỉ có 7 ô nên có chỗ hiện nhiều hơn. */
export type CalendarGridSize = "week" | "month";

/**
 * Chiều cao tối thiểu của ô. Ô tháng đủ chỗ cho `CELL_EVENT_LIMIT` chip + dòng `+N` từ `sm`
 * trở lên; trên mobile ô thấp hơn và lưới tự cao thêm theo nội dung (ưu tiên không tràn ngang,
 * không bao giờ cắt mất sự kiện).
 *
 * Export vì khung chờ (`calendar-states.tsx`) vẽ ô giả phải cao đúng bằng ô thật, nếu không lưới
 * giật chiều cao lúc dữ liệu về. Một hằng duy nhất, không hai bản chép phải nhớ sửa cùng nhau.
 */
export const CELL_MIN_HEIGHT: Record<CalendarGridSize, string> = {
  week: "min-h-[8rem] sm:min-h-[10rem]",
  month: "min-h-[4.5rem] sm:min-h-[6.5rem]",
};

interface DayCellProps {
  cell: CalendarCell;
  /** Sự kiện của ngày này; ngày trống truyền `EMPTY_DAY_EVENTS` (lưới lo việc đó). */
  dayEvents: CalendarDayEvents;
  size?: CalendarGridSize;
}

/** Số ngày để in, đọc từ chuỗi `YYYY-MM-DD` (không dựng `Date`): "2026-11-05" → "5". */
function dayNumber(date: ISODate): string {
  const raw = date.slice(8, 10);
  const day = Number(raw);
  return Number.isInteger(day) && day > 0 ? String(day) : raw;
}

/** Số ngày: vòng tròn màu brand khi là hôm nay, chữ mờ khi ngày không thuộc tháng đang xem. */
function DayNumber({ cell }: { cell: CalendarCell }) {
  return (
    <time
      dateTime={cell.date}
      className={cx(
        "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs tabular-nums",
        cell.isToday && "bg-brand font-semibold text-white",
        !cell.isToday && (cell.inCurrentMonth ? "font-medium" : "text-muted/70"),
      )}
    >
      {dayNumber(cell.date)}
      {cell.isToday ? <span className="sr-only"> hôm nay</span> : null}
    </time>
  );
}

export function DayCell({ cell, dayEvents, size = "month" }: DayCellProps) {
  const outside = !cell.inCurrentMonth;
  const hidden = dayEvents.hiddenCount;
  return (
    <div
      className={cx("flex min-w-0 flex-col gap-1 p-1 sm:p-1.5", CELL_MIN_HEIGHT[size], outside ? "bg-brand-faint" : "bg-white")}
    >
      <DayNumber cell={cell} />
      {dayEvents.events.length === 0 ? null : (
        <ul className={cx("min-w-0 space-y-0.5", outside && "opacity-70")}>
          {/* Key ghép ngày + id: một sự kiện cả ngày nhiều ngày xuất hiện ở nhiều ô với cùng
              `event.id`, nên `event.id` một mình sẽ trùng trong cây React. */}
          {dayEvents.events.map((event) => (
            <li key={`${cell.date}-${event.id}`} className="min-w-0">
              <EventChip event={event} />
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 ? (
        // `+N` mở cách xem theo ngày của đúng ngày này (T087), nơi mọi sự kiện được liệt kê.
        <Link
          href={calendarHref({ view: "day", date: cell.date })}
          title={`Còn ${hidden} sự kiện nữa trong ngày — xem cả ngày`}
          className="px-1 text-[11px] font-medium leading-4 text-brand-ink underline-offset-2 hover:underline"
        >
          +{hidden}
          <span className="sr-only"> sự kiện nữa, xem cả ngày</span>
        </Link>
      ) : null}
    </div>
  );
}
