import "server-only";

/**
 * - `not_connected` / `scope_missing`: chưa kết nối / thiếu scope (trạng thái bình thường).
 * - `revoked`: Google từ chối refresh token (`400 invalid_grant`: người dùng gỡ quyền, đổi mật khẩu,
 *   token hết hạn). Đối xử như `not_connected`.
 * - `decrypt_failed`: không giải mã được token đã lưu (`TokenDecryptError` của `crypto.ts`: thường do
 *   `TOKEN_ENCRYPTION_KEY` bị đổi, hoặc dữ liệu hỏng). **Không** silent, **không** coi là
 *   `not_connected` và không xoá token (đặt nhầm khoá sẽ ngắt Google của mọi người dùng); route trả
 *   lỗi như `unknown`, log có thêm `kind` + `hint`.
 * - `aborted`: request bị client bỏ (`RequestAbortedError` của `deadline.ts`). Không phải quá hạn,
 *   không phải lỗi của Google, **không** coi là `not_connected` (không nằm trong `isSilentDriveError`
 *   vì các service đổi nhóm đó thành `not_connected`).
 * - `timeout`, `google` (lỗi gaxios khác), `unknown`.
 */
export type DriveErrorKind =
  | "not_connected"
  | "scope_missing"
  | "revoked"
  | "decrypt_failed"
  | "timeout"
  | "aborted"
  | "google"
  | "unknown";

export interface DriveErrorInfo {
  kind: DriveErrorKind;
  name: string;
  status?: number;
}

/** Symbol gaxios 8 gắn lên mọi GaxiosError: `Symbol.for(\`${pkg.name}-gaxios-error\`)`. */
const GAXIOS_ERROR_SYMBOL = Symbol.for("gaxios-gaxios-error");
const TIMEOUT_NAMES = new Set(["TimeoutError", "AbortError"]);
/** `name` và `code` của `RequestAbortedError`; nhận theo chuỗi như các lớp lỗi khác ở đây. */
const REQUEST_ABORTED = "RequestAbortedError";
/** Mã lỗi OAuth (RFC 6749 §5.2) Google trả khi refresh token bị thu hồi / hết hạn. */
const INVALID_GRANT = "invalid_grant";

