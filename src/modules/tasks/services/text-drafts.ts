/** Chữ của một ô tự lưu chưa được server xác nhận. */
export interface TextDraft {
  readonly text: string;
  readonly status: "saving" | "failed";
}

/**
 * Bản nháp theo ô (TC43). Nằm ngoài component để đóng ngăn chi tiết lúc mất mạng rồi mở lại vẫn còn chữ, và lần
 * lưu về muộn của ngăn cũ vẫn báo được cho ngăn mới. Không dựa vào `Task` trong cache: thao tác ghi sửa cache lạc
 * quan nên khi offline cache đã mang chữ chưa lưu. Chỉ ở bộ nhớ của tab; tải lại trang (gồm cả đăng xuất) là hết.
 */
export interface TextDraftStore {
  get(key: string): TextDraft | undefined;
  subscribe(listener: () => void): () => void;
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
