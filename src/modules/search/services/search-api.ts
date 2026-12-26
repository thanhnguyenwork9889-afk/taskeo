import { z } from "zod";
import { isDriveFileItem } from "@/shared/utils/google/drive-files";
import type { DriveFileItem, Task } from "@/shared/types";
import { taskSchema } from "@/shared/schemas";
import { isRecord, requestJson } from "@/core/http/api-envelope";
import { GOOGLE_ROUTE_CLIENT_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { withSafeUrl } from "@/modules/docs";
import type { NamedOption } from "@/shared/types";
import { namedOptionsFromBody } from "./named-options";

// Gọi API cho hộp thoại tìm kiếm Ctrl+K ở chế độ configured: `GET /api/tasks` (không lọc), `GET /api/spaces`,
// `GET /api/projects`, `GET /api/files?limit=100`. Parser của từng nguồn:
// - `/api/tasks` → `Task[]` đầy đủ (`taskSchema` ở `shared/schemas/`), không phải bản rút gọn.
// - `/api/spaces`, `/api/projects` → `NamedOption[]` qua `namedOptionsFromBody` (`named-options.ts`).
// - `/api/files` → `DriveFileItem[]` qua `isDriveFileItem` ở `shared/utils/google/drive-files.ts`.

const TASKS_PATH = "/api/tasks";
const SPACES_PATH = "/api/spaces";
const PROJECTS_PATH = "/api/projects";
const FILES_PATH = "/api/files";

/** Số file Drive hộp thoại tìm kiếm tải về (bằng `FILE_LIST_MAX` của `GET /api/files`). */
export const SEARCH_FILE_LIMIT = 100;

/** Mô tả ở đường đọc: thiếu / `null` / sai kiểu → `""`. */
const readDescription = z
  .unknown()
  .optional()
  .transform((value) => (typeof value === "string" ? value : ""));

/** Schema đọc của công việc. */
const taskListSchema = taskSchema.extend({ title: z.string(), description: readDescription }).array();

/** `{ data: Task[] }` → danh sách công việc; một phần tử sai → cả phản hồi sai (`null`). */
function tasksFromBody(body: unknown): Task[] | null {
  if (!isRecord(body)) return null;
  const parsed = taskListSchema.safeParse(body.data);
  return parsed.success ? parsed.data : null;
}

/**
 * `{ data: { files: DriveFileItem[] } }` → danh sách file (url không phải Drive → `null`); sai hình dạng →
 * `null`.
 */
function filesFromBody(body: unknown): DriveFileItem[] | null {
  if (!isRecord(body) || !isRecord(body.data)) return null;
  const { files } = body.data;
  if (!Array.isArray(files)) return null;
  const safe: unknown[] = files.map(withSafeUrl);
  return safe.every(isDriveFileItem) ? safe : null;
}

/** Toàn bộ công việc của người dùng (`GET /api/tasks`, không lọc). */
export function fetchSearchTasks(signal?: AbortSignal): Promise<Task[]> {
  return requestJson(TASKS_PATH, { signal }, tasksFromBody);
}

/** Toàn bộ không gian của người dùng (`GET /api/spaces`). */
export function fetchSearchSpaces(signal?: AbortSignal): Promise<NamedOption[]> {
  return requestJson(SPACES_PATH, { signal }, namedOptionsFromBody);
}

/** Toàn bộ dự án của người dùng, mọi không gian (`GET /api/projects`). */
export function fetchSearchProjects(signal?: AbortSignal): Promise<NamedOption[]> {
  return requestJson(PROJECTS_PATH, { signal }, namedOptionsFromBody);
}

/** URL `GET /api/files` của hộp thoại tìm kiếm: chỉ `?limit=`, không lọc không gian / dự án / loại. */
function searchFilesUrl(): string {
  return `${FILES_PATH}?${new URLSearchParams({ limit: String(SEARCH_FILE_LIMIT) }).toString()}`;
}

/** File Drive mới sửa gần nhất (`GET /api/files?limit=100`); chỉ gọi khi user đã kết nối Drive. */
export function fetchSearchFiles(signal?: AbortSignal): Promise<DriveFileItem[]> {
  const timeoutMs = GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["GET /api/files"];
  return requestJson(searchFilesUrl(), { signal }, filesFromBody, { timeoutMs });
}
