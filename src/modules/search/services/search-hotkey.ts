// Phím tắt mở hộp thoại tìm kiếm Ctrl+K.

/** Phần của `KeyboardEvent` mà phím tắt cần đọc; nhận luôn `KeyboardEvent` thật. */
export interface SearchShortcutEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** Chữ của phím tắt; so khớp cả chuỗi `key` để "Backspace" / "KanjiMode" không lọt. */
const SHORTCUT_KEY = "k";

/** Tổ hợp mở hộp thoại tìm kiếm: `Ctrl+K` (Windows / Linux) hoặc `Cmd+K` (macOS). */
export function isSearchShortcut(event: SearchShortcutEvent): boolean {
  if (event.altKey || event.shiftKey) return false;
  if (!event.ctrlKey && !event.metaKey) return false;
  return event.key.toLowerCase() === SHORTCUT_KEY;
}
