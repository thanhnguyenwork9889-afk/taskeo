"use client";

import { useUI } from "@/shared/components/layout/ui-context";
import { DueDate, PriorityBadge, StatusBadge } from "@/shared/components/ui/badges";
import { TaskCheckbox } from "@/shared/components/ui/task-checkbox";
import { TaskTitleLink } from "@/shared/components/ui/task-title-link";
import { STATUS_LABEL, TASK_STATUSES } from "@/shared/constants/labels";
import type { Task, TaskStatus } from "@/shared/types/types";
import { useWorkspaceActions } from "@/modules/workspace";
import { control, cx } from "@/shared/components/ui/styles";

interface TaskListRowProps {
  task: Task;
  subtitle?: string;
  /** Hiện ô chọn trạng thái thay cho badge (trang dự án). */
  editableStatus?: boolean;
}

export function TaskListRow({ task, subtitle, editableStatus = false }: TaskListRowProps) {
  const { today } = useUI();
  const actions = useWorkspaceActions();
  const done = task.status === "DONE";
  return (
    <li className="flex items-center gap-2 border-t border-[#EFECF4] px-1 py-2">
      <TaskCheckbox title={task.title} done={done} onToggle={() => void actions.toggleTaskDone(task.id)} />
      <div className="min-w-0 flex-1 py-1">
        <TaskTitleLink task={task} className="leading-6" />
        <div className="mt-1 flex flex-wrap items-center gap-3">
          {subtitle && <span className="text-xs text-muted">{subtitle}</span>}
          <PriorityBadge priority={task.priority} />
          <DueDate task={task} today={today} />
        </div>
      </div>
      {editableStatus ? (
        <select
          aria-label={`Trạng thái ${task.title}`}
          value={task.status}
          onChange={(event) => void actions.setTaskStatus(task.id, event.target.value as TaskStatus)}
          className={cx(control, "hidden max-w-36 bg-transparent px-2 text-xs text-muted md:block")}
        >
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      ) : (
        <span className="hidden md:block">
          <StatusBadge status={task.status} />
        </span>
      )}
    </li>
  );
}
