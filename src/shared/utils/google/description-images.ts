// Ảnh trong mô tả công việc / dự án: file nằm trên Drive của người dùng, đọc qua route của app.

export const DESCRIPTION_IMAGES_PATH = "/api/files/images";

/** Vercel chặn body trên 4,5 MB, cả lúc tải lên lẫn lúc trả về. */
export const DESCRIPTION_IMAGE_MAX_BYTES = 4 * 1024 * 1024;

export const DESCRIPTION_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

export type DescriptionImageType = (typeof DESCRIPTION_IMAGE_TYPES)[number];

/** Header mang tên file gốc (đã `encodeURIComponent`): không đặt tên file của người dùng lên URL. */
export const IMAGE_NAME_HEADER = "x-file-name";

const IMAGE_SRC = /^\/api\/files\/images\/[A-Za-z0-9_-]{1,128}$/;

export function descriptionImageSrc(fileId: string): string {
  return `${DESCRIPTION_IMAGES_PATH}/${fileId}`;
}

export function isDescriptionImageSrc(src: string): boolean {
  return IMAGE_SRC.test(src);
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];

function ascii(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.subarray(start, end));
}

/** Loại ảnh theo chữ ký đầu file; không tin tên file hay `Content-Type`. SVG không nhận vì chứa được script. */
export function detectImageType(bytes: Uint8Array): DescriptionImageType | null {
  const startsWith = (signature: readonly number[]) => signature.every((byte, i) => bytes[i] === byte);
  if (startsWith(PNG)) return "image/png";
  if (startsWith(JPEG)) return "image/jpeg";
  if (["GIF87a", "GIF89a"].includes(ascii(bytes, 0, 6))) return "image/gif";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
  return null;
}
