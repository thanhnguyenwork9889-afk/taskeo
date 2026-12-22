import { z } from "zod";
import { isApiTimeoutError, withRequestTimeout } from "@/core/http/api-envelope";
import { API_READ_TIMEOUT_MESSAGE, API_READ_TIMEOUT_MS } from "@/shared/constants/timeouts";
import type { Activity, TaskStats } from "@/shared/types/types";
import { ACTIVITY_LIST_MAX, activitySchema } from "@/shared/schemas/validation";

// Gọi `GET /api/tasks/stats` (từ T088; trước đó `GET /api/tasks` tải mọi công việc) và `GET /api/activities` từ trình duyệt cho thẻ "Hoạt động của tôi" (T022).
// Không import code server: dạng phản hồi `{ data, error }` được kiểm lại ở đây bằng chính schema của
// `shared/schemas/validation.ts` (`activitySchema`) và `taskStatsSchema` ở đây, theo khuôn `today-calendar-api.ts`.
// `data` của `/api/activities` là **mảng trực tiếp**; `data` của `/api/tasks/stats` là một object số liệu.

export const TASK_STATS_PATH = "/api/tasks/stats";
export const ACTIVITIES_PATH = "/api/activities";
const FALLBACK_MESSAGE = "Không tải được số liệu hoạt động";
const MALFORMED_MESSAGE = "Phản hồi số liệu hoạt động không hợp lệ";
const MAX_NETWORK_RETRIES = 1;

/** Lỗi khi một trong hai API trả mã không OK hoặc phản hồi sai hình dạng. */
export class ActivityCardRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ActivityCardRequestError";
    this.status = status;
    this.code = code;
  }
}

export interface ActivitiesParams {
  /** Số hoạt động tối đa muốn lấy (`1`–`ACTIVITY_LIST_MAX`). */
  limit: number;
  /**
   * Mốc ISO 8601 **có** múi giờ (`toISOString()` cho `Z`): server chỉ trả bản ghi `createdAt >= from`.
   * Bỏ trống → không lọc thời gian (như `workspace-api.ts`).
   */
  from?: string;
}

