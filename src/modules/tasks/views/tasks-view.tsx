"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { LayoutGrid, List, Plus } from "lucide-react";
import { internalLocation, searchWithout } from "@/shared/utils/drive-notice";
import { useUI } from "@/shared/components/layout/ui-context";
import { EMPTY_FILTERS, filterTasks, type TaskFilters } from "../services/task-filters";
import type { Task } from "@/shared/types/types";
import { APP_NAME } from "@/core/app";
import { useWorkspace } from "@/modules/workspace";
import { control, cx, primaryButton } from "@/shared/components/ui/styles";
import { discardTaskDrafts } from "../services/text-drafts";
import { TASK_QUERY_PARAM, parseTaskParam, selectedTaskId } from "../services/task-param";
import { TaskDrawer } from "../components/task-drawer";
import { TaskFiltersBar } from "../components/task-filters-bar";
import { TaskKanban } from "../components/task-kanban";
import { TaskTable } from "../components/task-table";

type View = "list" | "kanban";
const VIEWS: { id: View; label: string; icon: typeof List }[] = [
  { id: "list", label: "Danh sách", icon: List },
  { id: "kanban", label: "Kanban", icon: LayoutGrid },
];

/**
 * `?due=overdue` (từ thông báo) đặt bộ lọc ban đầu; đổi URL thì tạo lại bộ lọc.
 *
 * `?task=` **không** được đưa vào `key`: mỗi lần hộp thoại tìm kiếm mở một công việc,
 * `TasksBoard` sẽ remount và xoá sạch bộ lọc người dùng đang đặt. Tham số đó xử lý bằng
 * `useTaskParam` bên trong, không remount gì.
 */
export function TasksView() {
  const due = useSearchParams().get("due") === "overdue" ? "overdue" : "";
  return <TasksBoard key={due} initialDue={due} />;
}

/**
 * Đồng bộ `?task=<id>` (hộp thoại tìm kiếm Ctrl+K, T023) với drawer chi tiết.
 *
 * Trả `paramId` (id cần mở, chỉ khi công việc đó có trong dữ liệu đang hiển thị — ngược lại
 * `null`, không phải lỗi) và `clearParam()` để xoá tham số khỏi URL. Phải xoá khi đóng drawer:
 * để tham số lại thì chọn **đúng** công việc đó lần nữa từ hộp thoại sẽ không mở lại được
 * (URL không đổi → `paramId` không đổi → không có gì kích hoạt mở drawer).
 */
function useTaskParam(tasks: Task[]) {
  const params = useSearchParams();
  const pathname = usePathname();
  const values = params.getAll(TASK_QUERY_PARAM);
  const paramId = selectedTaskId(parseTaskParam(values), tasks);
  // `pathname` đi qua `internalLocation` (guard `isSafeInternalPath` của drive-notice.ts): cùng
  // một luật cho mọi URL nội bộ đưa vào router, không dựa vào việc Next đã chuẩn hoá đường dẫn.
  const target = internalLocation(pathname, searchWithout(params, TASK_QUERY_PARAM));
  const present = values.length > 0;

  return {
    paramId,
    clearParam: () => {
      // Không dùng `router.replace`: nó gọi server, mất mạng thì Next tải lại cả trang và mất chữ chưa lưu (T131 · TC43).
      if (present) window.history.replaceState(null, "", target);
    },
  };
}

