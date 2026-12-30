const ESCAPED = /\\([!-/:-@[-`{-~])/g;
const ESCAPE_BASE = 0xe000;
const PROTECTED = /[\ue021-\ue07e]/g;

const ESCAPABLE = /[!-/:-@[-`{-~\n]/;

/** Chỉ số ngay sau đoạn code mở tại `start`; không có dấu đóng thì chỉ bỏ qua dấu mở. */
function skipCode(text: string, start: number, unclosed: Set<number>): number {
  let end = start;
  while (text[end] === "`") end += 1;
  const size = end - start;
  if (unclosed.has(size)) return end;
  for (let i = end; i < text.length; ) {
    if (text[i] !== "`") {
      i += 1;
      continue;
    }
    let close = i;
    while (text[close] === "`") close += 1;
    if (close - i === size) return close;
    i = close;
  }
  unclosed.add(size);
  return end;
}

/**
 * Có dấu `\` đứng trước chữ thường ngoài đoạn code. App luôn ghi `\\` cho dấu này, nên đây là mô tả cũ (đường dẫn
 * Windows, biểu thức chính quy) và mọi `\` trong đó đều là chữ thật.
 */
export function hasLiteralBackslash(text: string): boolean {
  const unclosed = new Set<number>();
  for (let i = 0; i < text.length; ) {
    if (text[i] === "`") i = skipCode(text, i, unclosed);
    else if (text[i] === "\\") {
      if (i + 1 < text.length && !ESCAPABLE.test(text[i + 1])) return true;
      i += 2;
    } else i += 1;
  }
  return false;
}

/** Ký tự đã thoát (`\*`) đổi tạm sang vùng riêng của Unicode để các bước sau không coi là cú pháp. */
const protect = (text: string) => text.replace(ESCAPED, (_match, char: string) => String.fromCharCode(ESCAPE_BASE + char.charCodeAt(0)));
const restore = (text: string) => text.replace(PROTECTED, (char) => String.fromCharCode(char.charCodeAt(0) - ESCAPE_BASE));

/**
 * Mô tả Markdown → chữ thuần một dòng cho thẻ, ô lọc và tìm kiếm. Làm gọn bằng biểu thức chính quy thay vì nạp bộ đọc
 * Markdown của editor vào mọi trang; mô tả cũ dạng chữ thuần đi qua gần như nguyên vẹn.
 */
export function descriptionToText(markdown: string): string {
  const plain = (hasLiteralBackslash(markdown) ? markdown : protect(markdown))
    .replace(/^[ \t]*`{3,}.*$/gm, "")
    .replace(/^[ \t]*(?:-[ \t]*){3,}$/gm, "")
    .replace(/^\\$/gm, "")
    .replace(/^(?:[ \t]*(?:>|#{1,6}(?=[ \t])|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t])))+(?:[ \t]*\[[ xX]\](?=[ \t]))?/gm, "")
    .replace(/!\[[^[\]\n]*\]\((?:<[^<>\n]*>|[^()\s]*)(?: "[^"\n]*")?\)/g, "")
    .replace(/\[([^[\]\n]*)\]\((?:<[^<>\n]*>|[^()\s]*)(?: "[^"\n]*")?\)/g, "$1")
    .replace(/\*\*|~~|`/g, "")
    // Nội dung không mở bằng dấu câu, không đóng bằng `(`: `SELECT *, count(*)` là dấu sao thật.
    .replace(/\*(?=[^\s,.;:)])([^*\n]*[^\s*(,])\*/g, "$1");
  return restore(plain).replace(/\s+/g, " ").trim();
}
