import "server-only";

/** Độ dài tối đa của đường dẫn chuyển hướng nhận từ client. */
export const MAX_REDIRECT_PATH_LENGTH = 2048;

const SAFE_FALLBACK = "/";
// Gốc giả chỉ dùng để parse đường dẫn tương đối; không bao giờ xuất hiện trong kết quả.
const INTERNAL_BASE = "http://internal";
// Ký tự điều khiển (C0 + DEL) và dấu "\" (trình duyệt coi "\" như "/", "/\evil" thành "//evil").
const FORBIDDEN_CHARS = /[\u0000-\u001F\u007F\\]/;

/**
 * Đầu vào từ client, không tin: URL tuyệt đối, `//host`, `/\host`, ký tự điều khiển, kể cả dạng chỉ lộ sau
 * khi chuẩn hoá (`/.//evil`) → "/".
 */
export function toSafeRedirectPath(value: unknown): string {
  if (typeof value !== "string") return SAFE_FALLBACK;
  if (value.length === 0 || value.length > MAX_REDIRECT_PATH_LENGTH) return SAFE_FALLBACK;
  if (!value.startsWith("/") || value.startsWith("//")) return SAFE_FALLBACK;
  if (FORBIDDEN_CHARS.test(value)) return SAFE_FALLBACK;
  return normalizeInternalPath(value);
}

function normalizeInternalPath(path: string): string {
  let url: URL;
  try {
    url = new URL(path, INTERNAL_BASE);
  } catch {
    return SAFE_FALLBACK;
  }
  if (url.origin !== INTERNAL_BASE || url.pathname.startsWith("//")) return SAFE_FALLBACK;
  return url.pathname + url.search + url.hash;
}

function setParam(path: string, key: string, value: string): string {
  const url = new URL(path, INTERNAL_BASE);
  url.searchParams.set(key, value);
  return url.pathname + url.search + url.hash;
}

/**
 * Gắn (hoặc thay) một tham số query vào đường dẫn chuyển hướng nội bộ, giữ tham số khác và hash. Đường dẫn
 * được lọc và chuẩn hoá qua `toSafeRedirectPath` trước.
 */
export function withQueryParam(path: unknown, key: string, value: string): string {
  const result = setParam(toSafeRedirectPath(path), key, value);
  return result.startsWith("//") ? setParam(SAFE_FALLBACK, key, value) : result;
}
