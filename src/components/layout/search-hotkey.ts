// Phím tắt mở hộp thoại tìm kiếm Ctrl+K (T023 · P10). Hàm thuần, không DOM: `app-shell.tsx` chỉ
// việc truyền `KeyboardEvent` vào đây rồi mở hộp thoại, nên luật "tổ hợp nào được bắt" kiểm được
// bằng unit test ở project `node` (`search-hotkey.test.ts`) — rẻ nên quét đủ các tổ hợp.
//
// Tách thuần vẫn là cách đúng dù T024 đã có project `jsdom`: phần nối dây trong `app-shell.tsx`
// (listener có gắn thật, `preventDefault`, guard không mở hộp thoại thứ hai) là việc của
// `app-shell.test.tsx`, còn bảng luật thì không cần render mới kiểm được.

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
 * Tổ hợp mở hộp thoại tìm kiếm: `Ctrl+K` (Windows / Linux) hoặc `Cmd+K` (macOS).
 *
 * **Alt và Shift phải không được bấm**, kể cả khi đã có Ctrl / Cmd:
 * - `Ctrl+Alt` chính là AltGr trên bàn phím Việt / EU — người dùng đang gõ một ký tự, cướp phím
 *   của họ thì không gõ được;
 * - `Ctrl+Shift+K` là phím mở Console của Chrome.
 *
 * `key` được so sau khi hạ chữ (Caps Lock bật thì trình duyệt gửi `"K"`), và so **cả chuỗi** nên
 * các giá trị không phải một ký tự (`"Dead"` lúc đang gõ dấu, `""`, `"Unidentified"`) đều trả
 * `false` thay vì ném.
 */
export function isSearchShortcut(event: SearchShortcutEvent): boolean {
  if (event.altKey || event.shiftKey) return false;
  if (!event.ctrlKey && !event.metaKey) return false;
  return event.key.toLowerCase() === SHORTCUT_KEY;
}
