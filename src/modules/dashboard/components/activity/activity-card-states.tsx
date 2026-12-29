"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { cx, secondaryButton } from "@/shared/components/ui/styles";
import { activityCardErrorInfo } from "../../services/activity/activity-card-state";

// Các trạng thái phụ của thẻ số việc đã xong: đang tải, lỗi.

/** Khối chiếm hết chiều cao còn lại của thẻ (thẻ là flex column) rồi canh giữa. */
const blockClass = "flex flex-1 flex-col items-center justify-center py-8 text-center";

/** Khối giả màu nhạt dùng cho mọi mảng của khung chờ. */
const skeletonBlock = "animate-pulse rounded bg-brand-faint";

/** Khung chờ: dòng tổng số việc và khối biểu đồ `h-36`. */
export function ActivityCardSkeleton() {
  return (
    <div role="status" aria-label="Đang tải số liệu hoạt động">
      <span aria-hidden className={cx("mt-2 block h-4 w-16", skeletonBlock)} />
      <span aria-hidden className={cx("mt-2 block h-36 w-full rounded-lg", skeletonBlock)} />
    </div>
  );
}

export function ActivityChartSkeleton() {
  return <span aria-hidden className={cx("block h-full w-full rounded-lg", skeletonBlock)} />;
}

export function ActivityChartUnavailable() {
  return <p className="flex h-full items-center justify-center text-center text-xs text-muted">Không tải được biểu đồ. Tải lại trang để thử lại.</p>;
}

interface ActivityCardErrorProps {
  onRetry: () => void;
  retrying: boolean;
  /** Lỗi từ query; quyết định câu giải thích và có hiện nút "Thử lại" hay không. */
  error: unknown;
}

/** Không tải được số liệu. Lỗi mạng / 5xx có nút "Thử lại"; 4xx (vd. 401 hết phiên) thì không. */
export function ActivityCardError({ onRetry, retrying, error }: ActivityCardErrorProps) {
  const { message, canRetry } = activityCardErrorInfo(error);
  return (
    <div role="alert" className={blockClass}>
      <AlertTriangle className="mb-3 h-8 w-8 text-red-700" aria-hidden />
      <p className="text-sm font-medium">Không tải được số liệu hoạt động</p>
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
