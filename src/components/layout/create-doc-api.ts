import { isDriveFileItem } from "@/domain/drive-files";
import type { DocKind, DriveFileItem } from "@/domain/types";
import { isDriveUrl } from "@/domain/validation";
import { ApiEnvelopeError, isRecord, requestJson } from "./api-envelope";

// Gọi API cho hộp thoại tạo tài liệu ở chế độ configured (T017): `GET /api/spaces`,
// `GET /api/spaces/[id]/projects`, `POST /api/files`. `components/layout/` không được import
// `features/` hay `server/`, nên đây là bản gọn theo khuôn `drive-storage-api.ts`.
//
// T023 chuyển phần gọi API dùng chung (`requestJson`, lớp lỗi, predicate `retry`) sang
// `api-envelope.ts` và re-export ở đây dưới **đúng tên cũ**, nên T017 / T018 không phải sửa gì.
// `CreateDocRequestError` vẫn là **một lớp duy nhất** (chỉ đổi chỗ khai) để `instanceof` còn đúng.
export {
  ApiEnvelopeError as CreateDocRequestError,
  requestJson,
  shouldRetryApiQuery as shouldRetryCreateDocQuery,
} from "./api-envelope";

const SPACES_PATH = "/api/spaces";
const FILES_PATH = "/api/files";
const TIMEOUT_MESSAGE = "Máy chủ phản hồi quá lâu";

/** Hạn chờ `POST /api/files` ở client; lớn hơn ca xấu phía server (≈ 50 s từ T036) để server kịp trả lỗi trước. */
export const CREATE_FILE_CLIENT_TIMEOUT_MS = 60_000;
/** `code` của `CreateDocRequestError` khi hết hạn chờ ở client (kèm `status` 0). */
export const CREATE_DOC_TIMEOUT_CODE = "timeout";

/**
 * Một lựa chọn trong ô không gian / dự án, kèm mô tả.
 *
 * `description` ở đây vì hộp thoại tìm kiếm (T023) tìm cả theo mô tả không gian / dự án và dùng
 * **chính** parser này (`namedOptionsFromBody`) cho `GET /api/spaces` + `GET /api/projects`. Hai hộp
 * thoại **không** chia khoá cache (hộp thoại tìm kiếm có khoá riêng `["search", …]` — chia khoá mà
 * khác `queryFn` / lớp lỗi là bug, xem `query-keys.ts`), nên đây chỉ là chuyện dùng lại một parser.
 * Form tạo tài liệu bỏ qua trường này.
 */
export interface NamedOption {
  id: string;
  name: string;
  description: string;
}

export interface CreateFileFormValues {
  name: string;
  kind: DocKind;
  spaceId: string;
  /** `""` = không gắn dự án. */
  projectId: string;
}

/** Body `POST /api/files` (cùng hình dạng `CreateFileInput`). */
export interface CreateFileBody {
  name: string;
  kind: DocKind;
  spaceId: string;
  projectId?: string;
}

/** Một hàng `{ id, name }` → lựa chọn; thiếu `id` / `name` hoặc sai kiểu → `null`. */
function toNamedOption(item: unknown): NamedOption | null {
  if (!isRecord(item) || typeof item.id !== "string" || typeof item.name !== "string") return null;
  const description = typeof item.description === "string" ? item.description : "";
  return { id: item.id, name: item.name, description };
}

/**
 * `{ data: [{ id, name, description?, ... }] }` → `NamedOption[]`; sai hình dạng → `null`.
 *
 * Đường **đọc**, nên không chặt hơn DB: `name` chỉ cần là chuỗi (không `trim` / `min` / `max`), và
 * `description` thiếu hoặc sai kiểu chỉ thành `""` chứ không làm cả phản hồi sai hình dạng — một
 * hàng lạ không được giết cả hộp thoại (bài học T022). `search-api.ts` dùng lại đúng hàm này, nên
 * hai hộp thoại không bao giờ lệch hình dạng `NamedOption`.
 */
export function namedOptionsFromBody(body: unknown): NamedOption[] | null {
  if (!isRecord(body) || !Array.isArray(body.data)) return null;
  const items: unknown[] = body.data;
  const options: NamedOption[] = [];
  for (const item of items) {
    const option = toNamedOption(item);
    if (option === null) return null;
    options.push(option);
  }
  return options;
}

/** `url` là chuỗi nhưng không phải Drive → `null` (bản sao); giá trị khác giữ nguyên để `isDriveFileItem` kiểm. */
export function withSafeUrl(file: unknown): unknown {
  if (!isRecord(file) || typeof file.url !== "string" || isDriveUrl(file.url)) return file;
  return { ...file, url: null };
}

/**
 * `{ data: { file } }` → file (url không phải Drive → `null`); sai hình dạng (kể cả thiếu / sai kiểu
 * `shortcut`) → `null`. Dùng chung cho `POST /api/files` và `POST /api/files/attach`.
 */
export function fileFromBody(body: unknown): DriveFileItem | null {
  if (!isRecord(body) || !isRecord(body.data)) return null;
  const file = withSafeUrl(body.data.file);
  return isDriveFileItem(file) ? file : null;
}

/** Không gian của người dùng từ DB (`GET /api/spaces`). */
export function fetchApiSpaces(signal?: AbortSignal): Promise<NamedOption[]> {
  return requestJson(SPACES_PATH, { signal }, namedOptionsFromBody);
}

/** Dự án của một không gian (`GET /api/spaces/[id]/projects`). */
export function fetchApiProjects(spaceId: string, signal?: AbortSignal): Promise<NamedOption[]> {
  return requestJson(`${SPACES_PATH}/${encodeURIComponent(spaceId)}/projects`, { signal }, namedOptionsFromBody);
}

function isTimeout(signal: AbortSignal): boolean {
  return signal.aborted && signal.reason instanceof DOMException && signal.reason.name === "TimeoutError";
}

/**
 * Tạo file Google trống trong thư mục Drive (`POST /api/files`, 201 `{ data: { file } }`). Quá `timeoutMs`
 * → `CreateDocRequestError` status 0, code `CREATE_DOC_TIMEOUT_CODE` (file có thể đã được tạo).
 */
export async function postDriveFile(
  body: CreateFileBody,
  { timeoutMs = CREATE_FILE_CLIENT_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<DriveFileItem> {
  const signal = AbortSignal.timeout(timeoutMs);
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  };
  try {
    return await requestJson(FILES_PATH, init, fileFromBody);
  } catch (error) {
    if (isTimeout(signal)) throw new ApiEnvelopeError(TIMEOUT_MESSAGE, 0, CREATE_DOC_TIMEOUT_CODE);
    throw error;
  }
}

/** Giá trị form → body API: trim tên, bỏ `projectId` rỗng. Không sửa `values`. */
export function buildCreateFileBody(values: CreateFileFormValues): CreateFileBody {
  const base = { name: values.name.trim(), kind: values.kind, spaceId: values.spaceId };
  const projectId = values.projectId.trim();
  return projectId ? { ...base, projectId } : base;
}
