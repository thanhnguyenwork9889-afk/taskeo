import { API_FALLBACK_MESSAGE, ApiEnvelopeError, isRecord, requestJson, withRequestTimeout } from "@/core/http/api-envelope";
import { withSafeUrl } from "@/modules/docs";
import { DOC_KINDS } from "@/shared/constants/labels";
import {
  API_READ_TIMEOUT_MS,
  API_WRITE_TIMEOUT_MESSAGE,
  API_WRITE_TIMEOUT_MS,
  GOOGLE_ROUTE_CLIENT_TIMEOUT_MS,
} from "@/shared/constants/timeouts";
import type { TaskFileItem } from "@/shared/types/types";
import { DRIVE_FILE_ID_PATTERN, isDriveUrl } from "@/shared/schemas/validation";

// Gọi API file Drive gắn vào công việc (T028) cho drawer ở chế độ configured (T033):
// `GET/POST /api/tasks/[id]/files`, `DELETE /api/tasks/[id]/files/[driveFileId]`.
// Mọi lỗi là `ApiEnvelopeError` (status + `error.code`), cùng lớp với `requestJson` và Picker token,
// để `taskFileErrorMessage` chỉ phải bắt một lớp. Hạn chờ lấy từ `shared/constants/timeouts` (T066); quá hạn →
// status 0, code `API_TIMEOUT_CODE` (xem `isApiTimeoutError`).

/** Đường dẫn `/api/tasks/<id>/files` (id được encode). */
export function taskFilesPath(taskId: string): string {
  return `/api/tasks/${encodeURIComponent(taskId)}/files`;
}

function isFilled(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * Kiểm hình dạng `TaskFileItem` nhận từ API. `driveFileId` phải khớp `DRIVE_FILE_ID_PATTERN` (phòng thủ nhiều
 * lớp: id đi vào đường dẫn DELETE); `url` phải null hoặc liên kết Drive HTTPS.
 */
export function isTaskFileItem(value: unknown): value is TaskFileItem {
  if (!isRecord(value)) return false;
  const { driveFileId, name, kind, url, createdAt } = value;
  const kindOk = typeof kind === "string" && (DOC_KINDS as readonly string[]).includes(kind);
  const urlOk = url === null || (typeof url === "string" && isDriveUrl(url));
  const idOk = typeof driveFileId === "string" && DRIVE_FILE_ID_PATTERN.test(driveFileId);
  return idOk && typeof name === "string" && kindOk && urlOk && typeof createdAt === "string";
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
 * File Drive đã gắn vào công việc (`GET /api/tasks/[id]/files`, mới gắn nhất trước). `signal` (của query) abort →
 * ném lại lỗi abort gốc (không đổi thành lỗi quá hạn).
 */
export async function fetchTaskFiles(taskId: string, signal?: AbortSignal): Promise<TaskFileItem[]> {
  return requestJson(taskFilesPath(taskId), { signal }, filesFromBody, { timeoutMs: API_READ_TIMEOUT_MS });
}

/**
 * Gắn file vào công việc (`POST /api/tasks/[id]/files { driveFileId }`, 201 `{ data: { file } }`).
 * Quá hạn thì file có thể đã được gắn.
 */
export async function postTaskFile(taskId: string, driveFileId: string): Promise<TaskFileItem> {
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ driveFileId }),
  };
  const timeoutMs = GOOGLE_ROUTE_CLIENT_TIMEOUT_MS["POST /api/tasks/[id]/files"];
  return requestJson(taskFilesPath(taskId), init, fileFromBody, { timeoutMs });
}

/** Phản hồi lỗi → `ApiEnvelopeError` theo envelope `{ error: { message, code } }`; body hỏng → câu mặc định. */
async function errorFromResponse(response: Response): Promise<ApiEnvelopeError> {
  const body: unknown = await response.json().catch(() => null);
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const message = isFilled(error.message) ? error.message : API_FALLBACK_MESSAGE;
  const code = typeof error.code === "string" ? error.code : undefined;
  return new ApiEnvelopeError(message, response.status, code);
}

/**
 * Bỏ gắn file (`DELETE /api/tasks/[id]/files/[driveFileId]`, 204 body rỗng). Gọi `fetch` trực tiếp vì
 * `requestJson` coi body rỗng là phản hồi sai hình dạng. Lỗi → `ApiEnvelopeError` như các hàm khác; hạn chờ
 * bọc cả đọc body lỗi (treo thì nút không bị khoá mãi, review R3).
 */
export async function deleteTaskFile(taskId: string, driveFileId: string): Promise<void> {
  const url = `${taskFilesPath(taskId)}/${encodeURIComponent(driveFileId)}`;
  const send = async (signal: AbortSignal) => {
    const response = await fetch(url, { method: "DELETE", headers: { Accept: "application/json" }, signal });
    if (!response.ok) throw await errorFromResponse(response);
  };
  await withRequestTimeout(send, { timeoutMs: API_WRITE_TIMEOUT_MS, message: API_WRITE_TIMEOUT_MESSAGE });
}
