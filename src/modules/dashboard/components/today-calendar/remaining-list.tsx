import Link from "next/link";
import { eventTimeLabel } from "@/shared/utils/dates/calendar-events";
import type { CalendarDayEvent } from "@/shared/types";
import { remainingEvents } from "../../services/today-calendar/today-timeline";

/** Lịch hẹn còn lại, dạng danh sách cho màn hình hẹp. */
export function RemainingList({ events, now }: { events: CalendarDayEvent[]; now: Date }) {
  const remaining = remainingEvents(events, now);
  return (
    <ul aria-label="Lịch hẹn còn lại" className="px-4 py-1 md:hidden">
      {remaining.map((event) => (
        <li key={event.id} className="border-b border-line last:border-b-0">
          <Link href="/calendar" className="flex min-h-[60px] items-center gap-3 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
            <span className="w-14 shrink-0 text-sm font-semibold tabular-nums">{eventTimeLabel(event)}</span>
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: event.color }} />
            <span className="min-w-0 break-words text-[15px] font-medium">
              {event.title}
              {event.subtitle && <span className="block text-[13px] font-normal text-muted">{event.subtitle}</span>}
            </span>
          </Link>
        </li>
      ))}
      {!remaining.length && <li className="py-4 text-sm text-muted">Không còn lịch hẹn nào hôm nay.</li>}
    </ul>
  );
}
