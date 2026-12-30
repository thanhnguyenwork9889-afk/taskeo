import { DESCRIPTION_IMAGE_TYPES } from "@/shared/utils/google/description-images";

const ACCEPTED: ReadonlySet<string> = new Set(DESCRIPTION_IMAGE_TYPES);

export function isAcceptedImage(file: File): boolean {
  return ACCEPTED.has(file.type);
}

/**
 * File trong clipboard cần chèn thành hình. Word, Excel dán kèm ảnh chụp của chính đoạn chữ: đã có chữ thì lấy chữ.
 */
export function pastedFiles(data: DataTransfer | null): File[] {
  const files = Array.from(data?.files ?? []);
  if (!data || files.length === 0) return [];
  const html = new DOMParser().parseFromString(data.getData("text/html"), "text/html");
  const hasText = Boolean(html.body.textContent?.trim() || data.getData("text/plain").trim());
  return hasText ? [] : files;
}
