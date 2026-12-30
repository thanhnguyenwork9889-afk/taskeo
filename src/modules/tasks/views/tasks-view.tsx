"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { LayoutGrid, List, Plus } from "lucide-react";
import { internalLocation, searchWithout } from "@/shared/utils/google/drive-notice";
import { useUI } from "@/shared/components/layout/ui-context";
import { EMPTY_FILTERS, filterTasks, type TaskFilters } from "../services/task-filters";
import type { Task } from "@/shared/types";
import { compareTasks } from "@/shared/utils/tasks/task-order";
import { useWorkspace } from "@/modules/workspace";
import { control, cx, primaryButton } from "@/shared/components/ui/styles";
import { TASK_QUERY_PARAM, parseTaskParam, selectedTaskId } from "../services/task-param";
import { TaskDrawer } from "../components/drawer/task-drawer";
import { TaskFiltersBar } from "../components/list/task-filters-bar";
import { TaskKanban } from "../components/list/task-kanban";
import { TaskSpaceChips } from "../components/list/task-space-chips";
import { TaskTable } from "../components/list/task-table";

type View = "list" | "kanban";
const VIEWS: { id: View; label: string; icon: typeof List }[] = [
  { id: "kanban", label: "Kanban", icon: LayoutGrid },
  { id: "list", label: "Danh sách", icon: List },
];

/** `?due=overdue` (từ thông báo) đặt bộ lọc ban đầu; đổi URL thì tạo lại bộ lọc. */
export function TasksView() {
  const due = useSearchParams().get("due") === "overdue" ? "overdue" : "";
  return <TasksBoard key={due} initialDue={due} />;
}

/**
 * Đồng bộ `?task=<id>` với drawer chi tiết. Trả `paramId` (id cần mở, chỉ khi công việc đó có trong dữ liệu
 * đang hiển thị — ngược lại `null`, không phải lỗi) và `clearParam()` để xoá tham số khỏi URL.
 */
function useTaskParam(tasks: Task[]) {
  const params = useSearchParams();
  const pathname = usePathname();
  const values = params.getAll(TASK_QUERY_PARAM);
  const paramId = selectedTaskId(parseTaskParam(values), tasks);
  const target = internalLocation(pathname, searchWithout(params, TASK_QUERY_PARAM));
  const present = values.length > 0;

  // Ref để `clearParam` không đổi tham chiếu theo URL, nếu không mọi dòng của bảng vẽ lại.
  const latest = useRef({ present, target });
  useLayoutEffect(() => {
    latest.current = { present, target };
  }, [present, target]);
  const clearParam = useCallback(() => {
    if (latest.current.present) window.history.replaceState(null, "", latest.current.target);
  }, []);

  return { paramId, clearParam };
}

function TasksBoard({ initialDue }: { initialDue: TaskFilters["due"] }) {
  const { tasks, spaces, projects } = useWorkspace();
  const { query, today, openCreate } = useUI();
  const [view, setView] = useState<View>("kanban");
  const [filters, setFilters] = useState<TaskFilters>({ ...EMPTY_FILTERS, due: initialDue });
  const { paramId, clearParam } = useTaskParam(tasks);
  const [selectedId, setSelectedId] = useState<string | null>(paramId);
  const trigger = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const [syncedParamId, setSyncedParamId] = useState<string | null>(paramId);
  if (paramId !== syncedParamId) {
    setSyncedParamId(paramId);
    if (paramId !== null) setSelectedId(paramId);
  }

  const visible = useMemo(
    () => filterTasks(tasks, filters, { today, globalQuery: query, spaces, projects }).sort(compareTasks),
    [tasks, filters, today, query, spaces, projects],
  );
  const doneCount = useMemo(() => tasks.filter((t) => t.status === "DONE").length, [tasks]);
  const selected = tasks.find((t) => t.id === selectedId);

  const open = useCallback(
    (id: string) => {
      trigger.current = document.activeElement as HTMLElement | null;
      setSelectedId(id);
      clearParam();
    },
    [clearParam],
  );
  const close = () => {
    setSelectedId(null);
    const back = trigger.current?.isConnected ? trigger.current : heading.current;
    back?.focus();
    trigger.current = null;
    clearParam();
  };
  const [goneId, setGoneId] = useState<string | null>(null);
  if (selectedId !== null && !selected) {
    setSelectedId(null);
    setGoneId(selectedId);
  }
  const handledGoneId = useRef<string | null>(null);
  const onSelectedGone = useEffectEvent((id: string) => {
    if (handledGoneId.current === id) return;
    handledGoneId.current = id;
    trigger.current = null;
    if (document.activeElement === document.body) heading.current?.focus();
    clearParam();
  });
  useEffect(() => {
    if (goneId !== null) onSelectedGone(goneId);
  }, [goneId]);
  const create = () => openCreate({ kind: "task", spaceId: filters.spaceId || undefined, projectId: filters.projectId || undefined });
  const viewProps = { tasks: visible, spaces, projects, selectedId, onOpen: open, onCreate: create };

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            {/* `tabIndex={-1}`: không vào thứ tự Tab, chỉ để `close()` gọi `.focus()` được. */}
            <h1 ref={heading} tabIndex={-1} className="text-[32px] font-bold leading-tight tracking-tight">
              Công việc
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex rounded-lg border border-line bg-brand-soft p-1">
              {VIEWS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={view === item.id}
                  onClick={() => setView(item.id)}
                  className={cx(control, "flex items-center gap-2 px-3 text-sm", view === item.id ? "bg-white font-medium text-brand-ink shadow-sm" : "text-muted")}
                >
                  <item.icon className="h-4 w-4" aria-hidden />
                  {item.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={create} className={primaryButton}>
              <Plus className="h-4 w-4" aria-hidden />
              Công việc mới
            </button>
          </div>
        </div>

        <TaskSpaceChips spaces={spaces} value={filters.spaceId} onChange={(spaceId) => setFilters({ ...filters, spaceId, projectId: "" })} />

        <TaskFiltersBar filters={filters} onChange={setFilters} projects={projects} />

        <div className="flex items-center justify-between">
          <p className="text-sm text-muted">
            <strong className="font-semibold text-ink">{visible.length}</strong> / {tasks.length} công việc
            <span className="mx-2">·</span>
            {doneCount} đã hoàn thành
          </p>
          <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className={cx(control, "px-2 text-sm text-brand-ink")}>
            Xóa bộ lọc
          </button>
        </div>

        {view === "list" ? <TaskTable {...viewProps} /> : <TaskKanban {...viewProps} expandDone={filters.status === "DONE"} />}
      </div>
      {/* Ngoài `space-y-6`: margin của nó làm ngăn phủ kín màn hình bị hụt ở đáy. */}
      {selected && <TaskDrawer key={selected.id} task={selected} onClose={close} />}
    </>
  );
}
