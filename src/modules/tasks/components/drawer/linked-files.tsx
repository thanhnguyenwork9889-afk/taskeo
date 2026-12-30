"use client";

import { X } from "lucide-react";
import { useUI } from "@/shared/components/layout/ui-context";
import { DocIcon } from "@/shared/components/ui/doc-icon";
import { control, cx, field } from "@/shared/components/ui/styles";
import { taskFileLinkMessage, taskFileUnlinkMessage } from "@/shared/utils/tasks/task-update-message";
import type { Task, WorkspaceFile } from "@/shared/types";
import type { TaskChanges } from "@/modules/workspace";

type SaveTask = (changes: TaskChanges, message: string) => void;

/** Tài liệu liên kết: chỉ khi chế độ hiện tại lưu được `linkedFileIds` (`capabilities.taskFileLinks`). */
export function LinkedFiles({ task, files, save }: { task: Task; files: WorkspaceFile[]; save: SaveTask }) {
  const { notify } = useUI();
  const linked = files.filter((f) => task.linkedFileIds.includes(f.id));
  const linkable = files.filter((f) => f.spaceId === task.spaceId && !task.linkedFileIds.includes(f.id));
  return (
    <section>
      <h3 className="mb-3 text-sm font-semibold">
        Tài liệu liên kết <span className="ml-1 text-xs font-normal text-muted">{linked.length}</span>
      </h3>
      {linked.map((file) => (
        <div key={file.id} className="flex items-center gap-2 border-b border-line">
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
