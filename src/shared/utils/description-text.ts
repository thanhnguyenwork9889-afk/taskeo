const ESCAPED = /\\([!-/:-@[-`{-~])/g;
const ESCAPE_BASE = 0xe000;
const PROTECTED = /[\ue021-\ue07e]/g;

/** Ký tự đã thoát (`\*`) đổi tạm sang vùng riêng của Unicode để các bước sau không coi là cú pháp. */
const protect = (text: string) => text.replace(ESCAPED, (_match, char: string) => String.fromCharCode(ESCAPE_BASE + char.charCodeAt(0)));
const restore = (text: string) => text.replace(PROTECTED, (char) => String.fromCharCode(char.charCodeAt(0) - ESCAPE_BASE));

/**
 * Mô tả Markdown → chữ thuần một dòng cho thẻ, ô lọc và tìm kiếm. Làm gọn bằng biểu thức chính quy thay vì nạp bộ đọc
 * Markdown của editor vào mọi trang; mô tả cũ dạng chữ thuần đi qua gần như nguyên vẹn.
 */
export function descriptionToText(markdown: string): string {
  const plain = protect(markdown)
    .replace(/^[ \t]*`{3,}.*$/gm, "")
    .replace(/^[ \t]*(?:-[ \t]*){3,}$/gm, "")
    .replace(/^\\$/gm, "")
    .replace(/^(?:[ \t]*(?:>|#{1,6}(?=[ \t])|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t])))+(?:[ \t]*\[[ xX]\](?=[ \t]))?/gm, "")
    .replace(/!\[[^[\]\n]*\]\((?:<[^<>\n]*>|[^()\s]*)(?: "[^"\n]*")?\)/g, "")
    .replace(/\[([^[\]\n]*)\]\((?:<[^<>\n]*>|[^()\s]*)(?: "[^"\n]*")?\)/g, "$1")
    .replace(/\*\*|~~|`/g, "")
    .replace(/\*(?=\S)([^*\n]*[^\s*])\*/g, "$1");
  return restore(plain).replace(/\s+/g, " ").trim();
}
