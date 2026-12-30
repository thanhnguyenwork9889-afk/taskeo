import { DESCRIPTION_IMAGE_MAX_BYTES } from "@/shared/utils/google/description-images";

/** Cạnh dài tối đa: đủ nét để đọc ảnh chụp màn hình. */
export const IMAGE_MAX_EDGE = 2000;
const QUALITY = 0.85;

/** Kích thước vừa trong `IMAGE_MAX_EDGE`, giữ tỉ lệ, không phóng to. */
export function fitWithin(width: number, height: number, maxEdge = IMAGE_MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function draw(bitmap: ImageBitmap, type: string): HTMLCanvasElement {
  const size = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Không có canvas 2D");
  if (type === "image/jpeg") {
    // JPEG không có nền trong suốt: thiếu bước này thì nền thành màu đen.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, size.width, size.height);
  }
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  return canvas;
}

function encode(bitmap: ImageBitmap, type: string): Promise<Blob | null> {
  return new Promise((resolve) => draw(bitmap, type).toBlob(resolve, type, QUALITY));
}

/**
 * Thu nhỏ ảnh trước khi tải lên. Ảnh đã vừa thì giữ nguyên file; GIF không đụng vì vẽ lại sẽ mất chuyển động.
 * `null` = vẫn quá nặng. Ném lỗi khi trình duyệt không đọc được ảnh.
 */
export async function shrinkImage(file: File): Promise<Blob | null> {
  const isSmallEnough = file.size <= DESCRIPTION_IMAGE_MAX_BYTES;
  if (file.type === "image/gif") return isSmallEnough ? file : null;
  const bitmap = await createImageBitmap(file);
  try {
    if (isSmallEnough && Math.max(bitmap.width, bitmap.height) <= IMAGE_MAX_EDGE) return file;
    for (const type of [file.type, "image/jpeg"]) {
      const blob = await encode(bitmap, type);
      if (blob && blob.size <= DESCRIPTION_IMAGE_MAX_BYTES) return blob;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
