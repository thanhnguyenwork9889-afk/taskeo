"use client";

import { useState } from "react";
import { ChevronRight, Trash2 } from "lucide-react";
import { SlideOver } from "@/shared/components/ui/slide-over";
import { STATUS_LABEL, STATUS_STYLE, TASK_STATUSES } from "@/shared/constants/labels";
import { taskUpdateMessage } from "@/shared/utils/tasks/task-update-message";
import type { Task, TaskStatus } from "@/shared/types";
import { TASK_DESCRIPTION_MAX, TASK_TITLE_MAX } from "@/shared/schemas";
import { type TaskChanges, useWorkspace, useWorkspaceActions, useWorkspaceCapabilities, type WorkspaceActions } from "@/modules/workspace";
import { control, cx, field, inlineField } from "@/shared/components/ui/styles";
import { taskDraftKey } from "../../services/text/text-drafts";
import { AutoSaveText } from "./auto-save-text";
import { LinkedFiles } from "./linked-files";
import { TaskActivityList } from "./task-activity-list";
import { DetailGroup, TaskAttributes } from "./task-attributes";
import { TaskDeleteDialog } from "./task-delete-dialog";
import { TaskFilesSection } from "./task-files-section";
import { TaskSideTabs } from "./task-side-tabs";

interface TaskDrawerProps {
  task: Task;
  onClose: () => void;
}

/**
 * Chi tiết công việc, bố cục như trang work package của OpenProject: tên + trạng thái ở trên, mô tả và thuộc tính
 * bên trái, hoạt động / tài liệu bên phải. Nơi dùng đặt `key` theo id công việc.
 */
export function TaskDrawer({ task, onClose }: TaskDrawerProps) {
  const actions = useWorkspaceActions();
  const [deleting, setDeleting] = useState(false);

  const update = (changes: TaskChanges, message: string) => actions.updateTask(task.id, changes, message);
  const save = async (changes: TaskChanges, message: string) => (await update(changes, message)).ok;

  return (
    <>
      {/* `key`: đổi công việc thì mọi ô đang gõ / đang gửi bên trong làm lại từ đầu. */}
      <SlideOver
        key={task.id}
        label="Chi tiết công việc"
        closeLabel="Đóng chi tiết"
        onClose={onClose}
        header={<TaskBreadcrumb task={task} />}
        footer={<TaskFooter onDelete={() => setDeleting(true)} />}
      >
        <TaskHeader task={task} update={update} />
        <div className="lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-7 px-5 py-6 md:px-8 lg:overflow-y-auto">
            <DetailGroup title="Mô tả">
              <AutoSaveText
                draftKey={taskDraftKey("description", task.id)}
                label="Mô tả"
                inputClassName={cx(field, "mt-3 min-h-36 py-3 leading-6")}
                value={task.description}
                maxLength={TASK_DESCRIPTION_MAX}
                multiline
                placeholder="Thêm ghi chú, ý tưởng hoặc yêu cầu..."
                save={(description) => update({ description }, taskUpdateMessage({ description }))}
              />
            </DetailGroup>
            <TaskAttributes task={task} save={save} />
          </div>
          <div className="border-t border-line lg:flex lg:min-h-0 lg:flex-col lg:border-l lg:border-t-0">
            <TaskSidePanel task={task} save={save} />
          </div>
        </div>
      </SlideOver>
      {/* Ngoài ngăn: ngăn là một stacking context, hộp thoại bên trong sẽ bị thông báo và lớp khác đè lên. */}
      {deleting && <TaskDeleteDialog task={task} onClose={() => setDeleting(false)} />}
    </>
  );
}

type UpdateTask = (changes: TaskChanges, message: string) => ReturnType<WorkspaceActions["updateTask"]>;

function TaskHeader({ task, update }: { task: Task; update: UpdateTask }) {
  const actions = useWorkspaceActions();
  return (
    <div className="shrink-0 border-b border-line px-5 py-4 md:px-8">
      <AutoSaveText
        draftKey={taskDraftKey("title", task.id)}
        label="Tên công việc"
        inputClassName={cx(inlineField, "-ml-3 max-h-40 py-1.5 text-2xl font-bold leading-8 tracking-tight")}
        value={task.title}
        maxLength={TASK_TITLE_MAX}
        required
        save={(title) => update({ title }, taskUpdateMessage({ title }))}
      />
      <select
        aria-label="Trạng thái"
        value={task.status}
        onChange={(event) => void actions.setTaskStatus(task.id, event.target.value as TaskStatus)}
        className={cx(control, "mt-2 px-3 text-sm font-semibold", STATUS_STYLE[task.status])}
      >
        {TASK_STATUSES.map((s) => (
          <option key={s} value={s} className="bg-white text-ink">
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
    </div>
  );
}

function TaskSidePanel({ task, save }: { task: Task; save: (changes: TaskChanges, message: string) => Promise<boolean> }) {
  const { files, activities } = useWorkspace();
  const capabilities = useWorkspaceCapabilities();
  const log = activities.filter((a) => a.entityId === task.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tabs = [
    { id: "activity", label: "Hoạt động", count: log.length, content: <TaskActivityList log={log} /> },
    {
      id: "files",
      label: "Tài liệu",
      count: task.linkedFileIds.length,
      content: capabilities.taskFileLinks ? (
        <LinkedFiles task={task} files={files} save={(changes, message) => void save(changes, message)} />
      ) : (
        <TaskFilesSection task={task} />
      ),
    },
  ];
  return <TaskSideTabs label="Hoạt động và tài liệu" tabs={tabs} />;
}

function TaskFooter({ onDelete }: { onDelete: () => void }) {
  return (
    <>
      <button type="button" onClick={onDelete} className={cx(control, "flex items-center gap-2 text-sm font-medium text-red-700")}>
        <Trash2 className="h-4 w-4" aria-hidden />
        Xoá công việc
      </button>
      <p className="text-xs text-muted">
        Tự động lưu<span className="hidden md:inline"> · Nhấn Esc để đóng</span>
      </p>
    </>
  );
}

function TaskBreadcrumb({ task }: { task: Task }) {
  const { projects, spaces } = useWorkspace();
  const space = spaces.find((s) => s.id === task.spaceId);
  const project = projects.find((p) => p.id === task.projectId);
  return (
    <p className="flex min-w-0 items-center gap-2 text-sm text-muted">
      <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-line-strong" style={{ background: space?.color }} aria-hidden />
      <span className="truncate">{space?.name ?? "Công việc"}</span>
      {project && (
        <>
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{project.name}</span>
        </>
      )}
    </p>
  );
}