function TasksBoard({ initialDue }: { initialDue: TaskFilters["due"] }) {
  const { tasks, spaces, projects } = useWorkspace();
  const { query, today, openCreate } = useUI();
  const [view, setView] = useState<View>("list");
  const [filters, setFilters] = useState<TaskFilters>({ ...EMPTY_FILTERS, due: initialDue });
  const { paramId, clearParam } = useTaskParam(tasks);
  // Vào trang sẵn có `?task=<id>` thì drawer mở ngay từ lượt render đầu.
  const [selectedId, setSelectedId] = useState<string | null>(paramId);
  const trigger = useRef<HTMLElement | null>(null);
  // Mốc trả focus khi không có phần tử kích hoạt: xem `close()`.
  const heading = useRef<HTMLHeadingElement>(null);

  // `?task=<id>` đổi → mở drawer công việc đó (mẫu "điều chỉnh state khi dữ liệu đổi" ngay trong
  // lúc render, không qua useEffect). Phải theo dõi cả lượt đổi về `null` (lúc `clearParam` xoá
  // tham số), nếu không chọn lại **đúng** công việc đó từ hộp thoại tìm kiếm sẽ không mở lại được.
  const [syncedParamId, setSyncedParamId] = useState<string | null>(paramId);
  if (paramId !== syncedParamId) {
    setSyncedParamId(paramId);
    if (paramId !== null) setSelectedId(paramId);
  }

  const visible = filterTasks(tasks, filters, { today, globalQuery: query, spaces, projects });
  const selected = tasks.find((t) => t.id === selectedId);

  const open = (id: string) => {
    trigger.current = document.activeElement as HTMLElement | null;
    setSelectedId(id);
    // Mở công việc khác bằng chuột: bỏ `?task=` cũ để URL không nói một việc mà drawer hiện việc khác.
    clearParam();
  };
  const close = () => {
    setSelectedId(null);
    // Drawer mở từ `?task=` (đường của hộp thoại tìm kiếm Ctrl+K) không có phần tử kích hoạt nào
    // trên trang này, và phần tử chụp được lúc mở bằng chuột có thể đã rời DOM (đổi bộ lọc, đổi
    // chế độ xem, công việc bị xoá). Cả hai trường hợp `focus()` rơi về `<body>` → trả focus về
    // tiêu đề trang, mốc ổn định đầu vùng nội dung (T023 · R8).
    const back = trigger.current?.isConnected ? trigger.current : heading.current;
    back?.focus();
    // Quên phần tử cũ: lượt mở sau có thể đến từ `?task=` (công việc khác), lúc đó trả focus về
    // hàng của công việc **trước** là sai chỗ. Gán trong handler, không gán lúc render.
    trigger.current = null;
    clearParam();
  };
  // Công việc đang mở biến mất khỏi dữ liệu (vừa xoá): đóng ngăn. Chạy sau khi hàng đã rời DOM; chỉ
  // lấy focus khi nó đã rơi về `<body>`, không giật khỏi chỗ người dùng đang đứng (T129 · lỗi 3).
  const [goneId, setGoneId] = useState<string | null>(null);
  if (selectedId !== null && !selected) {
    setSelectedId(null);
    setGoneId(selectedId);
  }
  // `<Activity>` (cacheComponents) chạy lại effect khi trang hiện lại: mỗi lần biến mất chỉ xử lý một lần.
  const handledGoneId = useRef<string | null>(null);
  const onSelectedGone = useEffectEvent((id: string) => {
    if (handledGoneId.current === id) return;
    handledGoneId.current = id;
    discardTaskDrafts(id);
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-xs text-muted">{APP_NAME} / Công việc</p>
          {/* `tabIndex={-1}`: không vào thứ tự Tab, chỉ để `close()` gọi `.focus()` được. */}
          <h1 ref={heading} tabIndex={-1} className="text-[28px] font-semibold tracking-tight">
            Công việc
          </h1>
          <p className="mt-2 text-sm text-muted">Từ ý tưởng đến hoàn thành, từng việc một.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border border-[#E6E3ED] bg-[#EEEDF4] p-1">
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

      <TaskFiltersBar filters={filters} onChange={setFilters} spaces={spaces} projects={projects} />

      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">
          <strong className="font-semibold text-ink">{visible.length}</strong> / {tasks.length} công việc
          <span className="mx-2">·</span>
          {tasks.filter((t) => t.status === "DONE").length} đã hoàn thành
        </p>
        <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className={cx(control, "px-2 text-sm text-brand-ink")}>
          Xóa bộ lọc
        </button>
      </div>

      <div className={cx("grid items-start gap-5", selected && "xl:grid-cols-[minmax(0,1fr)_360px]")}>
        <div className="min-w-0">{view === "list" ? <TaskTable {...viewProps} /> : <TaskKanban {...viewProps} />}</div>
        {selected && <TaskDrawer key={selected.id} task={selected} onClose={close} />}
      </div>
    </div>
  );
}
