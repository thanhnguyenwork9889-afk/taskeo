import { isDriveFileItem } from "@/shared/utils/drive-files";
import type { DocKind, DriveFileItem } from "@/shared/types/types";
import { isDriveUrl } from "@/shared/schemas/validation";
import { isTimeoutSignal } from "@/core/http/abort-signal";
import { ApiEnvelopeError, isRecord, requestJson } from "@/core/http/api-envelope";

// Gọi API cho hộp thoại tạo tài liệu ở chế độ configured (T017): `POST /api/files`
// (không gian / dự án lấy từ workspace). Code client không import
// `server/` hay phần server của `core/`, nên đây là bản gọn theo khuôn `drive-storage-api.ts`.
//
// T023 chuyển phần gọi API dùng chung (`requestJson`, lớp lỗi) sang
// `api-envelope.ts` và re-export ở đây dưới **đúng tên cũ**, nên T017 / T018 không phải sửa gì.
// `CreateDocRequestError` vẫn là **một lớp duy nhất** (chỉ đổi chỗ khai) để `instanceof` còn đúng.
export {
  ApiEnvelopeError as CreateDocRequestError,
  requestJson,
} from "@/core/http/api-envelope";

const FILES_PATH = "/api/files";
const TIMEOUT_MESSAGE = "Máy chủ phản hồi quá lâu";

/** Hạn chờ `POST /api/files` ở client; lớn hơn ca xấu phía server (≈ 50 s từ T036) để server kịp trả lỗi trước. */
export const CREATE_FILE_CLIENT_TIMEOUT_MS = 60_000;
/** `code` của `CreateDocRequestError` khi hết hạn chờ ở client (kèm `status` 0). */
export const CREATE_DOC_TIMEOUT_CODE = "timeout";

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
    if (isTimeoutSignal(signal)) throw new ApiEnvelopeError(TIMEOUT_MESSAGE, 0, CREATE_DOC_TIMEOUT_CODE);
    throw error;
  }
}

/** Giá trị form → body API: trim tên, bỏ `projectId` rỗng. Không sửa `values`. */
export function buildCreateFileBody(values: CreateFileFormValues): CreateFileBody {
  const base = { name: values.name.trim(), kind: values.kind, spaceId: values.spaceId };
  const projectId = values.projectId.trim();
  return projectId ? { ...base, projectId } : base;
}
