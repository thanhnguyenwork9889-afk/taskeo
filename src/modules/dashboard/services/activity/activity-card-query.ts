import { keepPreviousData } from "@tanstack/react-query";
import type { Activity, TaskStats } from "@/shared/types";
import { ACTIVITY_LIST_MAX } from "@/shared/schemas";
import { API_ACTIVITIES_QUERY_KEY, API_TASKS_QUERY_KEY } from "@/shared/constants/query-keys";
import { fetchActivities, fetchTaskStats, shouldRetryActivityCard } from "./activity-card-api";

export { API_ACTIVITIES_QUERY_KEY, API_TASKS_QUERY_KEY };

// Tuỳ chọn TanStack Query cho thẻ "Đã xong 7 ngày qua". Chỉ thẻ này fetch dưới hai key đó: hộp thoại tìm kiếm
// và lớp workspace dùng key riêng vì khác `queryFn` / lớp lỗi (xem ghi chú ở `query-keys.ts`).

/**
 * Số liệu công việc đổi thường xuyên hơn lịch hôm nay: đánh dấu hoàn thành một việc phải thấy ngay ở lượt xem
 * sau. 60 s đủ để đổi trang qua lại không gọi lại API.
 */
const ACTIVITY_CARD_STALE_TIME_MS = 60_000;

/** Lấy tối đa số hoạt động mà server cho phép trong một lượt — đây là trần cứng. */
export const ACTIVITY_CARD_ACTIVITY_LIMIT = ACTIVITY_LIST_MAX;

/** Key đầy đủ của nhật ký hoạt động theo tham số (`limit` hoặc `from` khác là key khác). */
export function activitiesQueryKey<P>(params: P): readonly [...typeof API_ACTIVITIES_QUERY_KEY, P] {
  return [...API_ACTIVITIES_QUERY_KEY, params];
}

export interface TaskStatsQueryInput {
  /** Chế độ demo: thẻ đọc store nên không được gửi request nào tới `/api/tasks/stats`. */
  isDemo: boolean;
  /** Hôm nay của thiết bị (`YYYY-MM-DD`); nằm trong key: sang ngày mới thì `overdue` tính lại. */
  today: string;
  /** Đầu cửa sổ biểu đồ (`activityWindowFrom(today)`). */
  from: string;
}

/** Key của số liệu công việc: dưới `API_TASKS_QUERY_KEY` nên mọi chỗ invalidate theo tiền tố vẫn trúng. */
export function taskStatsQueryKey<P>(params: P): readonly [...typeof API_TASKS_QUERY_KEY, "stats", P] {
  return [...API_TASKS_QUERY_KEY, "stats", params];
}

/** Số liệu công việc cho thẻ; chỉ bật ở chế độ configured, server trả lời rồi thì không retry. */
export function taskStatsQueryOptions({ isDemo, today, from }: TaskStatsQueryInput) {
  return {
    queryKey: taskStatsQueryKey({ today, from }),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<TaskStats> => fetchTaskStats({ today, from }, signal),
    retry: shouldRetryActivityCard,
    staleTime: ACTIVITY_CARD_STALE_TIME_MS,
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
    enabled: !isDemo,
  };
}

export interface ActivitiesQueryInput {
  /** Chế độ demo: thẻ đọc store nên không được gửi request nào tới `/api/activities`. */
  isDemo: boolean;
  /** Số hoạt động tối đa muốn lấy, thường là `ACTIVITY_CARD_ACTIVITY_LIMIT`. */
  limit: number;
  /** Mốc đầu cửa sổ (ISO có múi giờ), thường là `activityWindowFrom(today)`; bỏ trống → không lọc. */
  from?: string;
}

/** Nhật ký hoạt động trong cửa sổ 7 ngày cho biểu đồ; chỉ bật ở chế độ configured. */
export function activitiesQueryOptions({ isDemo, limit, from }: ActivitiesQueryInput) {
  return {
    queryKey: activitiesQueryKey({ limit, from }),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<Activity[]> => fetchActivities({ limit, from }, signal),
    retry: shouldRetryActivityCard,
    staleTime: ACTIVITY_CARD_STALE_TIME_MS,
    refetchOnWindowFocus: true,
    // Qua nửa đêm `from` đổi → key mới. Key mới lỗi thì TanStack bỏ placeholder → `data` undefined → thẻ hiện
    // lỗi như thường.
    placeholderData: keepPreviousData,
    enabled: !isDemo,
  };
}
