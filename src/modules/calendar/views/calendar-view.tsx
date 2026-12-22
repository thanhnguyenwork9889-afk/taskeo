"use client";

import { Suspense } from "react";
import { useUI } from "@/shared/components/layout/ui-context";
import type { CalendarWindowRange } from "@/shared/utils/calendar-window";
import type { ISODate } from "@/shared/types/types";
import { TaskListRow } from "@/modules/tasks";
import { APP_NAME } from "@/core/app";
import { CALENDAR_TRUNCATED_NOTE } from "@/shared/constants/labels";
import { useWorkspace } from "@/modules/workspace";
import { card, cx } from "@/shared/components/ui/styles";
import { calendarPageTitle } from "../services/calendar-params";
import { CalendarEmptyNote, CalendarGridSkeleton, CalendarPageConnectPrompt, CalendarRangeError } from "../components/calendar-states";
import { CalendarToolbar } from "../components/calendar-toolbar";
import { DayView } from "../components/day-view";
import { MonthGrid } from "../components/month-grid";
import { WeekGrid, type CalendarGridProps } from "../components/week-grid";
import { useCalendarEvents, useCalendarWindow, type CalendarWindowParams } from "../hooks/use-calendar-events";

// Trang Lịch làm việc (T021): lưới tuần / tháng từ Google Calendar + khối "Hạn chót hôm nay".
//
// Tiêu đề và thanh điều hướng nằm **ngoài** `<Suspense>` (chúng chỉ cần URL + `useUI()`), chỉ
// phần lưới chờ phiên đăng nhập — nhờ vậy đổi cửa sổ không làm cả trang nháy.

/** "2026-11-10" → "10/11/2026". Cắt chuỗi chứ không qua `formatFullDate` (Intl không đệm 0). */
function formatWindowDate(date: ISODate): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}

/**
 * Dòng phụ dưới `<h1>`: **cửa sổ thật** đang vẽ, lấy từ `window.from` / `window.to` chứ không từ
 * tiêu đề. Cần dòng này vì tiêu đề không đọc đồng hồ (quyết định D5): khi URL chưa có `?date=`,
 * `<h1>` chỉ nói "Lịch tuần này" còn người dùng vẫn phải thấy chính xác là tuần nào. Ở cách xem
 * tháng, cửa sổ là trọn 42 ô nên hai đầu gồm cả ngày tràn của tháng trước / sau.
 */
function windowRangeLabel(window: CalendarWindowRange): string {
  return `Đang xem ${formatWindowDate(window.from)} – ${formatWindowDate(window.to)}`;
}

export function CalendarView() {
  const params = useCalendarWindow();
  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 text-xs text-muted">{APP_NAME} / Lịch làm việc</p>
        <h1 className="text-[28px] font-semibold tracking-tight">{calendarPageTitle(params)}</h1>
        <p className="mt-2 text-sm text-muted">{windowRangeLabel(params.window)}</p>
      </div>
      <CalendarToolbar {...params} />
      <Suspense fallback={<CalendarGridSkeleton view={params.view} />}>
        <CalendarBody params={params} />
      </Suspense>
      <DueTodayCard />
    </div>
  );
}

/** Lưới của cách xem đang chọn; ba cách xem nhận cùng props (ngày: một ô, tuần: 7, tháng: 42). */
function CalendarGrid({ view, cells, byDay }: CalendarGridProps & Pick<CalendarWindowParams, "view">) {
  if (view === "day") return <DayView cells={cells} byDay={byDay} />;
  if (view === "month") return <MonthGrid cells={cells} byDay={byDay} />;
  return <WeekGrid cells={cells} byDay={byDay} />;
}

/**
 * Phần lưới: gọi `useCalendarEvents` (dùng `useViewer()`) nên nằm trong `<Suspense>` của
 * `CalendarView`. Chế độ demo vẽ dữ liệu mẫu + dòng chân nói rõ chưa kết nối; cửa sổ trống vẫn
 * vẽ lưới, chỉ thêm một dòng chữ (cách xem ngày: `DayView` tự có câu này trong thẻ).
 */
function CalendarBody({ params }: { params: CalendarWindowParams }) {
  const { state, cells, byDay, truncated, error, retry, retrying } = useCalendarEvents(params);
  if (state === "connect") return <CalendarPageConnectPrompt />;
  if (state === "loading") return <CalendarGridSkeleton view={params.view} />;
  if (state === "error") return <CalendarRangeError error={error} onRetry={retry} retrying={retrying} />;
  return (
    <div className="space-y-3">
      <CalendarGrid view={params.view} cells={cells} byDay={byDay} />
      {state === "demo" && <p className="text-xs text-muted">Dữ liệu mẫu · Chưa kết nối Google Calendar</p>}
      {state === "empty" && params.view !== "day" && <CalendarEmptyNote view={params.view} />}
      {truncated && <p className="text-xs text-muted">{CALENDAR_TRUNCATED_NOTE}</p>}
    </div>
  );
}

/** Công việc đến hạn hôm nay (dữ liệu store, không liên quan Google Calendar) — giữ như trước T021. */
function DueTodayCard() {
  const { tasks, projects } = useWorkspace();
  const { today } = useUI();
  const dueToday = tasks.filter((t) => t.dueDate === today);
  return (
    <section className={cx(card, "p-5")}>
      <h2 className="mb-3 text-lg font-semibold">Hạn chót hôm nay</h2>
      <ul>
        {dueToday.map((task) => (
          <TaskListRow key={task.id} task={task} subtitle={projects.find((p) => p.id === task.projectId)?.name} />
        ))}
      </ul>
      {!dueToday.length && <p className="py-10 text-center text-sm text-muted">Không có công việc đến hạn hôm nay.</p>}
    </section>
  );
}
