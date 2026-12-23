/** Chữ của một ô tự lưu chưa được server xác nhận. */
export interface TextDraft {
  readonly text: string;
  readonly status: "saving" | "failed";
}

/**
 * Bản nháp theo ô (TC43). Nằm ngoài component để đóng ngăn chi tiết lúc mất mạng rồi mở lại vẫn còn chữ, và lần
 * lưu về muộn của ngăn cũ vẫn báo được cho ngăn mới. Không dựa vào `Task` trong cache: thao tác ghi sửa cache lạc
 * quan nên khi offline cache đã mang chữ chưa lưu. Chỉ ở bộ nhớ của tab: tải lại trang, đăng xuất hay đăng nhập lại
 * bằng Google là hết, nên `guardUnsavedDrafts` để trình duyệt hỏi trước.
 */
export interface TextDraftStore {
  get(key: string): TextDraft | undefined;
  subscribe(listener: () => void): () => void;
  hasFailed(): boolean;
  /** Bỏ bản nháp; kết quả về muộn của nó cũng bị bỏ qua. */
  discard(key: string): void;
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
    hasFailed: () => [...drafts.values()].some((draft) => draft.status === "failed"),
    discard(key) {
      if (drafts.delete(key)) notify();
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

/**
 * Còn bản nháp lưu hỏng thì rời trang phải hỏi lại. Lần ghi đang chạy đã có `useUnloadGuard` của modules/workspace lo.
 * Trả hàm gỡ.
 */
export function guardUnsavedDrafts(store: TextDraftStore, target: Window): () => void {
  const guard = (event: BeforeUnloadEvent) => {
    if (!store.hasFailed()) return;
    event.preventDefault();
    // Trình duyệt cũ chỉ đọc `returnValue`.
    event.returnValue = true;
  };
  target.addEventListener("beforeunload", guard);
  return () => target.removeEventListener("beforeunload", guard);
}

/** Kho dùng chung của các ô chữ trong ngăn chi tiết công việc. */
export const taskTextDrafts = createTextDraftStore();
if (typeof window !== "undefined") guardUnsavedDrafts(taskTextDrafts, window);

const TASK_TEXT_FIELDS = ["title", "description"] as const;

export function taskDraftKey(field: (typeof TASK_TEXT_FIELDS)[number], taskId: string): string {
  return `${field}-${taskId}`;
}

/** Công việc đã mất (vừa xoá): bản nháp của nó không còn chỗ để lưu. */
export function discardTaskDrafts(taskId: string): void {
  TASK_TEXT_FIELDS.forEach((field) => taskTextDrafts.discard(taskDraftKey(field, taskId)));
}
