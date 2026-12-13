"use client";

import { Suspense, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarConnectButton } from "@/components/layout/calendar-connect-prompt";
import { currentLocation } from "@/shared/utils/drive-status";
import { useViewer } from "@/shared/components/layout/ui-context";
import { control as controlClass, cx } from "@/shared/components/ui/styles";
import { CALENDAR_EVENTS_NOT_CONNECTED_CODE } from "@/domain/calendar-task-event";
import type { Task } from "@/shared/types/types";
import { connectGoogleCalendarEvents } from "@/server/auth/actions";
import { useWorkspaceActions } from "@/store/workspace-store";
import { taskCalendarControl, type TaskCalendarControl } from "./task-calendar-state";

// Công tắc "Đẩy hạn chót lên Google Calendar" trong drawer công việc (T030 · P6).
// - Configured: `actions.setTaskCalendar` gửi PUT / DELETE `/api/tasks/[id]/calendar`. Không lạc quan:
//   `aria-checked` luôn là `task.addToCalendar` của server, công tắc khoá trong lúc chờ.
// - Lỗi: provider đã `onError → notify`, ở đây **không** notify thêm. 403
//   `calendar_events_not_connected` (token bị thu hồi / mất scope) → `router.refresh()` để layout đọc
//   lại `getViewer()`, cờ `calendarEventsConnected` về false và form kết nối hiện ra.
// - Demo: chỉ đổi cờ cục bộ, không cần quyền / hạn chót.
// Gọi `useViewer()` nên phần thân nằm trong `<Suspense>` riêng (phần còn lại của drawer không chờ).

const SWITCH_LABEL = "Đẩy hạn chót lên Google Calendar";
const CAPTION = {
  demo: "Chế độ demo: chỉ lưu cờ, không tạo sự kiện thật.",
  noDue: "Đặt hạn chót trước để đẩy lên lịch.",
  ready: "Tạo sự kiện cả ngày vào hạn chót trên lịch chính.",
} as const;
const CONNECT_DESCRIPTION =
  "Taskeo sẽ tạo một sự kiện cả ngày vào hạn chót trên lịch chính của bạn. Cần cấp thêm quyền ghi lịch (calendar.events).";

const boxClass = "rounded-lg bg-[#F6F3FB] p-3";

interface TaskCalendarSectionProps {
  task: Task;
}

/** Drawer đặt key theo id công việc để trạng thái "đang gửi" không dính sang công việc khác. */
export function TaskCalendarSection({ task }: TaskCalendarSectionProps) {
  return (
    <Suspense fallback={<div className={cx(boxClass, "h-16")} aria-hidden />}>
      <TaskCalendarBody task={task} />
    </Suspense>
  );
}

function TaskCalendarBody({ task }: TaskCalendarSectionProps) {
  const { isDemo, calendarEventsConnected } = useViewer();
  const actions = useWorkspaceActions();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const state = taskCalendarControl({ isDemo, eventsConnected: calendarEventsConnected, dueDate: task.dueDate, pending });

  if (state === "connect") return <TaskCalendarConnect />;

  // Lỗi API đã thành `result` (provider bắt). Action vẫn ném (lỗi lập trình) thì `finally` mở khoá
  // công tắc và lỗi lan tiếp như `usePending`, không nuốt.
  const toggle = async () => {
    setPending(true);
    try {
      const result = await actions.setTaskCalendar(task.id, !task.addToCalendar);
      if (!result.ok && result.code === CALENDAR_EVENTS_NOT_CONNECTED_CODE) router.refresh();
    } finally {
      setPending(false);
    }
  };

  return (
    <div className={boxClass}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{SWITCH_LABEL}</span>
        <CalendarSwitch checked={task.addToCalendar} state={state} onToggle={() => void toggle()} />
      </div>
      <p className="mt-1 text-xs leading-5 text-muted">{isDemo ? CAPTION.demo : state === "no_due" ? CAPTION.noDue : CAPTION.ready}</p>
    </div>
  );
}

interface CalendarSwitchProps {
  /** `task.addToCalendar` của server (không lạc quan). */
  checked: boolean;
  state: Exclude<TaskCalendarControl, "connect">;
  onToggle: () => void;
}

function CalendarSwitch({ checked, state, onToggle }: CalendarSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={SWITCH_LABEL}
      aria-busy={state === "pending" || undefined}
      disabled={state !== "ready"}
      onClick={onToggle}
      className={cx(controlClass, "flex w-12 shrink-0 items-center disabled:cursor-not-allowed disabled:opacity-50")}
    >
      <span className={cx("flex h-6 w-11 items-center rounded-full px-1", checked ? "bg-brand" : "bg-slate-300")}>
        <span className={cx("h-4 w-4 rounded-full bg-white transition-transform", checked && "translate-x-5")} />
      </span>
    </button>
  );
}

/** Chưa cấp `calendar.events`: form gọi server action xin quyền rồi quay lại đúng trang đang mở. */
function TaskCalendarConnect() {
  const redirectTo = currentLocation(usePathname(), useSearchParams().toString());
  return (
    <div className={boxClass}>
      <p className="text-sm font-medium">{SWITCH_LABEL}</p>
      <p className="mb-3 mt-1 text-xs leading-5 text-muted">{CONNECT_DESCRIPTION}</p>
      <form action={connectGoogleCalendarEvents}>
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <CalendarConnectButton />
      </form>
    </div>
  );
}
