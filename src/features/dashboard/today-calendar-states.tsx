"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { cx, secondaryButton } from "@/shared/components/ui/styles";
import { todayCalendarErrorInfo } from "./today-calendar-state";

// Các trạng thái phụ của thẻ "Lịch làm việc hôm nay" (T020): mời cấp quyền Calendar, đang tải, lỗi.
// Chỉ vẽ phần nội dung; khung (card) do `today-calendar.tsx` quyết định — như `docs/drive-files-states.tsx`.
// `CalendarConnectPrompt` đã chuyển sang `components/layout` (T021); re-export để chỗ dùng cũ không đổi.

export { CalendarConnectPrompt } from "@/components/layout/calendar-connect-prompt";

/** Khối chiếm hết chiều cao còn lại của thẻ (thẻ là flex column) rồi canh giữa. */
const blockClass = "flex flex-1 flex-col items-center justify-center py-8 text-center";

/** Số dòng giả mặc định của khung chờ: vừa với chiều cao thẻ ở trang Tổng quan. */
const SKELETON_ROWS = 3;

/** Khung chờ: vài dòng giả cao bằng một dòng sự kiện của `EventList` (cột giờ + khối nội dung). */
export function TodayCalendarSkeleton({ rows = SKELETON_ROWS }: { rows?: number }) {
  return (
    <div role="status" aria-label="Đang tải lịch hôm nay" className="space-y-5">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} aria-hidden className="flex min-h-[66px] gap-3">
          <span className="mt-2 h-3 w-11 shrink-0 animate-pulse rounded bg-brand-faint" />
          <span className="min-w-0 flex-1 space-y-2.5 rounded-r-lg border-l-[3px] border-line-soft px-3 py-3">
            <span className="block h-4 w-2/3 animate-pulse rounded bg-brand-faint" />
            <span className="block h-3 w-1/3 animate-pulse rounded bg-brand-faint" />
          </span>
        </div>
      ))}
    </div>
  );
}

interface TodayCalendarErrorProps {
  onRetry: () => void;
  retrying: boolean;
  /** Lỗi từ query; quyết định câu giải thích và có hiện nút "Thử lại" hay không. */
  error?: unknown;
}

/** Không tải được lịch hôm nay. Lỗi mạng / 5xx có nút "Thử lại"; 4xx (vd. 401 hết phiên) thì không. */
export function TodayCalendarError({ onRetry, retrying, error }: TodayCalendarErrorProps) {
  const { message, canRetry } = todayCalendarErrorInfo(error);
  return (
    <div role="alert" className={blockClass}>
      <AlertTriangle className="mb-3 h-8 w-8 text-red-700" aria-hidden />
      <p className="text-sm font-medium">Không tải được lịch từ Google Calendar</p>
      <p className={cx("mt-2 max-w-sm text-sm leading-6 text-muted", canRetry && "mb-5")}>{message}</p>
      {canRetry && (
        <button type="button" onClick={onRetry} disabled={retrying} className={cx(secondaryButton, "disabled:cursor-wait disabled:opacity-60")}>
          <RotateCw className={cx("h-4 w-4", retrying && "animate-spin")} aria-hidden />
          {retrying ? "Đang thử lại…" : "Thử lại"}
        </button>
      )}
    </div>
  );
}
