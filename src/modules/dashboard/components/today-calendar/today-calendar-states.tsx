"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { cx, secondaryButton } from "@/shared/components/ui/styles";
import { todayCalendarErrorInfo } from "../../services/today-calendar/today-calendar-state";

// Các trạng thái phụ của thẻ lịch hôm nay: mời cấp quyền Calendar, đang tải, lỗi.

export { CalendarConnectPrompt } from "@/modules/auth";

/** Khối chiếm hết chiều cao còn lại của thẻ (thẻ là flex column) rồi canh giữa. */
const blockClass = "flex flex-1 flex-col items-center justify-center py-8 text-center";

/** Khung chờ: một dải giả cao bằng dòng thời gian một làn. */
export function TodayCalendarSkeleton() {
  return (
    <div role="status" aria-label="Đang tải lịch hôm nay" className="p-4">
      <span aria-hidden className="block h-28 w-full animate-pulse rounded-lg bg-brand-faint" />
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
