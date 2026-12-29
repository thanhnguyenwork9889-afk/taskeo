/** Độ dài tối đa (tính theo code point) của tên thư mục Drive do Zest Desk tạo. */
export const DRIVE_FOLDER_NAME_MAX = 200;

/** Tên thư mục mặc định khi tên không gian rỗng sau chuẩn hoá. */
export const DEFAULT_SPACE_FOLDER_NAME = "Không gian không tên";

/** Tên thư mục mặc định khi tên dự án rỗng sau chuẩn hoá. */
export const DEFAULT_PROJECT_FOLDER_NAME = "Dự án không tên";

const INVISIBLE_CHARS = /[\p{Cc}\p{Cf}]/gu;
const WHITESPACE_RUN = /\s+/gu;

/**
 * Chuẩn hoá tên không gian / dự án thành tên thư mục Drive: NFC, ký tự điều khiển / vô hình → khoảng trắng,
 * gộp khoảng trắng, trim, cắt `DRIVE_FOLDER_NAME_MAX` code point (không cắt đôi emoji), rỗng → `fallback`.
 */
export function toDriveFolderName(raw: string, fallback: string): string {
  const cleaned = raw.normalize("NFC").replace(INVISIBLE_CHARS, " ").replace(WHITESPACE_RUN, " ").trim();
  const cut = Array.from(cleaned).slice(0, DRIVE_FOLDER_NAME_MAX).join("").trim();
  return cut === "" ? fallback : cut;
}

/** Loại thư mục Drive do Zest Desk tạo cho một bản ghi. */
export type DriveFolderKind = "space" | "project";

/** Tên thư mục mặc định theo loại (dùng khi tên rỗng sau chuẩn hoá). */
export function defaultDriveFolderName(kind: DriveFolderKind): string {
  return kind === "space" ? DEFAULT_SPACE_FOLDER_NAME : DEFAULT_PROJECT_FOLDER_NAME;
}

/** Hậu tố gắn vào tên thư mục khi không gian / dự án bị xoá khỏi Zest Desk (thư mục được giữ lại). */
export const DETACHED_FOLDER_SUFFIX = " (đã xoá khỏi Zest Desk)";

/**
 * Tên thư mục "đã xoá": chuẩn hoá bằng `toDriveFolderName` (rỗng → tên mặc định theo `kind`), cắt phần tên
 * theo code point (không cắt đôi emoji) để tổng kể cả hậu tố không quá `DRIVE_FOLDER_NAME_MAX`, rồi nối hậu
 * tố.
 */
export function toDetachedDriveFolderName(raw: string, kind: DriveFolderKind): string {
  const base = toDriveFolderName(raw, defaultDriveFolderName(kind));
  const maxBase = DRIVE_FOLDER_NAME_MAX - Array.from(DETACHED_FOLDER_SUFFIX).length;
  const cut = Array.from(base).slice(0, maxBase).join("").trimEnd();
  return `${cut}${DETACHED_FOLDER_SUFFIX}`;
}
