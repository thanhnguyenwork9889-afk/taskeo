import type { z } from "zod";
import {
  API_FALLBACK_MESSAGE,
  ApiEnvelopeError,
  isRecord,
  requestJson,
  shouldRetryApiQuery,
  withRequestTimeout,
} from "@/core/http/api-envelope";
import { WORKSPACE_QUERY_KEYS } from "@/shared/constants/query-keys";
import { API_WRITE_TIMEOUT_MESSAGE, WORKSPACE_WRITE_TIMEOUT_MS } from "@/shared/constants/timeouts";
import type { Activity, Project, Space, Task } from "@/shared/types/types";
import { ACTIVITY_LIST_MAX, activitySchema, projectReadSchema, spaceReadSchema, taskReadSchema } from "@/shared/schemas/validation";
import type { WorkspaceRequest } from "../services/workspace-sync";

// Lớp gọi API của workspace ở chế độ configured (T029): tải 4 danh sách (`GET /api/spaces`,
// `/api/projects`, `/api/tasks`, `/api/activities?limit=200`) và gửi request ghi do
// `modules/workspace/services/workspace-sync.ts` dựng sẵn. Không React, không import `server/`.
//
// Tầng: `store/` import `core/http/api-envelope` (và `query-keys`) — lint cho phép, nhưng
// đây là chiều ngược (store vốn ở dưới layout). Chấp nhận để mọi lỗi đi qua **một** lớp
// `ApiEnvelopeError`: `instanceof` ở AppShell / provider / thẻ Hoạt động không bắt chéo hụt. Ghi ở docs 04.
//
// Khoá query là `WORKSPACE_QUERY_KEYS` (riêng, không dùng chung cache với thẻ Hoạt động hay Ctrl+K,
// xem `query-keys.ts`). `data` của cả 4 route GET là **mảng trực tiếp**.

const SPACES_PATH = "/api/spaces";
const PROJECTS_PATH = "/api/projects";
const TASKS_PATH = "/api/tasks";
const ACTIVITIES_PATH = "/api/activities";

/** 60 s, như thẻ Hoạt động: đổi trang qua lại không gọi lại API; ghi xong thì đã invalidate. */
export const WORKSPACE_STALE_TIME_MS = 60_000;

/** Số hoạt động tải về: trần cứng của `GET /api/activities` (`ACTIVITY_LIST_MAX`). */
export const WORKSPACE_ACTIVITY_LIMIT = ACTIVITY_LIST_MAX;

const spaceListSchema = spaceReadSchema.array();
const projectListSchema = projectReadSchema.array();
const taskListSchema = taskReadSchema.array();
const activityListSchema = activitySchema.array();

/** `{ data: … }` → `data` đã kiểm bằng schema; sai hình dạng → `null` (requestJson ném lỗi malformed). */
function dataParser<T>(schema: z.ZodType<T>): (body: unknown) => T | null {
  return (body) => {
    if (!isRecord(body)) return null;
    const parsed = schema.safeParse(body.data);
    return parsed.success ? parsed.data : null;
  };
}

function activitiesUrl(): string {
  return `${ACTIVITIES_PATH}?${new URLSearchParams({ limit: String(WORKSPACE_ACTIVITY_LIMIT) }).toString()}`;
}

/** Mọi không gian của người dùng (`GET /api/spaces`). */
export function fetchWorkspaceSpaces(signal?: AbortSignal): Promise<Space[]> {
  return requestJson(SPACES_PATH, { signal }, dataParser(spaceListSchema));
}

/** Mọi dự án của người dùng, mọi không gian (`GET /api/projects`). */
export function fetchWorkspaceProjects(signal?: AbortSignal): Promise<Project[]> {
  return requestJson(PROJECTS_PATH, { signal }, dataParser(projectListSchema));
}

/** Mọi công việc của người dùng (`GET /api/tasks`, không lọc). */
export function fetchWorkspaceTasks(signal?: AbortSignal): Promise<Task[]> {
  return requestJson(TASKS_PATH, { signal }, dataParser(taskListSchema));
}

/** Nhật ký hoạt động mới nhất (`GET /api/activities?limit=200`). */
export function fetchWorkspaceActivities(signal?: AbortSignal): Promise<Activity[]> {
  return requestJson(activitiesUrl(), { signal }, dataParser(activityListSchema));
}

type QueryFnContext = { signal: AbortSignal };

function listQuery<K extends readonly string[], T>(
  queryKey: K,
  fetcher: (signal?: AbortSignal) => Promise<T[]>,
  refetchOnWindowFocus: () => boolean,
) {
  return {
    queryKey,
    queryFn: ({ signal }: QueryFnContext): Promise<T[]> => fetcher(signal),
    retry: shouldRetryApiQuery,
    staleTime: WORKSPACE_STALE_TIME_MS,
    refetchOnWindowFocus,
  };
}

