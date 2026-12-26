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

/**
 * Tổ hợp mở hộp thoại tìm kiếm: `Ctrl+K` (Windows / Linux) hoặc `Cmd+K` (macOS). Alt và Shift phải không được
 * bấm, kể cả khi đã có Ctrl / Cmd:
 * - `Ctrl+Alt` chính là AltGr trên bàn phím Việt / EU — người dùng đang gõ một ký tự, cướp phím của họ thì
 *   không gõ được;
 * - `Ctrl+Shift+K` là phím mở Console của Chrome.
 */
export function isSearchShortcut(event: SearchShortcutEvent): boolean {
  if (event.altKey || event.shiftKey) return false;
  if (!event.ctrlKey && !event.metaKey) return false;
  return event.key.toLowerCase() === SHORTCUT_KEY;
}
