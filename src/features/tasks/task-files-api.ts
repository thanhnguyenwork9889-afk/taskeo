import { isTimeoutSignal, withEitherSignal } from "@/core/http/abort-signal";
import { API_FALLBACK_MESSAGE, ApiEnvelopeError, isRecord, requestJson } from "@/core/http/api-envelope";
import { CREATE_DOC_TIMEOUT_CODE, withSafeUrl } from "@/components/layout/create-doc-api";
import { DOC_KINDS } from "@/shared/constants/labels";
import type { TaskFileItem } from "@/shared/types/types";
import { isDriveUrl } from "@/shared/schemas/validation";

// Gọi API file Drive gắn vào công việc (T028) cho drawer ở chế độ configured (T033):
// `GET/POST /api/tasks/[id]/files`, `DELETE /api/tasks/[id]/files/[driveFileId]`.
// Mọi lỗi là `ApiEnvelopeError` (status + `error.code`), cùng lớp với `requestJson` và Picker token,
// để `taskFileErrorMessage` chỉ phải bắt một lớp.

/** Hạn chờ `POST /api/tasks/[id]/files` ở client; lớn hơn tổng hạn phía server khi gọi Google. */
export const TASK_FILE_CLIENT_TIMEOUT_MS = 45_000;
/** Hạn chờ `DELETE /api/tasks/[id]/files/[driveFileId]` ở client; server chỉ xoá bản ghi DB, không gọi Google. */
export const TASK_FILE_DETACH_TIMEOUT_MS = 15_000;
/**
 * Hạn chờ `GET /api/tasks/[id]/files` ở client (T042). Route chỉ đọc DB, không gọi Google; query còn được thử
 * lại 1 lần khi lỗi mạng / quá hạn nên lấy 10 s (nhỏ hơn 15 s của DELETE).
 */
export const TASK_FILES_LOAD_TIMEOUT_MS = 10_000;
const TIMEOUT_MESSAGE = "Máy chủ phản hồi quá lâu";

/** Đường dẫn `/api/tasks/<id>/files` (id được encode). */
export function taskFilesPath(taskId: string): string {
  return `/api/tasks/${encodeURIComponent(taskId)}/files`;
}

function isFilled(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** Kiểm hình dạng `TaskFileItem` nhận từ API. `url` phải null hoặc liên kết Drive HTTPS. */
export function isTaskFileItem(value: unknown): value is TaskFileItem {
  if (!isRecord(value)) return false;
  const { driveFileId, name, kind, url, createdAt } = value;
  const kindOk = typeof kind === "string" && (DOC_KINDS as readonly string[]).includes(kind);
  const urlOk = url === null || (typeof url === "string" && isDriveUrl(url));
  return isFilled(driveFileId) && typeof name === "string" && kindOk && urlOk && typeof createdAt === "string";
}

/** Một phần tử thô → `TaskFileItem` (url lạ → `null`); sai hình dạng → `null`. */
function toTaskFileItem(raw: unknown): TaskFileItem | null {
  const file = withSafeUrl(raw);
  return isTaskFileItem(file) ? file : null;
}

/** `{ data: { files: [...] } }` → danh sách; một phần tử sai hình dạng → cả phản hồi `null`. */
function filesFromBody(body: unknown): TaskFileItem[] | null {
  if (!isRecord(body) || !isRecord(body.data) || !Array.isArray(body.data.files)) return null;
  const items: unknown[] = body.data.files;
  const files = items.map(toTaskFileItem);
  return files.every((file) => file !== null) ? files : null;
}

/** `{ data: { file } }` → file; sai hình dạng → `null`. */
function fileFromBody(body: unknown): TaskFileItem | null {
  if (!isRecord(body) || !isRecord(body.data)) return null;
  return toTaskFileItem(body.data.file);
}

/**
 * File Drive đã gắn vào công việc (`GET /api/tasks/[id]/files`, mới gắn nhất trước). `signal` (của query) được
 * gộp với hạn `timeoutMs`. Quá hạn → `ApiEnvelopeError` status 0, code `CREATE_DOC_TIMEOUT_CODE`; `signal` ngoài
 * abort → ném lại lỗi abort gốc (không đổi thành lỗi quá hạn).
 */
export async function fetchTaskFiles(
  taskId: string,
  signal?: AbortSignal,
  { timeoutMs = TASK_FILES_LOAD_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<TaskFileItem[]> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const request = (combined: AbortSignal) => requestJson(taskFilesPath(taskId), { signal: combined }, filesFromBody);
  try {
    return await (signal ? withEitherSignal(signal, timeout, request) : request(timeout));
  } catch (error) {
    if (!signal?.aborted && isTimeoutSignal(timeout)) throw new ApiEnvelopeError(TIMEOUT_MESSAGE, 0, CREATE_DOC_TIMEOUT_CODE);
    throw error;
  }
}

/**
 * Gắn file vào công việc (`POST /api/tasks/[id]/files { driveFileId }`, 201 `{ data: { file } }`).
 * Quá `timeoutMs` → `ApiEnvelopeError` status 0, code `CREATE_DOC_TIMEOUT_CODE` (file có thể đã gắn).
 */
export async function postTaskFile(
  taskId: string,
  driveFileId: string,
  { timeoutMs = TASK_FILE_CLIENT_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<TaskFileItem> {
  const signal = AbortSignal.timeout(timeoutMs);
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ driveFileId }),
    signal,
  };
  try {
    return await requestJson(taskFilesPath(taskId), init, fileFromBody);
  } catch (error) {
    if (isTimeoutSignal(signal)) throw new ApiEnvelopeError(TIMEOUT_MESSAGE, 0, CREATE_DOC_TIMEOUT_CODE);
    throw error;
  }
}

/** Phản hồi lỗi → `ApiEnvelopeError` theo envelope `{ error: { message, code } }`; body hỏng → câu mặc định. */
async function errorFromResponse(response: Response): Promise<ApiEnvelopeError> {
  const body: unknown = await response.json().catch(() => null);
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const message = isFilled(error.message) ? error.message : API_FALLBACK_MESSAGE;
  const code = typeof error.code === "string" ? error.code : undefined;
  return new ApiEnvelopeError(message, response.status, code);
}

/** `fetch` có hạn chờ; quá hạn → `ApiEnvelopeError` status 0, code `CREATE_DOC_TIMEOUT_CODE`. */
async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    return await fetch(url, { ...init, signal });
  } catch (error) {
    if (isTimeoutSignal(signal)) throw new ApiEnvelopeError(TIMEOUT_MESSAGE, 0, CREATE_DOC_TIMEOUT_CODE);
    throw error;
  }
}

/**
 * Bỏ gắn file (`DELETE /api/tasks/[id]/files/[driveFileId]`, 204 body rỗng). Gọi `fetch` trực tiếp vì
 * `requestJson` coi body rỗng là phản hồi sai hình dạng. Lỗi → `ApiEnvelopeError` như các hàm khác; quá
 * `timeoutMs` → status 0, code `CREATE_DOC_TIMEOUT_CODE` (treo thì nút không bị khoá mãi, review R3).
 */
export async function deleteTaskFile(
  taskId: string,
  driveFileId: string,
  { timeoutMs = TASK_FILE_DETACH_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<void> {
  const url = `${taskFilesPath(taskId)}/${encodeURIComponent(driveFileId)}`;
  const response = await fetchWithTimeout(url, { method: "DELETE", headers: { Accept: "application/json" } }, timeoutMs);
  if (!response.ok) throw await errorFromResponse(response);
}
