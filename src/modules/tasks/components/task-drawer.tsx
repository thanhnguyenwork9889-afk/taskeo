"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2, X } from "lucide-react";
import { useUI } from "@/shared/components/layout/ui-context";
import { DateDraftInput } from "@/shared/components/ui/date-draft-input";
import { DocIcon } from "@/shared/components/ui/doc-icon";
import { formatDateTime } from "@/shared/utils/dates";
import { PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, TASK_STATUSES } from "@/shared/constants/labels";
import { taskFileLinkMessage, taskFileUnlinkMessage, taskUpdateMessage } from "@/shared/utils/task-update-message";
import type { Priority, Task, TaskStatus, WorkspaceFile } from "@/shared/types/types";
import { TASK_DESCRIPTION_MAX, TASK_TITLE_MAX } from "@/shared/schemas/validation";
import { type TaskChanges, useWorkspace, useWorkspaceActions, useWorkspaceCapabilities } from "@/modules/workspace";
import { card, control, cx, field } from "@/shared/components/ui/styles";
import { taskDraftKey } from "../services/text-drafts";
import { AutoSaveText } from "./auto-save-text";
import { TaskCalendarSection } from "./task-calendar-section";
import { TaskDeleteDialog } from "./task-delete-dialog";
import { TaskFilesSection } from "./task-files-section";

interface TaskDrawerProps {
  task: Task;
  onClose: () => void;
}

