"use client";

import type { ReactNode } from "react";
import { useUI } from "@/shared/components/layout/ui-context";
import { OverdueBadge } from "@/shared/components/ui/badges";
import { DateDraftInput } from "@/shared/components/ui/date-draft-input";
import { cx, inlineField } from "@/shared/components/ui/styles";
import { PRIORITIES, PRIORITY_LABEL } from "@/shared/constants/labels";
import { formatDateTime, isOverdue } from "@/shared/utils/dates/dates";
import { taskUpdateMessage } from "@/shared/utils/tasks/task-update-message";
import type { Priority, Task } from "@/shared/types";
import { type TaskChanges, useWorkspace } from "@/modules/workspace";
import { TaskCalendarSection } from "./task-calendar-section";

const rowClass = "grid min-h-11 grid-cols-[112px_minmax(0,1fr)] items-center gap-3 text-sm sm:grid-cols-[150px_minmax(0,1fr)]";
const rowLabelClass = "text-muted";
/** `pl-2`: trình duyệt tự thụt chữ của `select` thêm 4px, bù để thẳng cột với các dòng khác. */
const selectClass = "cursor-pointer pl-2 text-sm";

export function DetailGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 border-b border-line pb-2 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function ReadOnlyRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={rowClass}>
      <span className={rowLabelClass}>{label}</span>
      <span className="min-w-0 break-words px-3">{children}</span>
    </div>
  );
}

interface TaskAttributesProps {
  task: Task;
  /** Gửi thay đổi; trả `false` khi ghi lỗi. */
  save: (changes: TaskChanges, message: string) => Promise<boolean>;
}

function ClassificationGroup({ task, save }: TaskAttributesProps) {
  const { projects, spaces } = useWorkspace();
  const space = spaces.find((s) => s.id === task.spaceId);
  return (
    <DetailGroup title="Chi tiết">
      <label className={rowClass}>
        <span className={rowLabelClass}>Ưu tiên</span>
        <select
          value={task.priority}
          onChange={(event) => {
            const priority = event.target.value as Priority;
            void save({ priority }, taskUpdateMessage({ priority }));
          }}
          className={cx(inlineField, selectClass)}
        >
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
      </label>
      <ReadOnlyRow label="Không gian">{space?.name ?? "Không thuộc không gian nào"}</ReadOnlyRow>
      <label className={rowClass}>
        <span className={rowLabelClass}>Dự án</span>
        <select
          value={task.projectId ?? ""}
          onChange={(event) => {
            const project = projects.find((p) => p.id === event.target.value);
            const changes = { projectId: project?.id ?? null };
            void save(changes, taskUpdateMessage(changes, { projectName: project?.name }));
          }}
          className={cx(inlineField, selectClass)}
        >
          <option value="">Không gắn dự án</option>
          {spaces.map((group) => (
            <optgroup key={group.id} label={group.name}>
              {projects
                .filter((p) => p.spaceId === group.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
    </DetailGroup>
  );
}

function ScheduleGroup({ task, save }: TaskAttributesProps) {
  const { notify, today } = useUI();
  return (
    <DetailGroup title="Thời gian">
      <div className="flex flex-wrap items-center gap-x-3 sm:flex-nowrap">
        <label className={cx(rowClass, "min-w-0 basis-full sm:basis-auto sm:flex-1")}>
          <span className={rowLabelClass}>Hạn chót</span>
          <DateDraftInput
            value={task.dueDate}
            onReject={notify}
            onCommit={(dueDate) => save({ dueDate }, taskUpdateMessage({ dueDate }))}
            className={cx(inlineField, "text-sm")}
          />
        </label>
        {isOverdue(task, today) && (
          <span className="ml-[136px] sm:ml-0">
            <OverdueBadge />
          </span>
        )}
      </div>
      <ReadOnlyRow label="Ngày tạo">{formatDateTime(task.createdAt)}</ReadOnlyRow>
      <ReadOnlyRow label="Cập nhật lần cuối">{formatDateTime(task.updatedAt)}</ReadOnlyRow>
      {task.completedAt && <ReadOnlyRow label="Hoàn thành lúc">{formatDateTime(task.completedAt)}</ReadOnlyRow>}
      <div className="mt-3">
        <TaskCalendarSection task={task} />
      </div>
    </DetailGroup>
  );
}

/** Các nhóm thuộc tính dạng "nhãn – giá trị", sửa ngay tại chỗ. */
export function TaskAttributes(props: TaskAttributesProps) {
  return (
    <>
      <ClassificationGroup {...props} />
      <ScheduleGroup {...props} />
    </>
  );
}
