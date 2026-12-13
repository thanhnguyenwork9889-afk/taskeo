import type { Metadata } from "next";
import { PageGate } from "@/shared/components/layout/page-gate";
import { RequestTimeMarker } from "@/shared/components/layout/request-time-marker";
import { calendarPageTitle, parseCalendarDateParam, parseCalendarViewParam } from "@/features/calendar/calendar-params";
import { CalendarView } from "@/features/calendar/calendar-view";

/**
 * Tiêu đề tab theo cửa sổ đang xem ("Lịch tuần này", "Tháng 03/2026"…); phần đuôi "· Taskeo" nằm
 * ở `title.template` của root layout. Dùng **đúng** `parseCalendarViewParam` /
 * `parseCalendarDateParam` như `use-calendar-events.ts` (client đọc bằng `getAll` nên hai bên
 * thấy cùng mảng) và `calendarPageTitle` không đọc đồng hồ, nên `<title>` không lệch `<h1>` kể cả
 * khi URL gửi tham số lặp hay rác.
 *
 * `searchParams` là dữ liệu lúc chạy, nên `cacheComponents` đòi app khai tường minh rằng việc đó
 * là cố ý: `<RequestTimeMarker />` ở trang dưới, đặt cạnh `<PageGate>` chứ không lồng bên trong
 * (xem src/shared/components/layout/request-time-marker.tsx).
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
