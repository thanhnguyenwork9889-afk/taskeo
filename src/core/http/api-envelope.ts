// Lớp gọi API dùng chung của `components/layout`: gửi request, đọc envelope `{ data, error }`,
// lỗi có `status` / `code`, predicate `retry` của TanStack Query. Tách ra từ `create-doc-api.ts`
// (T017) khi hộp thoại tìm kiếm T023 cần đúng lớp này — `create-doc-api.ts` re-export dưới tên cũ
// nên T017 / T018 không phải sửa gì. Ở đây không có gì biết về nghiệp vụ của một hộp thoại cụ thể.
//
// Tên lớp là `ApiEnvelopeError`, **không** `ApiRequestError`: `modules/docs/services/drive-files-api.ts`
// đã có một lớp khác mang đúng tên đó (`components/layout` không được import `features/` nên hai
// lớp buộc phải rời nhau). Hai lớp rời nhau mà trùng tên là bẫy: `instanceof` bắt chéo luôn
// `false` mà không báo gì. Lỗi đi qua `requestJson` thì bắt bằng lớp của file này.

/** Câu thông báo khi API không trả `error.message` dùng được (kể cả body không phải JSON). */
export const API_FALLBACK_MESSAGE = "Không gọi được máy chủ";
/** Câu thông báo khi phản hồi 2xx nhưng sai hình dạng (JSON hỏng hoặc `parse` trả `null`). */
export const API_MALFORMED_MESSAGE = "Phản hồi từ máy chủ không hợp lệ";
const MAX_NETWORK_RETRIES = 1;

/** Lỗi khi API trả mã không OK hoặc phản hồi sai hình dạng. */
export class ApiEnvelopeError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    // `name` giữ nguyên chuỗi của T017: nó đã đi vào test của hộp thoại tạo tài liệu / gắn tài liệu
    // và có thể xuất hiện trong log. Đổi chuỗi này là việc dọn riêng, không thuộc T023.
    this.name = "CreateDocRequestError";
    this.status = status;
    this.code = code;
  }
}

/** Object thuần (không phải mảng, không phải null) — guard dùng chung cho mọi hàm đọc body. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorFromBody(body: unknown, status: number): ApiEnvelopeError {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const message = typeof error.message === "string" && error.message.trim() ? error.message : API_FALLBACK_MESSAGE;
  const code = typeof error.code === "string" ? error.code : undefined;
  return new ApiEnvelopeError(message, status, code);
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
 * Gửi request, đọc envelope `{ data, error }`; mã không OK / JSON hỏng / `parse` trả `null` →
 * `ApiEnvelopeError` (status, `error.code` nếu có). Luôn gửi `Accept: application/json`.
 */
export async function requestJson<T>(url: string, init: RequestInit, parse: (body: unknown) => T | null): Promise<T> {
  const response = await fetch(url, { ...init, headers: { Accept: "application/json", ...init.headers } });
  const body = await readBody(response, init.signal ?? undefined);
  if (!response.ok) throw errorFromBody(body.ok ? body.value : null, response.status);
  const value = body.ok ? parse(body.value) : null;
  if (value === null) throw new ApiEnvelopeError(API_MALFORMED_MESSAGE, response.status);
  return value;
}

/** Predicate `retry` của TanStack Query: 4xx không thử lại; 5xx / lỗi mạng thử lại tối đa 1 lần. */
export function shouldRetryApiQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiEnvelopeError && error.status >= 400 && error.status < 500) return false;
  return failureCount < MAX_NETWORK_RETRIES;
}
