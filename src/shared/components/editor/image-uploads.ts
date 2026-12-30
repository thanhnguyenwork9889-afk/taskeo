import { forgetImageUpload, trackImageUpload } from "@/shared/utils/text-drafts";
import type { UploadedImage } from "./image-placeholders";

export type UploadImage = (file: File) => Promise<string>;

export interface ImageUpload {
  readonly id: string;
  readonly file: File;
  readonly status: "uploading" | "failed";
  readonly message?: string;
}

/** Nơi nhận kết quả của một ô: editor đang mở, hoặc bản cuối cùng của ô vừa đóng. */
interface ImageField {
  place(uploadId: string, image: UploadedImage): void;
  onFailure?(fileName: string, message: string): void;
}

const FALLBACK_MESSAGE = "Không tải được hình.";
const NONE: readonly ImageUpload[] = [];

/** Danh sách hình theo ô, có báo cho người nghe. */
function createUploadLists() {
  const uploads = new Map<string, readonly ImageUpload[]>();
  const listeners = new Set<() => void>();
  const list = (key: string) => uploads.get(key) ?? NONE;
  const set = (key: string, next: readonly ImageUpload[]) => {
    if (next.length > 0) uploads.set(key, next);
    else uploads.delete(key);
    listeners.forEach((listener) => listener());
  };
  return {
    list,
    add: (key: string, item: ImageUpload) => set(key, [...list(key), item]),
    replace: (key: string, next: ImageUpload) => set(key, list(key).map((item) => (item.id === next.id ? next : item))),
    remove: (key: string, id: string) => set(key, list(key).filter((item) => item.id !== id)),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

interface UploadJob {
  key: string;
  id: string;
  file: File;
  upload: UploadImage;
}

/** Tải một hình rồi giao cho ô; hỏng thì giữ trong danh sách để tải lại. */
async function runUpload({ key, id, file, upload }: UploadJob, lists: ReturnType<typeof createUploadLists>, fieldOf: () => ImageField | undefined): Promise<"done" | "failed"> {
  try {
    const src = await upload(file);
    lists.remove(key, id);
    fieldOf()?.place(id, { src, alt: file.name.replace(/\.[^.]+$/, "") });
    return "done";
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : FALLBACK_MESSAGE;
    lists.replace(key, { id, file, status: "failed", message });
    fieldOf()?.onFailure?.(file.name, message);
    return "failed";
  }
}

/** Hình đang tải theo ô. Nằm ngoài component để đóng ngăn giữa chừng không làm mất hình. */
function createImageUploads() {
  const lists = createUploadLists();
  const fields = new Map<string, ImageField>();
  let queue: Promise<void> = Promise.resolve();
  let lastId = 0;

  /** Lần lượt từng hình: ảnh lớn giải nén tốn nhiều bộ nhớ, và thư mục Drive chỉ được tạo một lần. */
  const enqueue = (job: UploadJob) => {
    const finish = trackImageUpload(job.key, job.id);
    queue = queue.then(async () => finish(await runUpload(job, lists, () => fields.get(job.key))));
  };

  return {
    list: lists.list,
    subscribe: lists.subscribe,
    connect: (key: string, field: ImageField) => void fields.set(key, field),
    /** Ô đóng lại: còn hình đang tải thì `closed` nhận thay, không thì thôi giữ. */
    disconnect(key: string, closed: ImageField) {
      if (lists.list(key).some((item) => item.status === "uploading")) fields.set(key, closed);
      else fields.delete(key);
    },
    start(key: string, file: File, upload: UploadImage): string {
      const id = `image-${++lastId}`;
      lists.add(key, { id, file, status: "uploading" });
      enqueue({ key, id, file, upload });
      return id;
    },
    retry(key: string, id: string, upload: UploadImage) {
      const target = lists.list(key).find((item) => item.id === id && item.status === "failed");
      if (!target) return;
      lists.replace(key, { id, file: target.file, status: "uploading" });
      enqueue({ key, id, file: target.file, upload });
    },
    dismiss(key: string, id: string) {
      lists.remove(key, id);
      forgetImageUpload(key, id);
    },
  };
}

export const imageUploads = createImageUploads();
