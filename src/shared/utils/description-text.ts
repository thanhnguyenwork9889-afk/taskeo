const PUNCTUATION = /[!-/:-@[-`{-~]/g;
const ESCAPE_BASE = 0xe000;
/** Mép chữ của link: dấu nhấn mạnh bọc ngoài link không tính là đứng cạnh dấu câu hay dấu cách bên trong. */
const LINK_EDGE = "\ue000";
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

/** Dấu câu đổi tạm sang vùng riêng của Unicode để các bước sau không coi là cú pháp. */
const protectAll = (text: string) => text.replace(PUNCTUATION, (char) => String.fromCharCode(ESCAPE_BASE + char.charCodeAt(0)));

/** Phần bên trong đoạn code `text[start..end)`; `null` nếu đó chỉ là dấu mở không có dấu đóng. */
function codeContent(text: string, start: number, end: number): string | null {
  const [ticks] = /^`+/.exec(text.slice(start, end)) ?? [""];
  if (end - start === ticks.length) return null;
  const content = text.slice(start + ticks.length, end - ticks.length);
  const linePrefix = ticks.length >= 3 ? text.slice(text.lastIndexOf("\n", start) + 1, start) : "x";
  // Trong dòng: mỗi bên một dấu cách đệm giữa dấu bọc và nội dung.
  if (!/^[\s>]*$/.test(linePrefix)) return content.replace(/^ (?=[^]*\S)([^]*) $/, "$1");
  // Khối code: bỏ tên ngôn ngữ ở dòng mở, và dấu `>` của trích dẫn bọc ngoài.
  const lines = content.slice(content.indexOf("\n") + 1);
  return linePrefix.includes(">") ? lines.replace(/^[ \t>]+/gm, "") : lines;
}

/** Giữ nguyên văn phần trong code và các ký tự đã thoát (`\*`). */
function protect(text: string): string {
  const isLiteral = hasLiteralBackslash(text);
  const unclosed = new Set<number>();
  let result = "";
  for (let i = 0; i < text.length; ) {
    if (text[i] === "`") {
      const end = skipCode(text, i, unclosed);
      const content = codeContent(text, i, end);
      result += content === null ? text.slice(i, end) : protectAll(content);
      i = end;
    } else if (!isLiteral && text[i] === "\\" && /[!-/:-@[-`{-~]/.test(text[i + 1] ?? "")) {
      result += protectAll(text[i + 1]);
      i += 2;
    } else {
      result += text[i];
      i += 1;
    }
  }
  return result;
}

const restore = (text: string) => text.replace(PROTECTED, (char) => String.fromCharCode(char.charCodeAt(0) - ESCAPE_BASE));

/**
 * Mô tả Markdown → chữ thuần một dòng cho thẻ, ô lọc và tìm kiếm. Làm gọn bằng biểu thức chính quy thay vì nạp bộ đọc
 * Markdown của editor vào mọi trang; mô tả cũ dạng chữ thuần đi qua gần như nguyên vẹn.
 */
export function descriptionToText(markdown: string): string {
  const plain = protect(markdown)
    .replace(/^[ \t]*`{3,}.*$/gm, "")
    .replace(/^[ \t]*(?:-[ \t]*){3,}$/gm, "")
    .replace(/^(?:[ \t]*(?:>|#{1,6}(?=[ \t])|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t])))+(?:[ \t]*\[[ xX]\](?=[ \t]))?/gm, "")
    // Đoạn hay mục danh sách trống được ghi là một dấu `\` đứng một mình.
    .replace(/^[ \t]*\\$/gm, "")
    .replace(/!\[[^[\]\n]*\]\((?:<[^<>\n]*>|[^()\s]*)(?: "[^"\n]*")?\)/g, "")
    .replace(/\[([^[\]\n]*)\]\((?:<[^<>\n]*>|[^()\s]*)(?: "[^"\n]*")?\)/g, `${LINK_EDGE}$1${LINK_EDGE}`)
    .replace(/\*\*|~~|`/g, "")
    // Dấu sao đứng rời trước `,` `;` `)` là chữ thật, như bộ đọc của editor: `SELECT *, count(*)`.
    .replace(/\*(?=\S)(?!(?<=(?:^|[\s(])\*)[,;)])([^*\n]*[^\s*])\*/g, "$1")
    .replaceAll(LINK_EDGE, "");
  return restore(plain).replace(/\s+/g, " ").trim();
}