/**
 * Bốn query của workspace theo thứ tự cố định `[spaces, projects, tasks, activities]`, dùng thẳng
 * với `useQueries({ queries: workspaceQueryOptions() })`. 4xx không thử lại (`shouldRetryApiQuery`).
 *
 * Quay lại tab thì tải lại danh sách đã quá `staleTime` (T132), trừ khi `canRefetchOnFocus` trả `false`.
 */
export function workspaceQueryOptions(canRefetchOnFocus: () => boolean = () => true) {
  return [
    listQuery(WORKSPACE_QUERY_KEYS.spaces, fetchWorkspaceSpaces, canRefetchOnFocus),
    listQuery(WORKSPACE_QUERY_KEYS.projects, fetchWorkspaceProjects, canRefetchOnFocus),
    listQuery(WORKSPACE_QUERY_KEYS.tasks, fetchWorkspaceTasks, canRefetchOnFocus),
    listQuery(WORKSPACE_QUERY_KEYS.activities, fetchWorkspaceActivities, canRefetchOnFocus),
  ] as const;
}

function requestInit(request: WorkspaceRequest): RequestInit {
  if (request.body === undefined) return { method: request.method };
  return { method: request.method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(request.body) };
}

/** Lỗi từ phản hồi không OK; body không phải JSON / thiếu `error.message` → thông điệp chung. */
async function errorFromResponse(response: Response): Promise<ApiEnvelopeError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Body rỗng / không phải JSON: dùng thông điệp chung.
  }
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const message = typeof error.message === "string" && error.message.trim() ? error.message : API_FALLBACK_MESSAGE;
  const code = typeof error.code === "string" ? error.code : undefined;
  return new ApiEnvelopeError(message, response.status, code);
}

/**
 * Gửi một request ghi (POST / PATCH / DELETE) do `modules/workspace/services/workspace-sync.ts` dựng.
 * - Có `schema`: đọc envelope bằng `requestJson`, trả `data` đã parse (bản ghi vừa tạo / sửa).
 * - Không `schema` (DELETE → 204 body rỗng): chỉ cần mã OK, không đọc body. `requestJson` không dùng
 *   được ở đây vì body rỗng bị coi là JSON hỏng → malformed.
 * Mã không OK → `ApiEnvelopeError` mang `error.message` của API (409 trùng tên, 400…).
 * Cả hai nhánh có hạn `WORKSPACE_WRITE_TIMEOUT_MS`; quá hạn → câu "có thể đã được lưu" (T066).
 */
export function sendWorkspaceRequest(request: WorkspaceRequest): Promise<void>;
export function sendWorkspaceRequest<T>(request: WorkspaceRequest, schema: z.ZodType<T>): Promise<T>;
export async function sendWorkspaceRequest<T>(request: WorkspaceRequest, schema?: z.ZodType<T>): Promise<T | void> {
  const init = requestInit(request);
  const timeoutMs = WORKSPACE_WRITE_TIMEOUT_MS;
  if (schema) return requestJson(request.url, init, dataParser(schema), { timeoutMs });
  const send = async (signal: AbortSignal): Promise<void> => {
    const headers = { Accept: "application/json", ...init.headers };
    const response = await fetch(request.url, { ...init, headers, signal });
    if (!response.ok) throw await errorFromResponse(response);
  };
  return withRequestTimeout(send, { timeoutMs, message: API_WRITE_TIMEOUT_MESSAGE });
}

/**
 * Câu báo lỗi cho người dùng sau một thao tác ghi / tải: `ApiEnvelopeError` → thông điệp của API
 * (đã có sẵn câu chung khi API không gửi gì dùng được); lỗi khác (mạng…) → `fallback`.
 */
export function workspaceErrorMessage(error: unknown, fallback: string = API_FALLBACK_MESSAGE): string {
  if (error instanceof ApiEnvelopeError && error.message.trim()) return error.message;
  if (error instanceof ApiEnvelopeError) return API_FALLBACK_MESSAGE;
  return fallback;
}

/** Phiên hết hạn / chưa đăng nhập: provider chuyển sang luồng `/login` (T026). */
export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiEnvelopeError && error.status === 401;
}

/** `status` / `code` của lỗi API để nơi gọi rẽ nhánh (vd. 409); lỗi khác (mạng…) → `{}`. */
export function workspaceErrorDetails(error: unknown): { status?: number; code?: string } {
  if (!(error instanceof ApiEnvelopeError)) return {};
  return error.code === undefined ? { status: error.status } : { status: error.status, code: error.code };
}
