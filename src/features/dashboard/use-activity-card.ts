"use client";

import { useQuery } from "@tanstack/react-query";
import { useViewer } from "@/components/layout/ui-context";
import type { Activity, Task } from "@/domain/types";
import { ACTIVITY_CARD_ACTIVITY_LIMIT, activitiesQueryOptions, tasksQueryOptions } from "./activity-card-query";
import { activityCardViewState, pickActivityCardError, type ActivityCardViewState } from "./activity-card-state";

export interface ActivityCardData {
  state: ActivityCardViewState;
  tasks: Task[];
  activities: Activity[];
  /** Trần `limit` đã xin, để thẻ kiểm `activityWindowComplete`. */
  limit: number;
  error: unknown;
  retry: () => void;
  retrying: boolean;
}

/**
 * Số liệu cho thẻ "Hoạt động của tôi": gọi `GET /api/tasks` + `GET /api/activities` (chỉ khi
 * configured) rồi gộp hai query thành một trạng thái hiển thị. Trả dữ liệu thô để thẻ tự tính
 * `summarizeTasks` / `completionsByDay`. Dùng `useViewer()` nên phải nằm trong `<Suspense>`.
 */
export function useActivityCard(): ActivityCardData {
  const { isDemo } = useViewer();
  const tasksQuery = useQuery(tasksQueryOptions({ isDemo }));
  const activitiesQuery = useQuery(activitiesQueryOptions({ isDemo, limit: ACTIVITY_CARD_ACTIVITY_LIMIT }));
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
    tasks: tasksQuery.data ?? [],
    activities: activitiesQuery.data ?? [],
    limit: ACTIVITY_CARD_ACTIVITY_LIMIT,
    error: pickActivityCardError(tasksQuery.error, activitiesQuery.error),
    retry,
    retrying: tasksQuery.isFetching || activitiesQuery.isFetching,
  };
}