function readString(obj: object, key: "name" | "code"): string | undefined {
  const value: unknown = (obj as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

function validStatus(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599
    ? value
    : undefined;
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
}

/**
 * `response.data.error === "invalid_grant"`: chỉ đọc đúng chuỗi đó rồi so với hằng, không đọc
 * `error_description`, header hay phần khác. Getter ném → `false`.
 */
function hasInvalidGrantBody(error: object): boolean {
  try {
    return field(field(field(error, "response"), "data"), "error") === INVALID_GRANT;
  } catch {
    return false;
  }
}

function classify(error: unknown): DriveErrorInfo {
  if (typeof error !== "object" || error === null) return { kind: "unknown", name: "UnknownError" };

  const name = readString(error, "name");
  if (name === "GoogleNotConnectedError") return { kind: "not_connected", name };
  if (name === "GoogleScopeMissingError") return { kind: "scope_missing", name };
  // Nhận theo name, không import lớp từ crypto.ts (giống GoogleNotConnectedError).
  if (name === "TokenDecryptError") return { kind: "decrypt_failed", name };

  const code = readString(error, "code");
  if (name === REQUEST_ABORTED || code === REQUEST_ABORTED) return { kind: "aborted", name: REQUEST_ABORTED };
  if (name && TIMEOUT_NAMES.has(name)) return { kind: "timeout", name };
  if (code && TIMEOUT_NAMES.has(code)) return { kind: "timeout", name: code };

  // GaxiosError mang config.headers.Authorization, config.url, response: chỉ kiểm tra
  // sự có mặt của `config` bằng `in`, chỉ đọc `status` (và với 400, đúng chuỗi
  // `response.data.error`).
  const rawStatus: unknown = (error as Record<string, unknown>).status;
  const isGaxios =
    GAXIOS_ERROR_SYMBOL in error || (typeof rawStatus === "number" && "config" in error);
  if (isGaxios) {
    const status = validStatus(rawStatus);
    if (status === 400 && hasInvalidGrantBody(error)) return { kind: "revoked", name: "InvalidGrant", status };
    return status === undefined
      ? { kind: "google", name: "GaxiosError" }
      : { kind: "google", name: "GaxiosError", status };
  }

  if (error instanceof Error && name) return { kind: "unknown", name };
  return { kind: "unknown", name: "UnknownError" };
}

/**
 * Phân loại lỗi khi gọi Drive / Calendar để log ngắn gọn. Chỉ đọc `name`, `code`, `status` và
 * kiểm tra có mặt symbol gaxios / `config`; với lỗi gaxios 400 đọc thêm đúng chuỗi
 * `response.data.error` để so với `"invalid_grant"` (→ `revoked`). Không bao giờ đọc `message`,
 * `config`, header hay phần khác của `response` (có thể chứa token, URL, body). Không bao giờ ném.
 * Cần `reason` thì dùng `driveErrorReason` (chỉ đọc đúng chuỗi đó, lọc theo danh sách cố định).
 */
export function classifyDriveError(error: unknown): DriveErrorInfo {
  try {
    return classify(error);
  } catch {
    return { kind: "unknown", name: "UnknownError" };
  }
}

/** Gợi ý cố định trong log khi không giải mã được token (không chứa dữ liệu nào của lỗi). */
const DECRYPT_FAILED_HINT = "Không giải mã được token Google — kiểm tra TOKEN_ENCRYPTION_KEY";

export type DriveErrorLogFields =
  | { error: string; status?: number }
  | { error: "TokenDecryptError"; kind: "decrypt_failed"; hint: string };

/**
 * Trường an toàn để log: tên lỗi đã phân loại và mã HTTP nếu có. Riêng `decrypt_failed` thêm
 * `kind` và `hint` cố định để log nói rõ nguyên nhân; các kind khác giữ nguyên hình dạng.
 */
export function driveErrorLogFields(error: unknown): DriveErrorLogFields {
  const info = classifyDriveError(error);
  if (info.kind === "decrypt_failed") {
    return { error: "TokenDecryptError", kind: "decrypt_failed", hint: DECRYPT_FAILED_HINT };
  }
  return info.status === undefined ? { error: info.name } : { error: info.name, status: info.status };
}

/**
 * Lỗi gaxios 400 `invalid_grant`: refresh token bị Google thu hồi / hết hạn. Hàm thuần, không
 * bao giờ ném; dùng chung luật nhận diện với `classifyDriveError`.
 */
export function isInvalidGrantError(error: unknown): boolean {
  return classifyDriveError(error).kind === "revoked";
}

/** Lỗi do client bỏ request (kể cả khi GaxiosError bọc lại). Hàm thuần, không bao giờ ném. */
export function isRequestAbortedError(error: unknown): boolean {
  return classifyDriveError(error).kind === "aborted";
}

/**
 * Chưa kết nối / thiếu scope / token bị thu hồi là trạng thái người dùng cần (lại) kết nối,
 * không log lỗi (sự kiện thu hồi được log một lần ở nơi xoá token). `decrypt_failed` không thuộc
 * nhóm này: đó là lỗi cấu hình / dữ liệu phía server, phải log.
 */
export function isSilentDriveError(kind: DriveErrorKind): boolean {
  return kind === "not_connected" || kind === "scope_missing" || kind === "revoked";
}

/** `reason` 403 do quyền truy cập file (với `drive.file`: file chưa được cấp cho app). */
const DRIVE_PERMISSION_REASONS = ["forbidden", "insufficientFilePermissions", "appNotAuthorizedToFile"] as const;

/** `reason` của lỗi 400 (request sai): chỉ để chẩn đoán trong log. */
const DRIVE_BAD_REQUEST_REASONS = ["badRequest", "invalid", "invalidParameter", "required", "fieldNotWritable"] as const;

/** `reason` do giới hạn tốc độ / hạn mức: lỗi tạm thời, không phải lỗi của file đích. */
const DRIVE_RATE_LIMIT_REASONS = [
  "rateLimitExceeded",
  "userRateLimitExceeded",
  "dailyLimitExceeded",
  "quotaExceeded",
  "sharingRateLimitExceeded",
] as const;

export type DriveErrorReason =
  | (typeof DRIVE_PERMISSION_REASONS)[number]
  | (typeof DRIVE_RATE_LIMIT_REASONS)[number]
  | (typeof DRIVE_BAD_REQUEST_REASONS)[number];

const KNOWN_REASONS: ReadonlySet<string> = new Set([...DRIVE_PERMISSION_REASONS, ...DRIVE_RATE_LIMIT_REASONS, ...DRIVE_BAD_REQUEST_REASONS]);
const RATE_LIMIT_REASONS: ReadonlySet<string> = new Set(DRIVE_RATE_LIMIT_REASONS);

function isKnownReason(value: unknown): value is DriveErrorReason {
  return typeof value === "string" && KNOWN_REASONS.has(value);
}

function firstReason(errors: unknown): unknown {
  return Array.isArray(errors) && errors.length > 0 ? field(errors[0], "reason") : undefined;
}

/**
 * Đọc `reason` của lỗi Google API (chỉ với lỗi gaxios), từ `response.data.error.errors[0].reason`,
 * rồi `errors[0].reason`. Chỉ đọc đúng chuỗi `reason`, không đọc `message` / `config` / header.
 * Chỉ trả giá trị nằm trong danh sách cố định (`DriveErrorReason`) nên an toàn để log; reason
 * lạ, thiếu, không phải chuỗi → `undefined`. Lỗi `revoked` (không còn là kind `google`) → `undefined`.
 * Không bao giờ ném.
 */
export function driveErrorReason(error: unknown): DriveErrorReason | undefined {
  try {
    if (classifyDriveError(error).kind !== "google") return undefined;
    const fromResponse = firstReason(field(field(field(field(error, "response"), "data"), "error"), "errors"));
    if (fromResponse !== undefined) return isKnownReason(fromResponse) ? fromResponse : undefined;
    const fromError = firstReason(field(error, "errors"));
    return isKnownReason(fromError) ? fromError : undefined;
  } catch {
    return undefined;
  }
}

/** Reason thuộc nhóm giới hạn tốc độ / hạn mức (lỗi tạm thời). */
export function isDriveRateLimitReason(reason: DriveErrorReason | undefined): boolean {
  return reason !== undefined && RATE_LIMIT_REASONS.has(reason);
}

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;

/**
 * Lỗi Google cho biết file không còn dùng được với app: 404, hoặc 403 không phải rate limit / hạn
 * mức. Với scope `drive.file`, 403 còn lại (reason quyền, reason lạ hay không có reason) gần như
 * luôn là file chưa / không còn được cấp cho app. Chỉ áp cho lỗi gaxios (kind `google`); lỗi khác,
 * kể cả đối tượng thường có `status: 404`, → `false`. Không bao giờ ném.
 */
export function isDriveFileUnavailable(error: unknown): boolean {
  const info = classifyDriveError(error);
  if (info.kind !== "google") return false;
  if (info.status === HTTP_NOT_FOUND) return true;
  return info.status === HTTP_FORBIDDEN && !isDriveRateLimitReason(driveErrorReason(error));
}
