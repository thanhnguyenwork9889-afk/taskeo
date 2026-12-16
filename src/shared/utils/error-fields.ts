/**
 * Các trường của lỗi được phép ghi log / gửi đi: chỉ tên và mã đúng mẫu. Thuần, dùng được ở cả
 * server lẫn client.
 */
export const NAME_PATTERN = /^[A-Za-z0-9_$.]{1,64}$/;
export const CODE_PATTERN = /^[A-Za-z0-9_]{1,32}$/;

export function matching(value: unknown, pattern: RegExp): string | undefined {
  return typeof value === "string" && pattern.test(value) ? value : undefined;
}

export function errorCodeOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const { code, errorCode } = error as { code?: unknown; errorCode?: unknown };
  // `PrismaClientInitializationError` để mã ở `errorCode` thay vì `code`.
  return matching(code, CODE_PATTERN) ?? matching(errorCode, CODE_PATTERN);
}
