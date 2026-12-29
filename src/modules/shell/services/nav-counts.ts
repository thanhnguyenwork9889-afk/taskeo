import type { ISODate, Task } from "@/shared/types";

/**
 * Số hiện cạnh mục điều hướng, khoá là `href`: Hôm nay = việc chưa xong tới hạn hoặc quá hạn, Công việc = mọi
 * việc chưa xong. Bằng 0 thì không có khoá.
 */
export function navCounts(tasks: readonly Pick<Task, "status" | "dueDate">[], today: ISODate): Partial<Record<string, number>> {
  const open = tasks.filter((task) => task.status !== "DONE");
  const due = open.filter((task) => task.dueDate !== null && task.dueDate <= today);
  return {
    ...(due.length > 0 && { "/": due.length }),
    ...(open.length > 0 && { "/tasks": open.length }),
  };
}
