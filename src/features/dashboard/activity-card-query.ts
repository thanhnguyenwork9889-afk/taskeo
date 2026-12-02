import type { Activity, Task } from "@/domain/types";
import { ACTIVITY_LIST_MAX } from "@/domain/validation";
import { API_ACTIVITIES_QUERY_KEY, API_TASKS_QUERY_KEY } from "@/components/layout/query-keys";
import { fetchActivities, fetchTasks, shouldRetryActivityCard } from "./activity-card-api";

export { API_ACTIVITIES_QUERY_KEY, API_TASKS_QUERY_KEY };

// Tuỳ chọn TanStack Query cho thẻ "Hoạt động của tôi" (T022). Tách khỏi hook để test được
// "chế độ demo thì không gọi API" mà không cần React.
// `API_ACTIVITIES_QUERY_KEY` và `API_TASKS_QUERY_KEY` khai ở `components/layout/query-keys.ts` từ
// T029 (lớp workspace ở layout invalidate chúng sau mỗi lần ghi) và được re-export ở đây để chỗ
// import cũ không phải sửa. Chỉ thẻ này **fetch** dưới hai key đó: hộp thoại tìm kiếm và lớp
// workspace dùng key riêng vì khác `queryFn` / lớp lỗi (xem ghi chú ở `query-keys.ts`).
//
// Key **không** chứa ngày: hai route trả toàn bộ dữ liệu của người dùng, `today` chỉ tham gia lúc
// tính ở client — nhét ngày vào key sẽ tải lại cùng một dữ liệu mỗi khi sang ngày mới.

/**
 * Số liệu công việc đổi thường xuyên hơn lịch hôm nay (T020 dùng 5 phút): đánh dấu hoàn thành
 * một việc phải thấy ngay ở lượt xem sau. 60 s đủ để đổi trang qua lại không gọi lại API.
 */
export const ACTIVITY_CARD_STALE_TIME_MS = 60_000;

/**
 * Lấy tối đa số hoạt động mà server cho phép trong một lượt — đây là trần cứng, muốn hơn phải
 * sửa server (ngoài phạm vi T022). Biểu đồ chỉ đếm `task_done`, nên người dùng có nhiều hoạt động
 * khác có thể bị cắt mất các ngày đầu của cửa sổ 7 ngày; P3 có hàm phát hiện trường hợp đó.
 */
export const ACTIVITY_CARD_ACTIVITY_LIMIT = ACTIVITY_LIST_MAX;

/** Key đầy đủ của nhật ký hoạt động theo tham số (`limit` khác là key khác). */
export function activitiesQueryKey<P>(params: P): readonly [...typeof API_ACTIVITIES_QUERY_KEY, P] {
  return [...API_ACTIVITIES_QUERY_KEY, params];
}

export interface TasksQueryInput {
  /** Chế độ demo: thẻ đọc store nên không được gửi request nào tới `/api/tasks`. */
  isDemo: boolean;
}

/** Toàn bộ công việc của người dùng; chỉ bật ở chế độ configured, server trả lời rồi thì không retry. */
export function tasksQueryOptions({ isDemo }: TasksQueryInput) {
  return {
    queryKey: API_TASKS_QUERY_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<Task[]> => fetchTasks(signal),
    retry: shouldRetryActivityCard,
    staleTime: ACTIVITY_CARD_STALE_TIME_MS,
    enabled: !isDemo,
  };
}

export interface ActivitiesQueryInput {
  /** Chế độ demo: thẻ đọc store nên không được gửi request nào tới `/api/activities`. */
  isDemo: boolean;
  /** Số hoạt động tối đa muốn lấy, thường là `ACTIVITY_CARD_ACTIVITY_LIMIT`. */
  limit: number;
}

/** Nhật ký hoạt động gần nhất cho biểu đồ 7 ngày; chỉ bật ở chế độ configured. */
export function activitiesQueryOptions({ isDemo, limit }: ActivitiesQueryInput) {
  return {
    queryKey: activitiesQueryKey({ limit }),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<Activity[]> => fetchActivities({ limit }, signal),
    retry: shouldRetryActivityCard,
    staleTime: ACTIVITY_CARD_STALE_TIME_MS,
    enabled: !isDemo,
  };
}
