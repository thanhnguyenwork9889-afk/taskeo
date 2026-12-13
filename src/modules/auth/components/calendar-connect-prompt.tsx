"use client";

import { useFormStatus } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { connectGoogleCalendar } from "../services/actions";
import { cx, primaryButton } from "@/shared/components/ui/styles";
import { currentLocation } from "@/shared/utils/drive-status";

// Lời mời cấp quyền Google Calendar (T020, chuyển từ `features/dashboard` ở T021 để trang Lịch làm việc dùng lại).
// Riêng với `DriveConnectPrompt`: khác scope, khác server action, nên hai file đứng cạnh nhau chứ không gộp.

/** Khối chiếm hết chiều cao còn lại của khung chứa (khung là flex column) rồi canh giữa. */
const blockClass = "flex flex-1 flex-col items-center justify-center py-8 text-center";
const DEFAULT_TITLE = "Kết nối Google Calendar để xem lịch hôm nay";
// Câu mặc định chỉ đúng với quyền **đọc** (`connectGoogleCalendar` xin calendar.readonly) — dành cho
// thẻ lịch. Lời mời ghi lịch của drawer công việc (T030, calendar.events) có form và câu riêng ở
// `modules/tasks/components/task-calendar-section.tsx`, chỉ dùng lại `CalendarConnectButton`.
const DEFAULT_DESCRIPTION = "Taskeo chỉ đọc lịch của bạn (calendar.readonly), không tạo và không sửa sự kiện.";

interface CalendarConnectPromptProps {
  title?: string;
  description?: string;
}

/** Lời mời cấp quyền Google Calendar; submit `connectGoogleCalendar` rồi quay lại đúng trang hiện tại. */
export function CalendarConnectPrompt({ title = DEFAULT_TITLE, description = DEFAULT_DESCRIPTION }: CalendarConnectPromptProps) {
  const pathname = usePathname();
  const redirectTo = currentLocation(pathname, useSearchParams().toString());
  return (
    <div className={blockClass}>
      <CalendarDays className="mb-3 h-8 w-8 text-brand" aria-hidden />
      <p className="text-sm font-medium">{title}</p>
      <p className="mb-5 mt-2 max-w-sm text-sm leading-6 text-muted">{description}</p>
      <form action={connectGoogleCalendar}>
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <CalendarConnectButton />
      </form>
    </div>
  );
}

/** Nút submit của form xin quyền Calendar (đọc hoặc ghi); đặt trong `<form action={…}>`. */
export function CalendarConnectButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={cx(primaryButton, "disabled:cursor-wait disabled:opacity-60")}>
      <CalendarDays className="h-4 w-4" aria-hidden />
      {pending ? "Đang chuyển tới Google…" : "Kết nối Google Calendar"}
    </button>
  );
}
