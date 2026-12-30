import MarkdownIt, { type Token } from "markdown-it";
import { isDescriptionImageSrc } from "@/shared/utils/google/description-images";
import { isSafeLinkHref } from "./links";

/** Dòng chỉ có `\`: đoạn trống mà người dùng cố ý để lại. */
export const EMPTY_PARAGRAPH = "\\";
const TASK_PREFIX = /^\[([ xX])\](?:[ \t]+|(?=\n)|$)/;

type TokenConstructor = new (type: string, tag: string, nesting: -1 | 0 | 1) => Token;

/** Vị trí token đóng của token mở tại `open`. */
function closeIndex(tokens: readonly Token[], open: number): number {
  const { level, type } = tokens[open];
  const closing = type.replace(/_open$/, "_close");
  return tokens.findIndex((token, i) => i > open && token.level === level && token.type === closing);
}

/** Danh sách mà mọi mục đều mở đầu bằng `[ ]` / `[x]` thành danh sách việc. */
function markTaskLists(tokens: Token[]): void {
  tokens.forEach((list, start) => {
    if (list.type !== "bullet_list_open") return;
    const end = closeIndex(tokens, start);
    const items = tokens.flatMap((token, i) =>
      i > start && i < end && token.type === "list_item_open" && token.level === list.level + 1 ? [i] : [],
    );
    const isTask = (i: number) => tokens[i + 1].type === "paragraph_open" && TASK_PREFIX.test(tokens[i + 2].content);
    if (!items.every(isTask)) return;
    list.type = "task_list_open";
    tokens[end].type = "task_list_close";
    for (const i of items) {
      const inline = tokens[i + 2];
      tokens[closeIndex(tokens, i)].type = "task_item_close";
      tokens[i].type = "task_item_open";
      tokens[i].meta = { checked: inline.content[1] !== " " };
      inline.content = inline.content.replace(TASK_PREFIX, "").trimStart();
    }
  });
}

/** Mỗi dòng trống thừa giữa hai khối ngoài cùng là một đoạn trống, để mô tả cũ giữ khoảng cách. */
function keepBlankLines(tokens: readonly Token[], Token: TokenConstructor): Token[] {
  let previousEnd: number | null = null;
  return tokens.flatMap((token) => {
    if (token.level !== 0 || !token.map || token.nesting < 0) return [token];
    const extra = previousEnd === null ? 0 : Math.max(0, token.map[0] - previousEnd - 1);
    previousEnd = token.map[1];
    const blanks = Array.from({ length: extra }, () => [
      new Token("paragraph_open", "p", 1),
      new Token("paragraph_close", "p", -1),
    ]);
    return [...blanks.flat(), token];
  });
}

/** Ảnh ngoài route của app hiện thành link, không tự tải. */
function foreignImagesToLinks(children: readonly Token[], Token: TokenConstructor): Token[] {
  return children.flatMap((token) => {
    const src = token.type === "image" ? String(token.attrGet("src") ?? "") : null;
    if (src === null || isDescriptionImageSrc(src)) return [token];
    const text = (content: string) => Object.assign(new Token("text", "", 0), { content });
    const open = Object.assign(new Token("link_open", "a", 1), { attrs: [["href", src]], meta: null });
    const title = token.attrGet("title");
    if (title) open.attrSet("title", String(title));
    return [text("!"), open, text(token.content || src), new Token("link_close", "a", -1)];
  });
}

const PUNCTUATION_AFTER = /[,;)]/;
const NOTHING_BEFORE = /^[\s(]?$/;

/**
 * Dấu sao đứng rời rồi tới `,` `;` `)` là dấu sao thật: `SELECT *, count(*)` trong mô tả cũ. `serializeDoc` không ghi
 * phần nhấn mạnh nào như vậy; dấu mở lại ngay sau dấu đóng (`**a***, b*`) thì vẫn nhận.
 */
function refuseEmphasisBeforePunctuation(md: InstanceType<typeof MarkdownIt>): void {
  const State = md.inline.State;
  md.inline.State = class extends State {
    override scanDelims(start: number, canSplitWord: boolean) {
      const run = super.scanDelims(start, canSplitWord);
      const isLiteral = PUNCTUATION_AFTER.test(this.src[start + run.length] ?? "") && NOTHING_BEFORE.test(this.src[start - 1] ?? "");
      return isLiteral ? { ...run, can_open: false } : run;
    }
  };
}

/**
 * markdown-it chỉ bật những cú pháp editor giữ được. Bảng, HTML, `[1]: url`, thực thể, thụt 4 dấu cách… để nguyên là
 * chữ: mô tả cũ là chữ thuần, hiểu nhầm thành cú pháp thì mất nội dung.
 */
export function createTokenizer({ literalBackslash = false } = {}): InstanceType<typeof MarkdownIt> {
  const md = new MarkdownIt({ html: false, breaks: true, linkify: true });
  md.disable(["table", "reference", "lheading", "code", "html_block", "html_inline", "autolink", "entity"]);
  refuseEmphasisBeforePunctuation(md);
  // Mô tả cũ có đường dẫn Windows: dấu `\` là chữ, không phải dấu thoát.
  if (literalBackslash) md.disable("escape");
  md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
  md.validateLink = (url) => isSafeLinkHref(url) || isDescriptionImageSrc(url);
  md.normalizeLink = (url) => url;
  md.normalizeLinkText = (url) => url;

  // Hai luật gốc bỏ dấu cách đầu dòng sau ngắt dòng; ở đây giữ để chữ thụt lề hiện như cũ.
  md.inline.ruler.before("escape", "escaped_newline", (state, silent) => {
    if (literalBackslash || !state.src.startsWith("\\\n", state.pos)) return false;
    if (!silent) state.push("hardbreak", "br", 0);
    state.pos += 2;
    return true;
  });
  md.inline.ruler.at("newline", (state, silent) => {
    if (state.src[state.pos] !== "\n") return false;
    if (!silent) state.push("hardbreak", "br", 0);
    state.pos += 1;
    return true;
  });
  md.core.ruler.after("block", "description_blocks", (state) => {
    state.tokens = keepBlankLines(state.tokens, state.Token);
    markTaskLists(state.tokens);
    for (const token of state.tokens) {
      if (token.type === "inline" && token.content === EMPTY_PARAGRAPH) token.content = "";
    }
  });
  md.core.ruler.after("inline", "description_images", (state) => {
    for (const token of state.tokens) {
      if (token.children) token.children = foreignImagesToLinks(token.children, state.Token);
    }
  });
  return md;
}
