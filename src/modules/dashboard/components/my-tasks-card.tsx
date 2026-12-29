"use client";

import { useId, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { matchesQuery, useUI } from "@/shared/components/layout/ui-context";
import { indexById } from "@/shared/utils/collections";
import type { Task } from "@/shared/types";
import { useQuickAdd, useWorkspace, useWorkspaceActions } from "@/modules/workspace";
import { useFollowTaskFocus } from "../hooks/use-follow-task-focus";
import { groupTasks } from "../services/tasks/task-groups";
import { TaskGroupList, type TaskPlace } from "./task-group-list";

export function MyTasksCard() {
  const { tasks, spaces, projects } = useWorkspace();
  const { query, today } = useUI();
  const quickAdd = useQuickAdd<"quick">();
  const errorId = useId();
  const quickError = quickAdd.error("quick");
  const actions = useWorkspaceActions();
  const [pinned, setPinned] = useState<ReadonlySet<string>>(new Set<string>());
  const pin = (id: string) => setPinned((current) => new Set(current).add(id));

  const projectById = indexById(projects);
  const spaceById = indexById(spaces);
  const placeOf = (task: Task): TaskPlace => ({
    name: projectById.get(task.projectId ?? "")?.name ?? "Không gắn dự án",
    color: spaceById.get(task.spaceId ?? "")?.color,
  });
  const groups = groupTasks(
    tasks.filter((t) => matchesQuery(query, t.title, placeOf(t).name)),
    today,
  );
  const empty = Object.values(groups).every((group) => group.length === 0);

  const { root, follow } = useFollowTaskFocus(groups);
  const toggle = (id: string) => {
    follow(id);
    pin(id);
    void actions.toggleTaskDone(id);
  };

  const addQuick = async (event: FormEvent) => {
    event.preventDefault();
    await quickAdd.submit("quick", async (title) => {
      const result = await actions.createTask({ title, spaceId: spaces[0]?.id ?? null, dueDate: today });
      if (result.ok) pin(result.data.id);
      return result;
    });
  };

  return (
    <section ref={root} aria-label="Việc cần làm" className="flex min-w-0 flex-col gap-6">
      <TaskGroupList groups={groups} today={today} pinned={pinned} placeOf={placeOf} onToggle={toggle} />
      {empty && <p className="py-8 text-center text-sm text-muted">Không có công việc phù hợp.</p>}
      <div>
        <form onSubmit={(event) => void addQuick(event)} aria-busy={quickAdd.adding !== null} className="flex items-center gap-2 border-y border-line px-3 py-2">
          <Plus className="h-4 w-4 shrink-0 text-brand" aria-hidden />
          <input
            aria-label="Thêm nhanh công việc mới, nhấn Enter để lưu"
            aria-invalid={Boolean(quickError)}
            aria-describedby={quickError ? errorId : undefined}
            value={quickAdd.draft("quick")}
            readOnly={quickAdd.adding !== null}
            onChange={(event) => quickAdd.edit("quick", event.target.value)}
            placeholder="Thêm nhanh công việc mới..."
            className="min-h-11 w-full min-w-0 rounded bg-transparent text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand"
          />
        </form>
        {quickError && (
          <p id={errorId} role="alert" className="px-3 pt-2 text-sm text-red-700">
            {quickError}
          </p>
        )}
      </div>
    </section>
  );
}
