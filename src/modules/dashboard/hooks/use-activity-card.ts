"use client";

import { useQuery } from "@tanstack/react-query";
import { useUI, useViewer } from "@/shared/components/layout/ui-context";
import type { Activity, TaskStats } from "@/shared/types/types";
import { ACTIVITY_CARD_ACTIVITY_LIMIT, activitiesQueryOptions, taskStatsQueryOptions } from "../services/activity-card-query";
import {
  activityCardViewState,
  activityWindowFrom,
  pickActivityCardError,
  type ActivityCardViewState,
} from "../services/activity-card-state";

export interface ActivityCardData {
  state: ActivityCardViewState;
  /** Số liệu công việc do server đếm; `null` khi chưa có (demo / đang tải / lỗi). */
  stats: TaskStats | null;
  activities: Activity[];
  /** Trần `limit` đã xin, để thẻ kiểm `activityWindowComplete`. */
  limit: number;
  error: unknown;
  retry: () => void;
  retrying: boolean;
}

/**
 * Số liệu cho thẻ "Hoạt động của tôi": gọi `GET /api/tasks/stats` + `GET /api/activities?from=` (chỉ khi
 * configured) rồi gộp hai query thành một trạng thái hiển thị. Số liệu công việc do server đếm (T088), thẻ chỉ
 * cần `summaryFromCounts` / `completionsByDayFromDoneIds`. Dùng `useViewer()` nên phải nằm trong `<Suspense>`.
 */
export function useActivityCard(): ActivityCardData {
  const { isDemo } = useViewer();
  const { today } = useUI();
  // Chỉ tải hoạt động trong cửa sổ 7 ngày; `from` nằm trong key nên sang ngày mới thẻ tự tải lại.
  const from = activityWindowFrom(today);
  const tasksQuery = useQuery(taskStatsQueryOptions({ isDemo, today, from }));
  const activitiesQuery = useQuery(activitiesQueryOptions({ isDemo, limit: ACTIVITY_CARD_ACTIVITY_LIMIT, from }));
  const state = activityCardViewState({
    isDemo,
    tasks: { status: tasksQuery.status, error: tasksQuery.error, hasData: tasksQuery.data !== undefined },
    activities: {
      status: activitiesQuery.status,
      error: activitiesQuery.error,
      hasData: activitiesQuery.data !== undefined,
    },
  });
  // Thử lại gọi cả hai: một bên lỗi thì bên kia cũng có thể đã cũ, và `state` chỉ hết lỗi khi đủ hai.
  const retry = () => {
    void tasksQuery.refetch();
    void activitiesQuery.refetch();
  };
  return {
    state,
    stats: tasksQuery.data ?? null,
    activities: activitiesQuery.data ?? [],
    limit: ACTIVITY_CARD_ACTIVITY_LIMIT,
    error: pickActivityCardError(tasksQuery.error, activitiesQuery.error),
    retry,
    retrying: tasksQuery.isFetching || activitiesQuery.isFetching,
  };
}
