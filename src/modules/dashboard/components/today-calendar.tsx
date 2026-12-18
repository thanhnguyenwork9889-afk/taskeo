"use client";

import { Suspense } from "react";
import { CalendarDays } from "lucide-react";
import { useUI } from "@/shared/components/layout/ui-context";
import { SectionHeading } from "@/shared/components/ui/section-heading";
import { eventTimeLabel } from "@/shared/utils/calendar-events";
import { formatLongToday } from "@/shared/utils/dates";
import { SAMPLE_EVENTS } from "@/modules/workspace";
import type { CalendarDayEvent } from "@/shared/types/types";
import { card, cx } from "@/shared/components/ui/styles";
import { CalendarConnectPrompt, TodayCalendarError, TodayCalendarSkeleton } from "./today-calendar-states";
import { useTodayCalendar } from "../hooks/use-today-calendar";

/**
 * Cột giờ: sự kiện cả ngày và ngày cuối của sự kiện nhiều ngày in một nhãn (`eventTimeLabel`:
 * "Cả ngày" / "đến HH:mm"). Sự kiện có giờ còn lại in giờ bắt đầu,
 * còn dòng giờ kết thúc chỉ hiện khi Google trả `end` (thiếu `end` là ca hợp lệ).
 */
function EventTime({ event }: { event: CalendarDayEvent }) {
  if (event.allDay || event.endsToday) {
    return <div className="w-11 shrink-0 pt-2 text-xs font-medium leading-5">{eventTimeLabel(event)}</div>;
  }
  return (
    <div className="w-11 shrink-0 pt-2 text-sm font-medium">
      {event.start}
      {event.end ? <span className="mt-1 block text-xs font-normal text-muted">{event.end}</span> : null}
    </div>
  );
}

export function EventList({ events }: { events: CalendarDayEvent[] }) {
  if (!events.length) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
        <span className="mb-4 rounded-full bg-[#F3EFFB] p-5 text-brand">
          <CalendarDays className="h-8 w-8" aria-hidden />
        </span>
        <h3 className="text-lg font-semibold">Lịch trống hôm nay</h3>
        <p className="mt-2 max-w-52 text-sm leading-6 text-muted">Một chút thời gian dành cho ý tưởng mới của bạn.</p>
      </div>
    );
  }
  return (
    <ul className="space-y-5">
      {events.map((event) => (
        <li key={event.id} className="flex gap-3">
          <EventTime event={event} />
          <div
            className="min-w-0 flex-1 rounded-r-lg border-l-[3px] px-3 py-3"
            style={{ borderColor: event.color, background: `color-mix(in srgb, ${event.color} 7%, white)` }}
          >
            <h3 className="text-sm font-medium leading-5">{event.title}</h3>
            <p className="mt-1.5 text-xs text-muted">{event.subtitle}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Lịch hôm nay: chế độ demo hiện dữ liệu mẫu, chế độ configured lấy sự kiện thật từ Google Calendar.
 * Phần thân gọi `useViewer()` nên nằm trong `<Suspense>` riêng (trang Tổng quan không bọc sẵn),
 * cùng cách `recent-docs-card.tsx` làm.
 */
export function TodayCalendar() {
  const { now } = useUI();
  return (
    <section className={cx(card, "flex flex-col p-5")}>
      <SectionHeading title="Lịch làm việc hôm nay" action="Xem lịch" href="/calendar" />
      <p className="-mt-3 mb-6 text-xs capitalize text-muted">{formatLongToday(now)}</p>
      <Suspense fallback={<TodayCalendarSkeleton />}>
        <TodayCalendarBody />
      </Suspense>
    </section>
  );
}

function TodayCalendarBody() {
  const { state, events, error, retry, retrying } = useTodayCalendar();
  if (state === "demo") return <DemoEvents />;
  if (state === "connect") return <CalendarConnectPrompt />;
  if (state === "loading") return <TodayCalendarSkeleton />;
  if (state === "error") return <TodayCalendarError onRetry={retry} retrying={retrying} error={error} />;
  // "empty" → EventList tự vẽ khối "Lịch trống hôm nay".
  return <EventList events={state === "list" ? events : []} />;
}

/** Chế độ demo: dữ liệu mẫu, không gọi API, có dòng chân nói rõ chưa kết nối. */
function DemoEvents() {
  return (
    <>
      <EventList events={SAMPLE_EVENTS} />
      <p className="mt-auto pt-5 text-xs text-muted">Dữ liệu mẫu · Chưa kết nối Google Calendar</p>
    </>
  );
}
