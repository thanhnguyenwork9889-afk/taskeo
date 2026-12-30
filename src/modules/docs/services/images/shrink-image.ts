import { DESCRIPTION_IMAGE_MAX_BYTES } from "@/shared/utils/google/description-images";

/** Cạnh dài tối đa: đủ nét để đọc ảnh chụp màn hình. */
const IMAGE_MAX_EDGE = 2000;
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

const HEADER_BYTES = 64 * 1024;

/** GIF, WebP động, PNG động: vẽ lại sẽ chỉ còn một khung hình. */
async function isAnimated(file: File): Promise<boolean> {
  if (file.type === "image/gif") return true;
  if (file.type === "image/jpeg") return false;
  const header = new TextDecoder("latin1").decode(await file.slice(0, HEADER_BYTES).arrayBuffer());
  if (file.type === "image/webp") return header.startsWith("VP8X", 12) && (header.charCodeAt(20) & 0b10) !== 0;
  return header.split("IDAT")[0].includes("acTL");
}

/**
 * Thu nhỏ ảnh trước khi tải lên. Ảnh đã vừa thì giữ nguyên file, ảnh động cũng vậy. Riêng JPEG luôn vẽ lại để bỏ vị trí
 * chụp (GPS) mà điện thoại ghi trong file.
 * `null` = vẫn quá nặng. Ném lỗi khi trình duyệt không đọc được ảnh.
 */
export async function shrinkImage(file: File): Promise<Blob | null> {
  const isSmallEnough = file.size <= DESCRIPTION_IMAGE_MAX_BYTES;
  if (await isAnimated(file)) return isSmallEnough ? file : null;
  const bitmap = await createImageBitmap(file);
  try {
    if (file.type !== "image/jpeg" && isSmallEnough && Math.max(bitmap.width, bitmap.height) <= IMAGE_MAX_EDGE) return file;
    for (const type of [file.type, "image/jpeg"]) {
      const blob = await encode(bitmap, type);
      if (blob && blob.size <= DESCRIPTION_IMAGE_MAX_BYTES) return blob;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
