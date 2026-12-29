import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/shared/components/ui/styles";
import { eventTimeLabel } from "@/shared/utils/dates/calendar-events";
import type { CalendarDayEvent } from "@/shared/types";
import { layoutTimeline, scrollLeftForNow, type TimelineBlock } from "../../services/today-calendar/today-timeline";

const HEADER_PX = 40;
const LANE_PX = 92;
const FOOTER_PX = 32;

const timeText = (event: CalendarDayEvent) =>
  event.endsToday || !event.end ? eventTimeLabel(event) : `${event.start} – ${event.end}`;

const linkClass = "rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

function EventBlock({ block }: { block: TimelineBlock }) {
  const { event, ended } = block;
  return (
    <li className="absolute" style={{ left: `${block.left}%`, width: `${block.width}%`, top: HEADER_PX + block.lane * LANE_PX }}>
      <Link href="/calendar" className={cx(linkClass, "block pr-2", ended ? "text-muted" : "text-ink")} >
        <span
          aria-hidden
          className={cx("block h-3 min-w-1 rounded", ended && "bg-line-strong")}
          style={{ marginLeft: `${block.barOffset}%`, width: `${block.barWidth}%`, background: ended ? undefined : event.color }}
        />
        <span className="mt-2 block truncate text-sm font-semibold leading-5">{event.title}</span>
        {event.subtitle && <span className="block truncate text-[13px] text-muted">{event.subtitle}</span>}
        <span className="block truncate text-[13px] tabular-nums">{timeText(event)}</span>
      </Link>
    </li>
  );
}

function AllDayRow({ events }: { events: CalendarDayEvent[] }) {
  if (!events.length) return null;
  return (
    <ul aria-label="Sự kiện cả ngày" className="flex flex-wrap gap-2 px-3 pt-3">
      {events.map((event) => (
        <li key={event.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-[13px] font-medium">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: event.color }} />
          <span className="min-w-0 break-words">
            {event.title}
            {event.subtitle && <span className="block font-normal text-muted">{event.subtitle}</span>}
          </span>
          <span className="font-normal text-muted">{eventTimeLabel(event)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Lúc mới dựng, cuộn riêng khung ngang (không cuộn trang) tới vạch "bây giờ". */
function useScrollToNow(nowLeft: number | null) {
  const scroller = useRef<HTMLDivElement>(null);
  const [initial] = useState(nowLeft);
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollLeft = scrollLeftForNow(initial, element.scrollWidth, element.clientWidth);
  }, [initial]);
  return scroller;
}

/** Dòng thời gian ngang trong ngày, có vạch "bây giờ" (từ `md` trở lên). */
export function DayTimeline({ events, now }: { events: CalendarDayEvent[]; now: Date }) {
  const { hours, allDay, blocks, laneCount, nowLeft } = layoutTimeline(events, now);
  const scroller = useScrollToNow(nowLeft);
  const clock = now.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  return (
    <div role="group" aria-label="Dòng thời gian hôm nay" className="hidden md:block">
      <AllDayRow events={allDay} />
      <div ref={scroller} className="overflow-x-auto">
        <div className="relative min-w-[760px]" style={{ height: HEADER_PX + laneCount * LANE_PX + FOOTER_PX }}>
          {nowLeft !== null && <div aria-hidden className="absolute inset-y-0 left-0 bg-canvas" style={{ width: `${nowLeft}%` }} />}
          {hours.map((hour) => (
            <span key={hour.label} aria-hidden className="absolute top-3 pl-2 text-xs tabular-nums text-muted" style={{ left: `${hour.left}%` }}>
              {hour.label}
            </span>
          ))}
          <ul>
            {blocks.map((block) => (
              <EventBlock key={block.event.id} block={block} />
            ))}
          </ul>
          {nowLeft !== null && (
            <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${nowLeft}%` }}>
              <span className={cx("absolute bottom-2 rounded-r-md bg-zest px-2 py-1 text-xs font-semibold tabular-nums text-ink", nowLeft > 90 ? "right-0.5" : "left-0.5")}>
                <span className="sr-only">Bây giờ </span>
                {clock}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
