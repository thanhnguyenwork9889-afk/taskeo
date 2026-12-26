import { keepPreviousData } from "@tanstack/react-query";
import type { Activity, TaskStats } from "@/shared/types/types";
import { ACTIVITY_LIST_MAX } from "@/shared/schemas/validation";
import { API_ACTIVITIES_QUERY_KEY, API_TASKS_QUERY_KEY } from "@/shared/constants/query-keys";
import { fetchActivities, fetchTaskStats, shouldRetryActivityCard } from "./activity-card-api";

export { API_ACTIVITIES_QUERY_KEY, API_TASKS_QUERY_KEY };

// Tuỳ chọn TanStack Query cho thẻ "Hoạt động của tôi" (T022). Tách khỏi hook để test được
// "chế độ demo thì không gọi API" mà không cần React.
// `API_ACTIVITIES_QUERY_KEY` và `API_TASKS_QUERY_KEY` khai ở `shared/constants/query-keys.ts` từ
// T029 (lớp workspace ở layout invalidate chúng sau mỗi lần ghi) và được re-export ở đây để chỗ
// import cũ không phải sửa. Chỉ thẻ này **fetch** dưới hai key đó: hộp thoại tìm kiếm và lớp
// workspace dùng key riêng vì khác `queryFn` / lớp lỗi (xem ghi chú ở `query-keys.ts`).
//
// Key của số liệu công việc (T088) chứa `today` và `from` (server tính `overdue` theo `today`).
// Key của activities **cố ý** chứa `from` (T039): nhật ký chỉ tải trong cửa sổ 7 ngày, nên sang ngày
// mới thì cửa sổ dời đi, key đổi và TanStack tải lại đúng cửa sổ mới. Tiền tố
// `API_ACTIVITIES_QUERY_KEY` giữ nguyên nên các chỗ invalidate theo tiền tố vẫn trúng.

/**
 * Số liệu công việc đổi thường xuyên hơn lịch hôm nay (T020 dùng 5 phút): đánh dấu hoàn thành
 * một việc phải thấy ngay ở lượt xem sau. 60 s đủ để đổi trang qua lại không gọi lại API.
 */
export const ACTIVITY_CARD_STALE_TIME_MS = 60_000;

/**
 * Lấy tối đa số hoạt động mà server cho phép trong một lượt — đây là trần cứng. Chỉ tải trong cửa sổ
 * 7 ngày (`from`), nhưng người dùng có hơn chừng ấy hoạt động trong cửa sổ vẫn bị cắt mất các ngày đầu;
 * `activityWindowComplete` phát hiện việc chạm trần để thẻ cảnh báo.
 */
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

/** Số liệu công việc cho thẻ (T088); chỉ bật ở chế độ configured, server trả lời rồi thì không retry. */
export function taskStatsQueryOptions({ isDemo, today, from }: TaskStatsQueryInput) {
  return {
    queryKey: taskStatsQueryKey({ today, from }),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<TaskStats> => fetchTaskStats({ today, from }, signal),
    retry: shouldRetryActivityCard,
    staleTime: ACTIVITY_CARD_STALE_TIME_MS,
    refetchOnWindowFocus: true,
    // Qua nửa đêm `today` / `from` đổi → key mới: giữ số liệu cũ trong lúc tải để thẻ không nháy khung chờ.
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
    // Qua nửa đêm `from` đổi → key mới. Giữ dữ liệu của cửa sổ cũ (status "success",
    // `isPlaceholderData`) trong lúc tải cửa sổ mới, để thẻ không nháy khung chờ (T039 · R2).
    // Key mới lỗi thì TanStack bỏ placeholder → `data` undefined → thẻ hiện lỗi như thường.
    placeholderData: keepPreviousData,
    enabled: !isDemo,
  };
}
