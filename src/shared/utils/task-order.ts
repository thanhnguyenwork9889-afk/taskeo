import { PRIORITIES } from "@/shared/constants/labels";
import type { Task } from "@/shared/types/types";

type OrderedTask = Pick<Task, "status" | "dueDate" | "priority" | "completedAt">;

/** Sau mọi ngày hợp lệ: việc không có hạn đứng cuối. */
const NO_DUE_DATE = "9999";

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * Thứ tự công việc (T132), dùng cho `Array.sort` / `toSorted`: việc chưa xong trước, hạn gần nhất trước (không hạn
 * cuối), cùng hạn thì ưu tiên cao trước. Việc đã xong: vừa xong gần đây nhất trước. Bằng nhau trả 0 nên giữ thứ tự cũ.
 */
export function compareTasks(a: OrderedTask, b: OrderedTask): number {
  const aDone = a.status === "DONE";
  const bDone = b.status === "DONE";
  if (aDone !== bDone) return aDone ? 1 : -1;
  if (aDone) return compareText(b.completedAt ?? "", a.completedAt ?? "");
  return (
    compareText(a.dueDate ?? NO_DUE_DATE, b.dueDate ?? NO_DUE_DATE) || PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority)
  );
}
