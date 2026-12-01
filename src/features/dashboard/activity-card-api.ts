import { z } from "zod";
import type { Activity, Task } from "@/domain/types";
import { activitySchema, taskSchema } from "@/domain/validation";

// Gọi `GET /api/tasks` và `GET /api/activities` từ trình duyệt cho thẻ "Hoạt động của tôi" (T022).
// Không import server/: dạng phản hồi `{ data, error }` được kiểm lại ở đây bằng chính schema của
// `domain/validation.ts` (`taskSchema` / `activitySchema`), theo khuôn `today-calendar-api.ts`.
// Khác route lịch: `data` của hai route này là **mảng trực tiếp**, không bọc thêm key.

export const TASKS_PATH = "/api/tasks";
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
}

/** URL `GET /api/activities`: `?limit=` đã encode. */
export function activitiesUrl({ limit }: ActivitiesParams): string {
  return `${ACTIVITIES_PATH}?${new URLSearchParams({ limit: String(limit) }).toString()}`;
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

/** Gọi một route trả `{ data: T[] }`. Mã không OK, JSON hỏng hoặc sai hình dạng → `ActivityCardRequestError`. */
async function fetchList<T>(url: string, schema: z.ZodType<T[]>, signal?: AbortSignal): Promise<T[]> {
  const response = await fetch(url, { signal, headers: { Accept: "application/json" } });
  const body = await readBody(response, signal);
  if (!response.ok) throw errorFromBody(body.ok ? body.value : null, response.status);
  const items = body.ok ? listFromBody(body.value, schema) : null;
  if (!items) throw new ActivityCardRequestError(MALFORMED_MESSAGE, response.status);
  return items;
}

/**
 * Schema **đọc** của công việc: `taskSchema` là schema **ghi / lưu trữ** (dùng cho localStorage và
 * dữ liệu do app tự tạo) nên `title` của nó dùng schema tên dùng chung `name` (`.trim().min(1).max(SPACE_NAME_MAX)`,
 * `domain/validation.ts`). Cột `Task.title`
 * ở Postgres chỉ là `String` không giới hạn (`prisma/schema.prisma`), trần `TASK_TITLE_MAX` chỉ được
 * `createTaskInputSchema` áp lúc **ghi** — bản ghi cũ hoặc tạo bằng đường khác có thể dài hơn hoặc
 * có khoảng trắng hai đầu. Client đọc mà chặt hơn DB thì một hàng "lạ" sẽ giết cả thẻ, và `.trim()`
 * còn khiến hàm "kiểm hình dạng" âm thầm sửa dữ liệu. Vì vậy nới **đúng** trường này về `z.string()`;
 * mọi ràng buộc khác (enum status / priority, khuôn `dueDate`, kiểu các trường còn lại) giữ nguyên.
 */
const taskReadSchema = taskSchema.extend({ title: z.string() });

const taskListSchema = taskReadSchema.array();
// `activitySchema` không có trường nào chặt hơn DB: `type` là enum nhưng `server/activities.ts` đã
// loại bản ghi `type` lạ trước khi trả, `message` luôn được `activityFromRecord` điền sẵn.
const activityListSchema = activitySchema.array();

/** Tải toàn bộ công việc của người dùng (`GET /api/tasks`, không lọc): thẻ tự tổng hợp số liệu. */
export async function fetchTasks(signal?: AbortSignal): Promise<Task[]> {
  return fetchList(TASKS_PATH, taskListSchema, signal);
}

/** Tải nhật ký hoạt động gần nhất (`GET /api/activities?limit=`) cho biểu đồ 7 ngày. */
export async function fetchActivities(params: ActivitiesParams, signal?: AbortSignal): Promise<Activity[]> {
  return fetchList(activitiesUrl(params), activityListSchema, signal);
}

/**
 * Predicate `retry` của TanStack Query: server đã trả lời (`ActivityCardRequestError`, mọi mã) → không
 * thử lại, vì 401 / 4xx thử lại cũng vậy và 5xx đã là lỗi của server; chỉ lỗi mạng mới thử lại, tối đa 1 lần.
 */
export function shouldRetryActivityCard(failureCount: number, error: unknown): boolean {
  if (error instanceof ActivityCardRequestError) return false;
  return failureCount < MAX_NETWORK_RETRIES;
}
