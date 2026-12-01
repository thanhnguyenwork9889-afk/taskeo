import type { Activity, Task } from "@/domain/types";
import { ACTIVITY_LIST_MAX } from "@/domain/validation";
import { fetchActivities, fetchTasks, shouldRetryActivityCard } from "./activity-card-api";

// Tuỳ chọn TanStack Query cho thẻ "Hoạt động của tôi" (T022). Tách khỏi hook để test được
// "chế độ demo thì không gọi API" mà không cần React.
// `API_ACTIVITIES_QUERY_KEY` và `API_TASKS_QUERY_KEY` nằm ngay đây vì chỉ thẻ này dùng hai key đó —
// đúng luật ghi ở đầu `components/layout/query-keys.ts`. T023 có chuyển `API_TASKS_QUERY_KEY` sang
// `components/layout` để chia cache với hộp thoại tìm kiếm Ctrl+K, rồi **hoàn nguyên**: hai bên
// khác `queryFn`, khác `retry` và khác **lớp lỗi**, mà TanStack chỉ giữ một bản options cho mỗi key
// → `instanceof` của cả hai phía bắt chéo thành `false` (xem ghi chú ở `query-keys.ts`). Hộp thoại
// tìm kiếm dùng key riêng `["search", …]`; key dưới đây là của riêng thẻ Hoạt động.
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

/** Tiền tố key nhật ký hoạt động (`GET /api/activities`). */
export const API_ACTIVITIES_QUERY_KEY = ["api-activities"] as const;

/** Toàn bộ công việc của người dùng từ `GET /api/tasks` (chỉ thẻ Hoạt động dùng key này). */
export const API_TASKS_QUERY_KEY = ["api-tasks"] as const;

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