export function TaskDrawer({ task, onClose }: TaskDrawerProps) {
  const { projects, spaces, files, activities } = useWorkspace();
  const actions = useWorkspaceActions();
  const capabilities = useWorkspaceCapabilities();
  const panel = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    panel.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Có hộp thoại đang mở thì Esc thuộc về hộp thoại đó.
      if (document.querySelector('[aria-modal="true"]')) return;
      // Blur trước để onBlur của ô đang sửa kịp lưu thay đổi.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [task.id]);

  const update = (changes: TaskChanges, message: string) => actions.updateTask(task.id, changes, message);
  const save = (changes: TaskChanges, message: string) => void update(changes, message);
  const saveAndCheck = async (changes: TaskChanges, message: string) => (await update(changes, message)).ok;
  const log = activities.filter((a) => a.entityId === task.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <>
      <aside ref={panel} aria-label="Chi tiết công việc" className={cx(card, "sticky top-5 max-h-[85vh] overflow-y-auto border-[#DDD5ED] shadow-sm")}>
        <div className="flex items-center justify-between border-b border-[#EEEBF4] px-5 py-2">
          <span className="text-sm font-medium text-muted">Chi tiết công việc</span>
          <button type="button" aria-label="Đóng chi tiết" onClick={onClose} className={cx(control, "flex w-11 items-center justify-center")}>
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <div className="space-y-5 p-5">
          <AutoSaveText
            key={taskDraftKey("title", task.id)}
            draftKey={taskDraftKey("title", task.id)}
            label="Tên công việc"
            labelClassName="block text-xs font-medium text-muted"
            inputClassName="mt-2 font-semibold text-ink"
            value={task.title}
            maxLength={TASK_TITLE_MAX}
            required
            save={(title) => update({ title }, taskUpdateMessage({ title }))}
          />
          <AutoSaveText
            key={taskDraftKey("description", task.id)}
            draftKey={taskDraftKey("description", task.id)}
            label="Mô tả"
            labelClassName="block text-sm font-medium"
            inputClassName="mt-2 min-h-24 py-3 font-normal leading-6"
            value={task.description}
            maxLength={TASK_DESCRIPTION_MAX}
            multiline
            placeholder="Thêm ghi chú, ý tưởng hoặc yêu cầu..."
            save={(description) => update({ description }, taskUpdateMessage({ description }))}
          />

          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2 text-sm text-muted">
              Dự án
              <select
                value={task.projectId ?? ""}
                onChange={(event) => {
                  const project = projects.find((p) => p.id === event.target.value);
                  const changes = { projectId: project?.id ?? null };
                  save(changes, taskUpdateMessage(changes, { projectName: project?.name }));
                }}
                className={cx(field, "mt-2")}
              >
                <option value="">Không gắn dự án</option>
                {spaces.map((space) => (
                  <optgroup key={space.id} label={space.name}>
                    {projects
                      .filter((p) => p.spaceId === space.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="text-sm text-muted">
              Trạng thái
              <select
                value={task.status}
                onChange={(event) => void actions.setTaskStatus(task.id, event.target.value as TaskStatus)}
                className={cx(field, "mt-2")}
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm text-muted">
              Ưu tiên
              <select
                value={task.priority}
                onChange={(event) => {
                  const priority = event.target.value as Priority;
                  save({ priority }, taskUpdateMessage({ priority }));
                }}
                className={cx(field, "mt-2")}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 text-sm text-muted">
              Hạn chót
              <DateDraftInput
                value={task.dueDate}
                onCommit={(dueDate) => saveAndCheck({ dueDate }, taskUpdateMessage({ dueDate }))}
                className={cx(field, "mt-2")}
              />
            </label>
          </div>

          {/* Key riêng cho từng section anh em (T041 · F1): vẫn remount khi đổi công việc, không trùng key. */}
          <TaskCalendarSection key={`calendar-${task.id}`} task={task} />
          {capabilities.taskFileLinks ? (
            <LinkedFiles task={task} files={files} save={save} />
          ) : (
            <TaskFilesSection key={`files-${task.id}`} task={task} />
          )}

          <section>
            <h3 className="mb-4 text-sm font-semibold">Nhật ký hoạt động</h3>
            {log.length ? (
              <ol className="space-y-4">
                {log.map((entry) => (
                  <li key={entry.id} className="flex gap-3">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#A38BCF]" />
                    <div>
                      <p className="text-sm leading-5">{entry.message}</p>
                      <p className="mt-1 text-xs text-muted">Bạn · {formatDateTime(entry.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm leading-6 text-muted">Chưa có thay đổi. Hoạt động chỉnh sửa sẽ xuất hiện tại đây.</p>
            )}
          </section>
          <button type="button" onClick={() => setDeleting(true)} className={cx(control, "flex items-center gap-2 text-sm font-medium text-red-700")}>
            <Trash2 className="h-4 w-4" aria-hidden />
            Xoá công việc
          </button>
          <p className="border-t border-[#EEEBF4] pt-4 text-xs text-muted">Tự động lưu · Nhấn Esc để đóng</p>
        </div>
      </aside>
      {/* Ngoài `aside`: `sticky` tạo stacking context nên hộp thoại bên trong nằm dưới sidebar / thanh đáy. */}
      {deleting && <TaskDeleteDialog task={task} onClose={() => setDeleting(false)} />}
    </>
  );
}

type SaveTask = (changes: TaskChanges, message: string) => void;

/** Tài liệu liên kết: chỉ khi chế độ hiện tại lưu được `linkedFileIds` (`capabilities.taskFileLinks`). */
function LinkedFiles({ task, files, save }: { task: Task; files: WorkspaceFile[]; save: SaveTask }) {
  const { notify } = useUI();
  const linked = files.filter((f) => task.linkedFileIds.includes(f.id));
  const linkable = files.filter((f) => f.spaceId === task.spaceId && !task.linkedFileIds.includes(f.id));
  return (
    <section>
      <h3 className="mb-3 text-sm font-semibold">
        Tài liệu liên kết <span className="ml-1 text-xs font-normal text-muted">{linked.length}</span>
      </h3>
      {linked.map((file) => (
        <div key={file.id} className="flex items-center gap-2 border-b border-[#EEEBF4]">
          <DocIcon kind={file.kind} size="sm" />
          <button type="button" onClick={() => notify("Giai đoạn 3 sẽ mở file thật trên Google Drive.")} className={cx(control, "min-w-0 flex-1 truncate text-left text-sm")}>
            {file.name}
          </button>
          <button
            type="button"
            aria-label={`Bỏ liên kết ${file.name}`}
            onClick={() => save({ linkedFileIds: task.linkedFileIds.filter((id) => id !== file.id) }, taskFileUnlinkMessage(file.name))}
            className={cx(control, "flex w-11 items-center justify-center")}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ))}
      {linkable.length > 0 && (
        <select
          aria-label="Liên kết tài liệu trong không gian"
          value=""
          onChange={(event) => {
            const file = files.find((f) => f.id === event.target.value);
            if (file) save({ linkedFileIds: [...task.linkedFileIds, file.id] }, taskFileLinkMessage(file.name));
          }}
          className={cx(field, "mt-2")}
        >
          <option value="">+ Liên kết tài liệu</option>
          {linkable.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      )}
    </section>
  );
}
