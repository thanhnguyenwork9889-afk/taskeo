import { addDays, isOverdue, toISODate } from "@/shared/utils/dates";
import type { Activity, ISODate, Task } from "@/shared/types";

const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export interface DailyCount {
  date: ISODate;
  label: string;
  count: number;
}

/**
 * Độ dài mặc định (số ngày, tính cả hôm nay) của cửa sổ `completionsByDay`. Bên gọi cần dựng lại cùng cửa sổ
 * đó — vd.
 */
export const COMPLETION_HISTORY_DAYS = 7;

/** Ngày đầu cửa sổ mà `completionsByDay(..., today, days)` vẽ (cửa sổ gồm cả hôm nay). */
export function completionWindowStart(today: ISODate, days = COMPLETION_HISTORY_DAYS): ISODate {
  return addDays(today, -(days - 1));
}

/** Số công việc hoàn thành mỗi ngày trong `days` ngày gần nhất (tính cả hôm nay). */
export function completionsByDay(
  activities: Activity[],
  tasks: Task[],
  today: ISODate,
  days = COMPLETION_HISTORY_DAYS,
): DailyCount[] {
  const doneIds = new Set(tasks.filter((t) => t.status === "DONE").map((t) => t.id));
  return completionsByDayFromDoneIds(activities, doneIds, today, days);
}

/** Việc có hoạt động `task_done` mà không nằm trong tập (đã mở lại) bị bỏ. */
export function completionsByDayFromDoneIds(
  activities: Activity[],
  doneIds: ReadonlySet<string>,
  today: ISODate,
  days = COMPLETION_HISTORY_DAYS,
): DailyCount[] {
  const seen = new Set<string>();
  const counts = new Map<ISODate, number>();
  for (const entry of activities) {
    if (entry.type !== "task_done") continue;
    if (entry.entityId && !doneIds.has(entry.entityId)) continue;
    const day = toISODate(new Date(entry.createdAt));
    if (entry.entityId) {
      const key = `${day}:${entry.entityId}`;
      if (seen.has(key)) continue;
      seen.add(key);
    }
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return Array.from({ length: days }, (_, index) => {
    const date = addDays(today, index - (days - 1));
    const [year, month, day] = date.split("-").map(Number);
    const label = date === today ? "Nay" : WEEKDAY[new Date(year, month - 1, day).getDay()];
    return { date, label, count: counts.get(date) ?? 0 };
  });
}

export interface TaskSummary {
  total: number;
  done: number;
  todo: number;
  inProgress: number;
  overdue: number;
  percent: number;
}

export function summarizeTasks(tasks: readonly Task[], today: ISODate): TaskSummary {
  const counts = { total: tasks.length, done: 0, todo: 0, inProgress: 0, overdue: 0 };
  for (const task of tasks) {
    if (task.status === "DONE") counts.done += 1;
    else if (task.status === "TODO") counts.todo += 1;
    else if (task.status === "IN_PROGRESS") counts.inProgress += 1;
    if (isOverdue(task, today)) counts.overdue += 1;
  }
  return summaryFromCounts(counts);
}

export function summaryFromCounts(counts: Omit<TaskSummary, "percent">): TaskSummary {
  const { total, done, todo, inProgress, overdue } = counts;
  return { total, done, todo, inProgress, overdue, percent: total ? Math.round((done / total) * 100) : 0 };
}
