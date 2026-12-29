"use client";

import { Suspense } from "react";
import { Plus } from "lucide-react";
import { useWorkspace } from "@/modules/workspace";
import { useUI } from "@/shared/components/layout/ui-context";
import { Logo } from "@/shared/components/ui/logo";
import { control, cx } from "@/shared/components/ui/styles";
import { useMinuteNow } from "../hooks/use-minute-now";
import { useKnownTodayEvents } from "../hooks/use-today-calendar";
import { heroDateLabel, todaySummary } from "../services/hero/today-summary";
import { groupTasks } from "../services/tasks/task-groups";
import { remainingEvents } from "../services/today-calendar/today-timeline";
import { TodayCalendar } from "./today-calendar/today-calendar";

function useOpenTaskCount(): number {
  const { tasks } = useWorkspace();
  const { today } = useUI();
  const groups = groupTasks(tasks, today);
  return [...groups.overdue, ...groups.today].filter((task) => task.status !== "DONE").length;
}

function Summary() {
  const open = useOpenTaskCount();
  const events = useKnownTodayEvents();
  const now = useMinuteNow();
  return <>{todaySummary(open, events && remainingEvents(events, now).length)}</>;
}

function TaskOnlySummary() {
  return <>{todaySummary(useOpenTaskCount(), null)}</>;
}

/** Đầu trang Hôm nay: ngày, tóm tắt, nút thêm việc và lịch trong ngày. */
export function Hero() {
  const { now, openCreate } = useUI();
  return (
    <section className="min-w-0 rounded-xl bg-sunrise p-5 text-ink md:p-8">
      <header className="mb-5 flex flex-wrap items-end gap-x-7 gap-y-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight md:text-[40px] md:leading-tight">{heroDateLabel(now)}</h1>
          <p className="mt-1.5 text-[15px] font-medium md:text-[17px]">
            <Suspense fallback={<TaskOnlySummary />}>
              <Summary />
            </Suspense>
          </p>
        </div>
        <Logo className="hidden h-24 w-24 shrink-0 lg:block" />
        {/* Điện thoại đã có nút thêm ở thanh điều hướng. */}
        <button
          type="button"
          onClick={() => openCreate({ kind: "task" })}
          className={cx(control, "hidden min-h-12 items-center gap-2 self-center bg-ink px-5 text-[15px] font-semibold text-white hover:brightness-125 md:inline-flex")}
        >
          <Plus className="h-4 w-4" aria-hidden />
          Thêm việc
        </button>
      </header>
      <TodayCalendar />
    </section>
  );
}
