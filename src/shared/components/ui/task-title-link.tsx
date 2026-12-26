import Link from "next/link";
import { taskHref } from "@/shared/constants/task-query-param";
import type { Task } from "@/shared/types/types";
import { cx } from "./styles";

/** Tên công việc ở danh sách ngoài trang Công việc; bấm vào mở chi tiết ở `/tasks?task=<id>` (T132). */
export function TaskTitleLink({ task, className }: { task: Pick<Task, "id" | "title" | "status">; className?: string }) {
  return (
    <Link
      href={taskHref(task.id)}
      className={cx(
        "block rounded text-sm hover:text-brand-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
        task.status === "DONE" ? "text-muted line-through" : "font-medium",
        className,
      )}
    >
      {task.title}
    </Link>
  );
}
