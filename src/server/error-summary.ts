import "server-only";

/**
 * Tóm tắt lỗi để ghi log: chỉ tên / mã lỗi và vị trí trong code. Không bao giờ lấy `message`,
 * `meta` hay `cause` thô, vì chúng có thể lặp lại nội dung người dùng và thông tin tài khoản.
 */
export interface ErrorSummary {
  name: string;
  code?: string;
  type?: string;
  frames: string[];
}

export interface AuthErrorSummary {
  type: string;
  cause?: ErrorSummary;
}

const NAME_PATTERN = /^[A-Za-z0-9_$.]{1,64}$/;
const CODE_PATTERN = /^[A-Za-z0-9_]{1,32}$/;
const FRAME_PATTERN = /^\s*at .+:\d+:\d+\)?$/;
/** Phần đứng giữa tên lỗi và message trên dòng tiêu đề của stack. */
const HEADER_SEPARATOR = ": ";

function matching(value: unknown, pattern: RegExp): string | undefined {
  return typeof value === "string" && pattern.test(value) ? value : undefined;
}

/** Phần stack nằm sau dòng tiêu đề; `null` khi không xác định chắc được message kết thúc ở đâu. */
function stackAfterMessage(stack: string, message: string): string | null {
  if (message === "") {
    const headerEnd = stack.indexOf("\n");
    return headerEnd < 0 ? null : stack.slice(headerEnd + 1);
  }

  const start = stack.indexOf(message);
  if (start < 0) return null;
  const header = stack.slice(0, start);
  if (header.includes("\n") || !header.endsWith(HEADER_SEPARATOR)) return null;
  return stack.slice(start + message.length);
}

function stackFrames(error: Error): string[] {
  const { stack, message } = error;
  if (typeof stack !== "string" || typeof message !== "string") return [];
  const rest = stackAfterMessage(stack, message);
  return rest === null ? [] : rest.split("\n").filter((line) => FRAME_PATTERN.test(line));
}

export function summarizeError(value: unknown): ErrorSummary {
  if (!(value instanceof Error)) return { name: "NonError", type: typeof value, frames: [] };

  const name = matching(value.name, NAME_PATTERN) ?? "Error";
  const code = matching((value as { code?: unknown }).code, CODE_PATTERN);
  const frames = stackFrames(value);
  return code === undefined ? { name, frames } : { name, code, frames };
}

function errorType(error: Error): string | undefined {
  return matching((error as { type?: unknown }).type, NAME_PATTERN);
}

/** Auth.js đặt lỗi gốc ở `error.cause.err`; phần còn lại của `cause` bị bỏ. */
function originalError(error: Error): Error | undefined {
  const { cause } = error;
  if (typeof cause !== "object" || cause === null) return undefined;
  const { err } = cause as { err?: unknown };
  return err instanceof Error ? err : undefined;
}

/**
 * Lỗi Auth.js: loại lỗi + tóm tắt lỗi gốc. Không lấy frame của chính AuthError.
 * Nhận diện theo hình dạng, không import `next-auth` / `@auth/core`.
 */
export function summarizeAuthError(error: Error): AuthErrorSummary {
  const type = errorType(error) ?? summarizeError(error).name;
  const original = originalError(error);
  if (original === undefined) return { type };

  const cause = summarizeError(original);
  const causeType = errorType(original);
  return { type, cause: causeType === undefined ? cause : { ...cause, type: causeType } };
}
