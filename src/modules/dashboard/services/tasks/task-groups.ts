import { toISODate } from "@/shared/utils/dates/dates";
import { isoDaysBetween } from "@/shared/utils/dates/calendar-window";
import { compareTasks } from "@/shared/utils/tasks/task-order";
import type { ISODate, Task } from "@/shared/types";

// Nhóm công việc cho trang Hôm nay.

export interface TaskGroups {
  overdue: Task[];
  today: Task[];
  upcoming: Task[];
  /** Chưa đặt hạn. */
  undated: Task[];
}

/** Việc xong chỉ ở lại trong ngày hoàn thành, để còn bỏ tick được. */
function isShown(task: Task, today: ISODate): boolean {
  if (task.status !== "DONE") return true;
  return task.completedAt !== null && toISODate(new Date(task.completedAt)) === today;
}

function groupOf(task: Task, today: ISODate): keyof TaskGroups {
  if (task.dueDate === null) return "undated";
  if (task.dueDate > today) return "upcoming";
  return task.dueDate < today && task.status !== "DONE" ? "overdue" : "today";
}

export function groupTasks(tasks: readonly Task[], today: ISODate): TaskGroups {
  const groups: TaskGroups = { overdue: [], today: [], upcoming: [], undated: [] };
  // `compareTasks` đẩy việc đã xong xuống cuối nhóm.
  for (const task of tasks.filter((t) => isShown(t, today)).sort(compareTasks)) {
    groups[groupOf(task, today)].push(task);
  }
  return groups;
}

export function lateDays(dueDate: ISODate, today: ISODate): number {
  return isoDaysBetween(dueDate, today);
}
