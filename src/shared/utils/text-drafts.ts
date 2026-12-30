/** Chữ của một ô tự lưu chưa được server xác nhận. */
interface TextDraft {
  readonly text: string;
  readonly status: "saving" | "failed";
}

/**
 * Bản nháp theo ô. Không dựa vào `Task` trong cache: thao tác ghi sửa cache lạc quan nên khi offline
 * cache đã mang chữ chưa lưu.
 */
interface TextDraftStore {
  get(key: string): TextDraft | undefined;
  subscribe(listener: () => void): () => void;
  /** Có bản nháp nào, đang lưu hay đã hỏng. */
  hasAny(): boolean;
  hasFailed(): boolean;
  /** Có bản nháp nào mang khoá bắt đầu bằng `prefix`. */
  hasKey(prefix: string): boolean;
  /** Bỏ bản nháp; kết quả về muộn của nó cũng bị bỏ qua. */
  discard(key: string): void;
  /** Chỉ giữ bản nháp có khoá thoả `keep`. */
  retain(keep: (key: string) => boolean): void;
  /** Bắt đầu một lần lưu; hàm trả về ghi kết quả và bị bỏ qua nếu ô đã có lần lưu mới hơn. */
  begin(key: string, text: string): (outcome: "done" | "failed") => void;
}

export function createTextDraftStore(): TextDraftStore {
  const drafts = new Map<string, TextDraft>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  return {
    get: (key) => drafts.get(key),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    hasAny: () => drafts.size > 0,
    hasFailed: () => [...drafts.values()].some((draft) => draft.status === "failed"),
    hasKey: (prefix) => [...drafts.keys()].some((key) => key.startsWith(prefix)),
    discard(key) {
      if (drafts.delete(key)) notify();
    },
    retain(keep) {
      const dropped = [...drafts.keys()].filter((key) => !keep(key));
      dropped.forEach((key) => drafts.delete(key));
      if (dropped.length > 0) notify();
    },
    begin(key, text) {
      const attempt: TextDraft = { text, status: "saving" };
      drafts.set(key, attempt);
      notify();
      return (outcome) => {
        if (drafts.get(key) !== attempt) return;
        if (outcome === "failed") drafts.set(key, { text, status: "failed" });
        else drafts.delete(key);
        notify();
      };
    },
  };
}

/** Khoá của hình chưa vào mô tả, theo sau là khoá của ô: tính là chữ chưa lưu, kể cả khi tải hỏng. */
const IMAGE_UPLOAD_PREFIX = "image-upload:";

/** Còn bản nháp lưu hỏng hoặc hình đang tải lên thì rời trang phải hỏi lại. */
export function guardUnsavedDrafts(store: TextDraftStore, target: Window): () => void {
  const guard = (event: BeforeUnloadEvent) => {
    if (!store.hasFailed() && !store.hasKey(IMAGE_UPLOAD_PREFIX)) return;
    event.preventDefault();
    event.returnValue = true;
  };
  target.addEventListener("beforeunload", guard);
  return () => target.removeEventListener("beforeunload", guard);
}

/** Kho dùng chung của mọi ô chữ tự lưu. */
export const textDrafts = createTextDraftStore();
if (typeof window !== "undefined") guardUnsavedDrafts(textDrafts, window);

type DraftOwner = "task" | "project";

export function draftKey(owner: DraftOwner, id: string, field: "title" | "description"): string {
  return `${owner}:${id}:${field}`;
}

const imageUploadKey = (fieldKey: string, uploadId: string) => `${IMAGE_UPLOAD_PREFIX}${fieldKey}:${uploadId}`;

/** Đánh dấu một hình đang tải lên; hàm trả về ghi kết quả, tải hỏng thì hình vẫn là chưa lưu. */
export function trackImageUpload(fieldKey: string, uploadId: string): (outcome: "done" | "failed") => void {
  return textDrafts.begin(imageUploadKey(fieldKey, uploadId), "");
}

/** Người dùng bỏ hình tải hỏng. */
export function forgetImageUpload(fieldKey: string, uploadId: string): void {
  textDrafts.discard(imageUploadKey(fieldKey, uploadId));
}

/**
 * Bỏ bản nháp của bản ghi không còn trong `ids` (đã xoá ở đây hay ở thiết bị khác): không còn chỗ để lưu.
 */
export function pruneDrafts(owner: DraftOwner, ids: readonly string[]): void {
  const alive = new Set(ids);
  textDrafts.retain((key) => {
    const [keyOwner, id] = key.replace(IMAGE_UPLOAD_PREFIX, "").split(":");
    return keyOwner !== owner || alive.has(id);
  });
}

/** Còn chữ lưu hỏng hoặc đang lưu dở: xoá phiên lúc này thì lần gửi còn xếp hàng nhận 401 và mất chữ. */
export function hasUnsavedText(): boolean {
  return textDrafts.hasAny();
}

/** Bỏ mọi bản nháp: sau khi đăng xuất, để không chữ nào ở lại và không gì chặn việc tải lại trang. */
export function clearTextDrafts(): void {
  textDrafts.retain(() => false);
}
