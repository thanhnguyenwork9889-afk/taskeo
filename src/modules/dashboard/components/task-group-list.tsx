import Link from "next/link";
import { STATUS_LABEL } from "@/shared/constants/labels";
import { TaskCheckbox } from "@/shared/components/ui/task-checkbox";
import { TaskTitleLink } from "@/shared/components/ui/task-title-link";
import { cx, linkButton } from "@/shared/components/ui/styles";
import { relativeDayLabel } from "@/shared/utils/dates/dates";
import type { ISODate, Task } from "@/shared/types";
import { lateDays, type TaskGroups } from "../services/tasks/task-groups";

const MAX_PER_GROUP = 5;

const GROUPS: { key: keyof TaskGroups; name: string; heading: string; due: string }[] = [
  { key: "overdue", name: "Quá hạn", heading: "text-overdue", due: "text-overdue" },
  { key: "today", name: "Hôm nay", heading: "text-ink", due: "text-brand" },
  { key: "upcoming", name: "Sắp tới", heading: "text-ink", due: "text-muted" },
  { key: "undated", name: "Chưa có hạn", heading: "text-ink", due: "text-muted" },
];

/** Chữ bên phải mỗi dòng: số ngày trễ, ngày hạn, hoặc trạng thái đang dở. */
function dueText(task: Task, group: keyof TaskGroups, today: ISODate): string {
  if (group === "overdue" && task.dueDate) return `Trễ ${lateDays(task.dueDate, today)} ngày`;
  if (group === "upcoming" && task.dueDate) return relativeDayLabel(task.dueDate, today);
  return task.status === "TODO" || task.status === "DONE" ? "" : STATUS_LABEL[task.status];
}

export interface TaskPlace {
  name: string;
  color: string | undefined;
}

interface TaskGroupListProps {
  groups: TaskGroups;
  today: ISODate;
  placeOf: (task: Task) => TaskPlace;
  onToggle: (taskId: string) => void;
}

export function TaskGroupList({ groups, today, placeOf, onToggle }: TaskGroupListProps) {
  return GROUPS.filter(({ key }) => groups[key].length > 0).map(({ key, name, heading, due }) => {
    // Việc vừa tick (xếp cuối nhóm) luôn hiện, không bị trần đẩy ra ngoài.
    const shown = groups[key].filter((task, index) => index < MAX_PER_GROUP || task.status === "DONE");
    const hidden = groups[key].length - shown.length;
    return (
      <section key={key} aria-label={name}>
        <h2 className={cx("mb-1 text-base font-semibold", heading)}>{name}</h2>
        <ul>
          {shown.map((task) => {
            const place = placeOf(task);
            return (
              <li key={task.id} className="flex min-h-[60px] items-center gap-1 border-t border-line py-2">
                <TaskCheckbox title={task.title} done={task.status === "DONE"} onToggle={() => onToggle(task.id)} />
                <div className="min-w-0 flex-1 break-words">
                  <TaskTitleLink task={task} className="text-[15px] leading-5" />
                  <p className="mt-0.5 flex items-center gap-2 text-[13px] text-muted">
                    <span aria-hidden className="h-2 w-2 shrink-0 rounded-sm bg-line-strong" style={{ background: place.color }} />
                    {place.name}
                  </p>
                </div>
                <span className={cx("shrink-0 whitespace-nowrap text-[13px] font-medium", due)}>{dueText(task, key, today)}</span>
              </li>
            );
          })}
        </ul>
        {hidden > 0 && (
          <Link href="/tasks" className={linkButton}>
            Xem thêm {hidden} việc
          </Link>
        )}
      </section>
    );
  });
}