/** URL `GET /api/activities`: `?limit=` và `&from=` (nếu có) đã encode — `+` của `±hh:mm` thành `%2B`. */
export function activitiesUrl({ limit, from }: ActivitiesParams): string {
  const query = new URLSearchParams({ limit: String(limit) });
  if (from !== undefined) query.set("from", from);
  return `${ACTIVITIES_PATH}?${query.toString()}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `{ data: T[] }` → danh sách đã kiểm bằng schema; một phần tử sai → cả phản hồi sai (`null`). */
function listFromBody<T>(body: unknown, schema: z.ZodType<T[]>): T[] | null {
  if (!isRecord(body)) return null;
  const parsed = schema.safeParse(body.data);
  return parsed.success ? parsed.data : null;
}

function errorFromBody(body: unknown, status: number): ActivityCardRequestError {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const message = typeof error.message === "string" && error.message.trim() ? error.message : FALLBACK_MESSAGE;
  const code = typeof error.code === "string" ? error.code : undefined;
  return new ActivityCardRequestError(message, status, code);
}

/** Đọc JSON; JSON hỏng → `{ ok: false }`. Bị huỷ giữa chừng → ném lại lý do huỷ để TanStack nhận ra. */
async function readBody(response: Response, signal?: AbortSignal): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    return { ok: true, value: await response.json() };
  } catch (error) {
    if (signal?.aborted) throw signal.reason ?? error;
    return { ok: false };
  }
}

/**
 * Gọi một route trả `{ data: T[] }`. Mã không OK, JSON hỏng hoặc sai hình dạng → `ActivityCardRequestError`;
 * quá hạn chờ → lỗi `isApiTimeoutError` (xem `withRequestTimeout`).
 */
async function fetchList<T>(url: string, schema: z.ZodType<T[]>, signal?: AbortSignal): Promise<T[]> {
  const send = async (requestSignal: AbortSignal): Promise<T[]> => {
    const response = await fetch(url, { signal: requestSignal, headers: { Accept: "application/json" } });
    const body = await readBody(response, signal);
    if (!response.ok) throw errorFromBody(body.ok ? body.value : null, response.status);
    const items = body.ok ? listFromBody(body.value, schema) : null;
    if (!items) throw new ActivityCardRequestError(MALFORMED_MESSAGE, response.status);
    return items;
  };
  return withRequestTimeout(send, { timeoutMs: API_READ_TIMEOUT_MS, message: API_READ_TIMEOUT_MESSAGE, signal });
}

/** Số liệu công việc: số nguyên không âm, id là chuỗi không rỗng (`recentDoneTaskIds` tối đa trần hoạt động). */
const count = z.number().int().min(0);
const taskStatsSchema: z.ZodType<TaskStats> = z.object({
  total: count,
  done: count,
  todo: count,
  inProgress: count,
  overdue: count,
  recentDoneTaskIds: z.array(z.string().min(1)).max(ACTIVITY_LIST_MAX),
});

// `activitySchema` không có trường nào chặt hơn DB: `type` là enum nhưng `modules/dashboard/services/server/activities.ts` đã
// lọc `type` ngay trong truy vấn (và còn lưới `activityFromRecord`), `message` luôn được `activityFromRecord` điền sẵn.
const activityListSchema = activitySchema.array();

export interface TaskStatsParams {
  /** Hôm nay của thiết bị (`YYYY-MM-DD`): server tính `overdue` theo ngày này. */
  today: string;
  /** Đầu cửa sổ biểu đồ (ISO có múi giờ): server trả `recentDoneTaskIds` từ mốc này. */
  from: string;
}

/** URL `GET /api/tasks/stats?today=&from=`; `from` được encode (`+` của `±hh:mm` thành `%2B`). */
export function taskStatsUrl({ today, from }: TaskStatsParams): string {
  return `${TASK_STATS_PATH}?${new URLSearchParams({ today, from }).toString()}`;
}

/** Tải số liệu công việc (`GET /api/tasks/stats`): server đã đếm sẵn, không tải từng công việc. */
export async function fetchTaskStats(params: TaskStatsParams, signal?: AbortSignal): Promise<TaskStats> {
  const send = async (requestSignal: AbortSignal): Promise<TaskStats> => {
    const response = await fetch(taskStatsUrl(params), { signal: requestSignal, headers: { Accept: "application/json" } });
    const body = await readBody(response, signal);
    if (!response.ok) throw errorFromBody(body.ok ? body.value : null, response.status);
    const parsed = body.ok && isRecord(body.value) ? taskStatsSchema.safeParse(body.value.data) : null;
    if (!parsed?.success) throw new ActivityCardRequestError(MALFORMED_MESSAGE, response.status);
    return parsed.data;
  };
  return withRequestTimeout(send, { timeoutMs: API_READ_TIMEOUT_MS, message: API_READ_TIMEOUT_MESSAGE, signal });
}

/** Tải nhật ký hoạt động gần nhất (`GET /api/activities?limit=&from=`) cho biểu đồ 7 ngày. */
export async function fetchActivities(params: ActivitiesParams, signal?: AbortSignal): Promise<Activity[]> {
  return fetchList(activitiesUrl(params), activityListSchema, signal);
}

/**
 * Predicate `retry` của TanStack Query: server đã trả lời (`ActivityCardRequestError`, mọi mã) → không
 * thử lại, vì 401 / 4xx thử lại cũng vậy và 5xx đã là lỗi của server; quá hạn chờ cũng không; chỉ lỗi mạng
 * mới thử lại, tối đa 1 lần.
 */
export function shouldRetryActivityCard(failureCount: number, error: unknown): boolean {
  if (error instanceof ActivityCardRequestError || isApiTimeoutError(error)) return false;
  return failureCount < MAX_NETWORK_RETRIES;
}
