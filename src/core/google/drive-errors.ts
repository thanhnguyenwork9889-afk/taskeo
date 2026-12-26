import "server-only";

/**
 * `not_connected` / `scope_missing` là trạng thái bình thường.
 * `decrypt_failed` thường do sai TOKEN_ENCRYPTION_KEY: không coi là chưa kết nối, không xoá token, phải log.
 */
type DriveErrorKind =
  | "not_connected"
  | "scope_missing"
  | "revoked"
  | "decrypt_failed"
  | "timeout"
  | "aborted"
  | "google"
  | "unknown";

interface DriveErrorInfo {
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
 * `error_description`, header hay phần khác.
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
  if (name === "TokenDecryptError") return { kind: "decrypt_failed", name };

  const code = readString(error, "code");
  if (name === REQUEST_ABORTED || code === REQUEST_ABORTED) return { kind: "aborted", name: REQUEST_ABORTED };
  if (name && TIMEOUT_NAMES.has(name)) return { kind: "timeout", name };
  if (code && TIMEOUT_NAMES.has(code)) return { kind: "timeout", name: code };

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
 * Phân loại lỗi Drive / Calendar để log. Không đọc message / config / header / response (chứa token, URL,
 * body); ngoại lệ duy nhất là chuỗi `data.error`.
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

type DriveErrorLogFields =
  | { error: string; status?: number }
  | { error: "TokenDecryptError"; kind: "decrypt_failed"; hint: string };

/** Trường an toàn để log: tên lỗi đã phân loại và mã HTTP nếu có. */
export function driveErrorLogFields(error: unknown): DriveErrorLogFields {
  const info = classifyDriveError(error);
  if (info.kind === "decrypt_failed") {
    return { error: "TokenDecryptError", kind: "decrypt_failed", hint: DECRYPT_FAILED_HINT };
  }
  return info.status === undefined ? { error: info.name } : { error: info.name, status: info.status };
}

/** Lỗi gaxios 400 `invalid_grant`: refresh token bị Google thu hồi / hết hạn. */
export function isInvalidGrantError(error: unknown): boolean {
  return classifyDriveError(error).kind === "revoked";
}

/** Lỗi do client bỏ request (kể cả khi GaxiosError bọc lại). */
export function isRequestAbortedError(error: unknown): boolean {
  return classifyDriveError(error).kind === "aborted";
}

/**
 * Chưa kết nối / thiếu scope / token bị thu hồi là trạng thái người dùng cần (lại) kết nối, không log lỗi (sự
 * kiện thu hồi được log một lần ở nơi xoá token).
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

type DriveErrorReason =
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
 * Đọc `reason` của lỗi Google API (chỉ với lỗi gaxios), từ `response.data.error.errors[0].reason`, rồi
 * `errors[0].reason`.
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

/** Lỗi Google cho biết file không còn dùng được với app: 404, hoặc 403 không phải rate limit / hạn mức. */
export function isDriveFileUnavailable(error: unknown): boolean {
  const info = classifyDriveError(error);
  if (info.kind !== "google") return false;
  if (info.status === HTTP_NOT_FOUND) return true;
  return info.status === HTTP_FORBIDDEN && !isDriveRateLimitReason(driveErrorReason(error));
}
