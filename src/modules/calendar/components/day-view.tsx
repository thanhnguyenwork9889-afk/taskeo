// Cách xem theo ngày của trang Lịch (T087): một thẻ liệt kê **mọi** sự kiện của ngày, không cắt `+N`.
//
// Thuần trình bày như `day-cell.tsx`: nhận các ô (`calendarCells`, một ô) và sự kiện theo ngày
// (`eventsByDay` với hạn hiển thị không giới hạn, xem `DAY_VIEW_EVENT_LIMIT`).

import { EMPTY_DAY_EVENTS } from "../services/calendar-grid";
import { card, cx } from "@/shared/components/ui/styles";
import { EventChip } from "./event-chip";
import type { CalendarGridProps } from "./week-grid";

/** Một ngày: danh sách đầy đủ sự kiện, mỗi dòng một chip (cùng `EventChip` với lưới nên cùng giọng thị giác). */
export function DayView({ cells, byDay }: CalendarGridProps) {
  const cell = cells[0];
  const dayEvents = (cell && byDay.get(cell.date)) ?? EMPTY_DAY_EVENTS;
  return (
    <section className={cx(card, "p-5")}>
      <h2 className="sr-only">Sự kiện trong ngày</h2>
      {dayEvents.events.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">Không có sự kiện nào trong ngày này.</p>
      ) : (
        <ul className="space-y-2">
          {dayEvents.events.map((event) => (
            <li key={`${cell?.date}-${event.id}`} className="min-w-0 text-sm">
              <EventChip event={event} size="large" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
