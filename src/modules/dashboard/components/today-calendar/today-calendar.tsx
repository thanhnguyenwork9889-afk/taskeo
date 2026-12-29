"use client";

import Link from "next/link";
import { Suspense } from "react";
import { SAMPLE_EVENTS } from "@/modules/workspace";
import { cx, linkButton } from "@/shared/components/ui/styles";
import type { CalendarDayEvent } from "@/shared/types";
import { useMinuteNow } from "../../hooks/use-minute-now";
import { useTodayCalendar } from "../../hooks/use-today-calendar";
import { DayTimeline } from "./day-timeline";
import { RemainingList } from "./remaining-list";
import { CalendarConnectPrompt, TodayCalendarError, TodayCalendarSkeleton } from "./today-calendar-states";

/** Lịch hôm nay: chế độ demo hiện dữ liệu mẫu, chế độ configured lấy sự kiện thật từ Google Calendar. */
export function TodayCalendar() {
  return (
    <section aria-label="Lịch hôm nay" className="min-w-0 overflow-hidden rounded-xl bg-white">
      <Suspense fallback={<TodayCalendarSkeleton />}>
        <TodayCalendarBody />
      </Suspense>
    </section>
  );
}

function TodayCalendarBody() {
  const { state, events, error, retry, retrying } = useTodayCalendar();
  if (state === "loading") return <TodayCalendarSkeleton />;
  if (state === "connect") return <Padded><CalendarConnectPrompt /></Padded>;
  if (state === "error") return <Padded><TodayCalendarError onRetry={retry} retrying={retrying} error={error} /></Padded>;
  if (state === "demo") return <Events events={SAMPLE_EVENTS} note="Dữ liệu mẫu · Chưa kết nối Google Calendar" />;
  return <Events events={state === "list" ? events : []} />;
}

function Padded({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col px-5">{children}</div>;
}

function Events({ events, note }: { events: CalendarDayEvent[]; note?: string }) {
  const now = useMinuteNow();
  return (
    <>
      {events.length ? (
        <>
          <DayTimeline events={events} now={now} />
          <RemainingList events={events} now={now} />
        </>
      ) : (
        <div className="px-5 pt-5 text-center">
          <h2 className="text-base font-semibold">Lịch trống hôm nay</h2>
          <p className="mt-1 text-sm text-muted">Một chút thời gian dành cho ý tưởng mới của bạn.</p>
        </div>
      )}
      <div className={cx("flex flex-wrap items-center justify-between gap-2 px-4", note && "border-t border-line")}>
        <p className="text-xs text-muted">{note}</p>
        <Link href="/calendar" className={linkButton}>
          Xem lịch
        </Link>
      </div>
    </>
  );
}
