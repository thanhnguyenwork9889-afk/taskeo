"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { cx, secondaryButton } from "@/shared/components/ui/styles";
import { activityCardErrorInfo } from "../../services/activity/activity-card-state";

// Các trạng thái phụ của thẻ "Hoạt động của tôi": đang tải, lỗi.

/** Khối chiếm hết chiều cao còn lại của thẻ (thẻ là flex column) rồi canh giữa. */
const blockClass = "flex flex-1 flex-col items-center justify-center py-8 text-center";

/** Khối giả màu nhạt dùng cho mọi mảng của khung chờ. */
const skeletonBlock = "animate-pulse rounded bg-brand-faint";

/**
 * Khung chờ: các mảng giả xếp đúng bố cục thân thẻ (dòng "% hoàn thành" + "x/y việc", thanh tiến trình, lưới
 * 2×2 ô số liệu, nhãn "Hoàn thành 7 ngày qua", khối biểu đồ `h-36`).
 */
export function ActivityCardSkeleton() {
  return (
    <div role="status" aria-label="Đang tải số liệu hoạt động" className="flex-1">
      <div aria-hidden className="flex h-7 items-center justify-between gap-2">
        <span className={cx("block h-5 w-32", skeletonBlock)} />
        <span className={cx("block h-3 w-16", skeletonBlock)} />
      </div>
      <span aria-hidden className={cx("mb-5 mt-3 block h-1.5 w-full rounded-full", skeletonBlock)} />
      <div aria-hidden className="grid grid-cols-2 gap-2">
        {Array.from({ length: 4 }, (_, index) => (
          <span key={index} className={cx("block h-16 rounded-lg", skeletonBlock)} />
        ))}
      </div>
      <span aria-hidden className={cx("mb-2 mt-5 block h-5 w-40", skeletonBlock)} />
      <span aria-hidden className={cx("block h-36 w-full rounded-lg", skeletonBlock)} />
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
