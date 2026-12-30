import { trackImageUpload } from "@/shared/utils/text-drafts";
import type { UploadedImage } from "./image-placeholders";

export type UploadImage = (file: File) => Promise<string>;

export interface ImageUpload {
  readonly id: string;
  readonly file: File;
  readonly status: "uploading" | "failed";
  readonly message?: string;
}

/** Nơi nhận kết quả của một ô: editor đang mở, hoặc bản cuối cùng của ô vừa đóng. */
export interface ImageField {
  place(uploadId: string, image: UploadedImage): void;
  onFailure?(fileName: string, message: string): void;
}

const FALLBACK_MESSAGE = "Không tải được hình.";
const NONE: readonly ImageUpload[] = [];

/** Hình đang tải theo ô. Nằm ngoài component để đóng ngăn giữa chừng không làm mất hình. */
export function createImageUploads() {
  const uploads = new Map<string, readonly ImageUpload[]>();
  const fields = new Map<string, ImageField>();
  const listeners = new Set<() => void>();
  let queue: Promise<void> = Promise.resolve();
  let lastId = 0;

  const list = (key: string) => uploads.get(key) ?? NONE;
  const setList = (key: string, next: readonly ImageUpload[]) => {
    if (next.length > 0) uploads.set(key, next);
    else uploads.delete(key);
    listeners.forEach((listener) => listener());
  };
  const without = (key: string, id: string) => list(key).filter((item) => item.id !== id);

  /** Lần lượt từng hình: ảnh lớn giải nén tốn nhiều bộ nhớ, và thư mục Drive chỉ được tạo một lần. */
  const enqueue = (key: string, id: string, file: File, upload: UploadImage) => {
    const finish = trackImageUpload(id);
    const run = async () => {
      try {
        const src = await upload(file);
        setList(key, without(key, id));
        fields.get(key)?.place(id, { src, alt: file.name.replace(/\.[^.]+$/, "") });
      } catch (error) {
        const message = error instanceof Error && error.message ? error.message : FALLBACK_MESSAGE;
        setList(key, list(key).map((item) => (item.id === id ? { ...item, status: "failed", message } : item)));
        fields.get(key)?.onFailure?.(file.name, message);
      } finally {
        finish();
      }
    };
    queue = queue.then(run);
  };

  return {
    list,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    connect: (key: string, field: ImageField) => void fields.set(key, field),
    /** Ô đóng lại: còn hình đang tải thì `closed` nhận thay, không thì thôi giữ. */
    disconnect(key: string, closed: ImageField) {
      if (list(key).some((item) => item.status === "uploading")) fields.set(key, closed);
      else fields.delete(key);
    },
    start(key: string, file: File, upload: UploadImage): string {
      const id = `image-${++lastId}`;
      setList(key, [...list(key), { id, file, status: "uploading" }]);
      enqueue(key, id, file, upload);
      return id;
    },
    retry(key: string, id: string, upload: UploadImage) {
      const target = list(key).find((item) => item.id === id && item.status === "failed");
      if (!target) return;
      setList(key, list(key).map((item) => (item.id === id ? { id, file: item.file, status: "uploading" } : item)));
      enqueue(key, id, target.file, upload);
    },
    dismiss: (key: string, id: string) => setList(key, without(key, id)),
  };
}

export const imageUploads = createImageUploads();
