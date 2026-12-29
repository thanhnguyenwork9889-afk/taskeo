"use client";

import { useMemo, useState, type DragEvent, type ReactNode } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { useUI } from "@/shared/components/layout/ui-context";
import { StatusBadge } from "@/shared/components/ui/badges";
import { STATUS_LABEL, TASK_STATUSES } from "@/shared/constants/labels";
import type { Task, TaskStatus } from "@/shared/types";
import { groupBy, indexById } from "@/shared/utils/collections";
import { useWorkspaceActions } from "@/modules/workspace";
import { control, cx } from "@/shared/components/ui/styles";
import type { TaskViewProps } from "./task-table";
import { DRAG_TYPE, TaskKanbanCard } from "./task-kanban-card";

const OPEN_STATUSES = TASK_STATUSES.filter((status) => status !== "DONE");

/** `expandDone`: bộ lọc đang chọn "Xong". Mỗi lần giá trị này đổi thì cột Xong mở / gấp theo. */
function useDoneExpanded(expandDone: boolean) {
  const [expanded, setExpanded] = useState(expandDone);
  const [synced, setSynced] = useState(expandDone);
  if (synced !== expandDone) {
    setSynced(expandDone);
    setExpanded(expandDone);
  }
  return { expanded, toggle: () => setExpanded((current) => !current) };
}

function useColumnDrop(tasks: Task[]) {
  const actions = useWorkspaceActions();
  const [dropTarget, setDropTarget] = useState<TaskStatus | null>(null);
  const reset = () => setDropTarget(null);
  const handlers = (status: TaskStatus) => ({
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setDropTarget(status);
    },
    onDragLeave: reset,
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      const id = event.dataTransfer.getData(DRAG_TYPE);
      if (tasks.some((t) => t.id === id)) void actions.setTaskStatus(id, status);
      reset();
    },
  });
  return { dropTarget, reset, handlers };
}

interface ColumnProps {
  count: number;
  highlighted: boolean;
  handlers: ReturnType<ReturnType<typeof useColumnDrop>["handlers"]>;
  children: ReactNode;
}

interface DoneStripProps extends ColumnProps {
  expanded: boolean;
  onToggle: () => void;
}

function OpenColumn({ status, count, highlighted, handlers, onCreate, children }: ColumnProps & { status: TaskStatus; onCreate: () => void }) {
  return (
    <section
      aria-label={`Cột ${STATUS_LABEL[status]}`}
      {...handlers}
      className={cx("flex min-h-72 min-w-0 flex-col gap-3 rounded-xl p-1", highlighted && "bg-accent-soft")}
    >
      <h2 className="flex items-center justify-between gap-2 border-b-2 border-line-strong pb-2">
        <StatusBadge status={status} />
        <span className="text-sm tabular-nums text-muted">{count}</span>
      </h2>
      {children}
      {!count && <p className="text-sm leading-6 text-muted">Không có việc nào ở đây.</p>}
      <button type="button" onClick={onCreate} className={cx(control, "flex w-full items-center gap-2 px-2 text-sm text-muted")}>
        <Plus className="h-4 w-4" aria-hidden />
        Thêm công việc
      </button>
    </section>
  );
}

function DoneStrip({ count, expanded, onToggle, highlighted, handlers, children }: DoneStripProps) {
  return (
    <section
      aria-label={`Cột ${STATUS_LABEL.DONE}`}
      {...handlers}
      className={cx("mt-5 min-w-0 rounded-xl border border-dashed p-2", highlighted ? "border-brand bg-accent-soft" : "border-line-strong")}
    >
      <h2>
        <button type="button" onClick={onToggle} aria-expanded={expanded} className={cx(control, "flex w-full items-center gap-2 px-2 text-sm font-semibold text-brand-ink")}>
          <ChevronDown className={cx("h-4 w-4 transition-transform", !expanded && "-rotate-90")} aria-hidden />
          {expanded ? `Gấp ${count} việc đã xong` : `Mở ${count} việc đã xong`}
        </button>
      </h2>
      {expanded && <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,180px),1fr))] gap-3 p-2">{children}</div>}
    </section>
  );
}

export function TaskKanban({ tasks, spaces, projects, selectedId, onOpen, onCreate, expandDone = false }: TaskViewProps & { expandDone?: boolean }) {
  const { today } = useUI();
  const { dropTarget, reset, handlers } = useColumnDrop(tasks);
  const done = useDoneExpanded(expandDone);
  const tasksByStatus = useMemo(() => groupBy(tasks, (task) => task.status), [tasks]);
  const projectById = useMemo(() => indexById(projects), [projects]);
  const spaceById = useMemo(() => indexById(spaces), [spaces]);
  const doneTasks = tasksByStatus.get("DONE") ?? [];

  const card = (task: Task) => (
    <TaskKanbanCard
      key={task.id}
      task={task}
      projectName={projectById.get(task.projectId ?? "")?.name}
      spaceColor={spaceById.get(task.spaceId ?? "")?.color}
      today={today}
      selected={selectedId === task.id}
      onOpen={onOpen}
      onDragEnd={reset}
    />
  );

  return (
    <>
      <p className="mb-3 text-xs text-muted">Kéo thả để chuyển trạng thái, hoặc mở thẻ để đổi trạng thái bằng bàn phím.</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] items-start gap-5">
        {OPEN_STATUSES.map((status) => {
          const column = tasksByStatus.get(status) ?? [];
          return (
            <OpenColumn key={status} status={status} count={column.length} highlighted={dropTarget === status} handlers={handlers(status)} onCreate={onCreate}>
              {column.map(card)}
            </OpenColumn>
          );
        })}
      </div>
      <DoneStrip count={doneTasks.length} expanded={done.expanded} onToggle={done.toggle} highlighted={dropTarget === "DONE"} handlers={handlers("DONE")}>
        {doneTasks.map(card)}
      </DoneStrip>
    </>
  );
}
