import type { Metadata } from "next";
import { PageGate } from "@/shared/components/layout/page-gate";
import { RequestTimeMarker } from "@/shared/components/layout/request-time-marker";
import { calendarPageTitle, parseCalendarDateParam, parseCalendarViewParam, CalendarView } from "@/modules/calendar";

/**
 * Tiêu đề tab theo cửa sổ đang xem ("Lịch tuần này", "Tháng 03/2026"…); phần đuôi "· Zest Desk" nằm ở
 * `title.template` của root layout.
 */
export async function generateMetadata({ searchParams }: PageProps<"/calendar">): Promise<Metadata> {
  const params = await searchParams;
  const view = parseCalendarViewParam(params.view);
  const date = parseCalendarDateParam(params.date);
  return { title: calendarPageTitle({ view, date }) };
}

export default function CalendarPage() {
  return (
    <>
      <PageGate>
        <CalendarView />
      </PageGate>
      <RequestTimeMarker />
    </>
  );
}
