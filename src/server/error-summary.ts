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
/** Đầu dòng tiêu đề của stack, trước message: `Tên: ` hoặc kiểu Node `Tên [MÃ]: `. */
const HEADER_PREFIX_PATTERN = /^[\w$.]+(?: \[\w+\])?: /;
/** Cả dòng tiêu đề khi message rỗng: không được còn chữ nào sau tên lỗi. */
const EMPTY_HEADER_PATTERN = /^[\w$.]+(?: \[\w+\])?(?:: )?$/;

function matching(value: unknown, pattern: RegExp): string | undefined {
  return typeof value === "string" && pattern.test(value) ? value : undefined;
}

/**
 * Phần stack nằm sau dòng tiêu đề; `null` khi không xác định chắc được message kết thúc ở đâu.
 * Giới hạn còn lại: stack đã đọc rồi message bị cắt ngắn đúng ở cuối một dòng thì không phát hiện
 * được, các dòng sau của message cũ có dạng `at …:dòng:cột` sẽ lọt vào frames.
 */
function stackAfterMessage(stack: string, message: string): string | null {
  if (message === "") {
    const headerEnd = stack.indexOf("\n");
    if (headerEnd < 0 || !EMPTY_HEADER_PATTERN.test(stack.slice(0, headerEnd))) return null;
    return stack.slice(headerEnd + 1);
  }

  const prefix = HEADER_PREFIX_PATTERN.exec(stack)?.[0];
  if (prefix === undefined || !stack.startsWith(message, prefix.length)) return null;
  const rest = stack.slice(prefix.length + message.length);
  return rest === "" || rest.startsWith("\n") ? rest : null;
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
  const { code: rawCode, errorCode } = value as { code?: unknown; errorCode?: unknown };
  // `PrismaClientInitializationError` để mã ở `errorCode` thay vì `code`.
  const code = matching(rawCode, CODE_PATTERN) ?? matching(errorCode, CODE_PATTERN);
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
 * Lỗi Auth.js: loại lỗi + tóm tắt lỗi gốc, không lấy frame của chính AuthError. Lỗi thô (không có
 * `type` lẫn `cause.err`, vd `TypeError` từ catch chung của `Auth()`) được tóm tắt vào `cause`.
 * Nhận diện theo hình dạng, không import `next-auth` / `@auth/core`.
 */
export function summarizeAuthError(error: Error): AuthErrorSummary {
  const authType = errorType(error);
  const original = originalError(error);
  if (original === undefined) {
    if (authType !== undefined) return { type: authType };
    const summary = summarizeError(error);
    return { type: summary.name, cause: summary };
  }

  const type = authType ?? summarizeError(error).name;
  const cause = summarizeError(original);
  const causeType = errorType(original);
  return { type, cause: causeType === undefined ? cause : { ...cause, type: causeType } };
}
