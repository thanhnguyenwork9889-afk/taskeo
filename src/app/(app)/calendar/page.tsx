import type { Metadata } from "next";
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
 * là cố ý. Marker khai điều đó nằm ở src/app/(app)/layout.tsx chứ không nằm ở đây — xem giải
 * thích trong file đó (đặt marker trong trang này thì lúc prerender Next không bao giờ thấy).
 */
export async function generateMetadata({ searchParams }: PageProps<"/calendar">): Promise<Metadata> {
  const params = await searchParams;
  const view = parseCalendarViewParam(params.view);
  const date = parseCalendarDateParam(params.date);
  return { title: calendarPageTitle({ view, date }) };
}

export default function CalendarPage() {
  return <CalendarView />;
}
