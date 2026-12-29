"use client";

import type { DragEvent } from "react";
import { DueDate, PriorityBadge } from "@/shared/components/ui/badges";
import type { ISODate, Task } from "@/shared/types";
import { control, cx } from "@/shared/components/ui/styles";

export const DRAG_TYPE = "text/plain";

interface TaskKanbanCardProps {
  task: Task;
  projectName: string | undefined;
  spaceColor: string | undefined;
  today: ISODate;
  selected: boolean;
  onOpen: (id: string) => void;
  onDragEnd: () => void;
}

/** Cả thẻ bấm được nhờ `after:inset-0` của nút tiêu đề; `article` giữ việc kéo thả. */
export function TaskKanbanCard({ task, projectName, spaceColor, today, selected, onOpen, onDragEnd }: TaskKanbanCardProps) {
  const dragStart = (event: DragEvent) => {
    event.dataTransfer.setData(DRAG_TYPE, task.id);
    event.dataTransfer.effectAllowed = "move";
  };
  return (
    <article
      draggable
      onDragStart={dragStart}
      onDragEnd={onDragEnd}
      className={cx(
        "relative flex min-w-0 cursor-grab flex-col gap-2 rounded-xl border p-3.5 focus-within:ring-2 focus-within:ring-brand",
        selected ? "border-ink bg-accent-soft" : "border-line bg-white",
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onOpen(task.id)}
        className={cx(control, "w-full text-left text-sm font-medium leading-6 after:absolute after:inset-0", task.status === "DONE" && "text-muted line-through")}
      >
        {task.title}
      </button>
      <p className="flex min-w-0 items-center gap-2 text-xs text-muted">
        <span className="h-2 w-2 shrink-0 rounded-sm bg-line-strong" style={{ background: spaceColor }} aria-hidden />
        <span className="truncate">{projectName ?? "Không gắn dự án"}</span>
      </p>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <DueDate task={task} today={today} />
        <PriorityBadge priority={task.priority} />
      </div>
    </article>
  );
}
