/** Chữ của một ô tự lưu chưa được server xác nhận. */
export interface TextDraft {
  readonly text: string;
  readonly status: "saving" | "failed";
}

/**
 * Bản nháp theo ô (TC43). Nằm ngoài component để đóng ngăn chi tiết lúc mất mạng rồi mở lại vẫn còn chữ, và lần
 * lưu về muộn của ngăn cũ vẫn báo được cho ngăn mới. Không dựa vào `Task` trong cache: thao tác ghi sửa cache lạc
 * quan nên khi offline cache đã mang chữ chưa lưu. Chỉ ở bộ nhớ của tab: tải lại trang hay đăng nhập lại bằng Google
 * là hết, nên `guardUnsavedDrafts` để trình duyệt hỏi trước. Đăng xuất thì hỏi trước khi xoá phiên (`SignOutForm`).
 */
export interface TextDraftStore {
  get(key: string): TextDraft | undefined;
  subscribe(listener: () => void): () => void;
  /** Có bản nháp nào, đang lưu hay đã hỏng. */
  hasAny(): boolean;
  hasFailed(): boolean;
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

/** Bỏ bản nháp của công việc không còn trong `taskIds` (đã xoá ở đây hay ở thiết bị khác): không còn chỗ để lưu. */
export function pruneTaskDrafts(taskIds: readonly string[]): void {
  const keys = new Set(taskIds.flatMap((id) => TASK_TEXT_FIELDS.map((field) => taskDraftKey(field, id))));
  taskTextDrafts.retain((key) => keys.has(key));
}

/** Còn chữ lưu hỏng hoặc đang lưu dở: xoá phiên lúc này thì lần gửi còn xếp hàng nhận 401 và mất chữ. */
export function hasUnsavedTaskText(): boolean {
  return taskTextDrafts.hasAny();
}

/** Bỏ mọi bản nháp: sau khi đăng xuất, để không chữ nào ở lại và không gì chặn việc tải lại trang. */
export function clearTaskDrafts(): void {
  taskTextDrafts.retain(() => false);
}
