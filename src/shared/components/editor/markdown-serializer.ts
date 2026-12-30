import { Fragment, Mark, type Node } from "@tiptap/pm/model";
import { MarkdownSerializer, type MarkdownSerializerState } from "prosemirror-markdown";
import { isSafeLinkHref } from "./links";
import { EMPTY_PARAGRAPH } from "./markdown-tokenizer";

const MAX_LIST_START = 999_999;

function escapeInline(text: string): string {
  return text
    .replace(/[\r\n]+/g, " ")
    .replace(/[\\`*~[\]_]/g, "\\$&")
    .replace(/:(?=\/\/)/g, "\\:")
    .replace(/(mailto):/gi, "$1\\:");
}

/** Ký tự chỉ có nghĩa ở đầu dòng: `#`, `>`, `-`, `+`, `1.`, `1)`. */
function escapeLineStart(text: string): string {
  return text.replace(/^(\s*)([#>+-])/, "$1\\$2").replace(/^(\s*\d{1,9})([.)])/, "$1\\$2");
}

/** Trước nút này trên cùng dòng chưa có gì ngoài dấu cách. */
function isAtLineStart(parent: Node, index: number): boolean {
  for (let i = index - 1; i >= 0; i--) {
    const node = parent.child(i);
    if (node.type.name === "hardBreak") return true;
    if (!node.isText || node.text?.trim()) return false;
  }
  return true;
}

function siblingText(parent: Node, index: number): string {
  if (index < 0 || index >= parent.childCount) return " ";
  const node = parent.child(index);
  if (node.type.name === "hardBreak") return " ";
  return node.isText && node.marks.length === 0 ? (node.text ?? "") : "x";
}

/** URL đứng riêng, chữ trùng địa chỉ: ghi nguyên URL vì lúc đọc lại tự thành link. */
function isBareLink(parent: Node, index: number): boolean {
  if (index < 0 || index >= parent.childCount) return false;
  const node = parent.child(index);
  const [mark] = node.marks;
  if (!node.isText || node.marks.length !== 1 || mark.type.name !== "link") return false;
  return (
    !mark.attrs.title &&
    node.text === mark.attrs.href &&
    /^https?:\/\/[\w.-]+(?::\d+)?(?:\/[\w./%?=&#+-]*)?(?<=[\w/])$/i.test(mark.attrs.href) &&
    /\s$/.test(siblingText(parent, index - 1)) &&
    /^\s/.test(siblingText(parent, index + 1))
  );
}

/** Phần `(địa chỉ "tên")` của link và ảnh. */
function destination(url: string, title: unknown): string {
  const escape = (value: string) => value.replace(/[\r\n]+/g, " ").replace(/[\\<>"&]/g, "\\$&");
  return title ? `(<${escape(url)}> "${escape(String(title))}")` : /[\\<>"&()\s]/.test(url) ? `(<${escape(url)}>)` : `(${url})`;
}

function codeFence(content: string): string {
  const longest = Math.max(2, ...(content.match(/`+/g) ?? []).map((ticks) => ticks.length));
  return "`".repeat(longest + 1);
}

/** Dấu bọc code trong dòng; đệm dấu cách khi nội dung chạm dấu ` ở mép. */
function codeTicks(node: Node, side: "open" | "close"): string {
  const text = node.text ?? "";
  const runs = new Set((text.match(/`+/g) ?? []).map((ticks) => ticks.length));
  let size = 1;
  while (runs.has(size)) size += 1;
  const pad = /^`|`$|^ .*[^ ].* $/.test(text) ? " " : "";
  return side === "open" ? "`".repeat(size) + pad : pad + "`".repeat(size);
}

/** Hai danh sách cùng loại đứng liền nhau phải khác dấu, nếu không lúc đọc lại bị gộp làm một. */
function usesAlternateMarker(parent: Node, index: number): boolean {
  const bullets = ["bulletList", "taskList"];
  const kind = (node: Node) => (bullets.includes(node.type.name) ? "bullet" : node.type.name);
  let run = 0;
  while (index - run - 1 >= 0 && kind(parent.child(index - run - 1)) === kind(parent.child(index))) run += 1;
  return run % 2 === 1;
}

function bulletList(state: MarkdownSerializerState, node: Node, parent: Node, index: number): void {
  const marker = usesAlternateMarker(parent, index) ? "* " : "- ";
  state.renderList(node, "  ", () => marker);
}

function listStart(node: Node): number {
  const start = Number(node.attrs.start ?? 1);
  return Number.isInteger(start) && start >= 0 && start <= MAX_LIST_START ? start : 1;
}

const serializer = new MarkdownSerializer(
  {
    paragraph(state, node) {
      if (node.childCount === 0) state.write(EMPTY_PARAGRAPH);
      else state.renderInline(node);
      state.closeBlock(node);
    },
    heading(state, node) {
      state.write(`${"#".repeat(node.attrs.level)} `);
      state.renderInline(node);
      state.closeBlock(node);
    },
    blockquote: (state, node) => state.wrapBlock("> ", null, node, () => state.renderContent(node)),
    codeBlock(state, node) {
      const fence = codeFence(node.textContent);
      state.write(`${fence}${String(node.attrs.language ?? "").replace(/[`\r\n]/g, "")}\n`);
      state.text(`${node.textContent}\n`, false);
      state.write(fence);
      state.closeBlock(node);
    },
    horizontalRule(state, node) {
      state.write("---");
      state.closeBlock(node);
    },
    bulletList,
    taskList: bulletList,
    orderedList(state, node, parent, index) {
      const start = listStart(node);
      const width = String(start + node.childCount - 1).length;
      const suffix = usesAlternateMarker(parent, index) ? ")" : ".";
      state.renderList(node, " ".repeat(width + 2), (i) => `${start + i}${suffix}`.padEnd(width + 2));
    },
    listItem: (state, node) => state.renderContent(node),
    taskItem(state, node) {
      state.write(node.attrs.checked ? "[x] " : "[ ] ");
      state.renderContent(node);
    },
    image(state, node) {
      const alt = escapeInline(String(node.attrs.alt ?? ""));
      state.write(`![${alt}]${destination(String(node.attrs.src ?? ""), node.attrs.title)}`);
    },
    hardBreak(state, node, parent, index) {
      state.write(isAtLineStart(parent, index) ? "\\\n" : "\n");
    },
    text(state, node, parent, index) {
      if (isBareLink(parent, index)) return state.text(node.text ?? "", false);
      const text = escapeInline(node.text ?? "");
      const isHeadingEnd = parent.type.name === "heading" && index === parent.childCount - 1;
      const escaped = isAtLineStart(parent, index) ? escapeLineStart(text) : text;
      state.text(isHeadingEnd ? escaped.replace(/(?<!\\)#(#*\s*)$/, "\\#$1") : escaped, false);
    },
  },
  {
    bold: { open: "**", close: "**", mixable: true, expelEnclosingWhitespace: true },
    italic: { open: "*", close: "*", mixable: true, expelEnclosingWhitespace: true },
    strike: { open: "~~", close: "~~", mixable: true, expelEnclosingWhitespace: true },
    link: {
      open: (_state, mark, parent, index) => (isBareLink(parent, index) || !isSafeLinkHref(mark.attrs.href) ? "" : "["),
      close: (_state, mark: Mark, parent, index) =>
        isBareLink(parent, index - 1) || !isSafeLinkHref(mark.attrs.href)
          ? ""
          : `]${destination(mark.attrs.href, mark.attrs.title)}`,
      mixable: true,
    },
    code: {
      open: (_state, _mark, parent, index) => codeTicks(parent.child(index), "open"),
      close: (_state, _mark, parent, index) => codeTicks(parent.child(index - 1), "close"),
      escape: false,
    },
  },
  { hardBreakNodeName: "hardBreak" },
);

const EMPHASIS = new Set(["bold", "italic", "strike"]);
const ENDS_WITH_PUNCTUATION = /[\p{P}\p{S}]+$/u;
const STARTS_WITH_PUNCTUATION = /^[\p{P}\p{S}]+/u;
/** Dấu mà bộ đọc không cho phần nhấn mạnh mở đầu bằng, xem `markdown-tokenizer.ts`. */
const STARTS_WITH_CLOSING_PUNCTUATION = /^[\s,;)]*[,;)]/;
const WORD_START = /^[^\s\p{P}\p{S}]/u;
const WORD_END = /[^\s\p{P}\p{S}]$/u;

/** Giữa hai nút có dấu cách và kiểu khác nhau: dấu nhấn mạnh chung cũng bị đóng rồi mở lại sau dấu cách. */
function reopensAfterSpace(node: Node, before: Node | undefined): boolean {
  if (!before?.isText || Mark.sameSet(node.marks, before.marks)) return false;
  return /\s$/.test(before.text ?? "") || /^\s/.test(node.text ?? "");
}

/** Bỏ nhấn mạnh ở các dấu `,` `;` `)` đầu nút khi chúng sẽ đứng ngay sau một dấu mở đứng rời. */
function releaseClosingPunctuation(node: Node, before: Node | undefined): Node[] {
  return releasePunctuation(node, reopensAfterSpace(node, before) ? undefined : before, STARTS_WITH_CLOSING_PUNCTUATION);
}

/** Tách phần dấu câu khớp `edge` khỏi `node` và bỏ ở phần đó các kiểu nhấn mạnh mà `neighbor` không có. */
function releasePunctuation(node: Node, neighbor: Node | undefined, edge: RegExp): Node[] {
  const lost = node.marks.filter((mark) => EMPHASIS.has(mark.type.name) && !mark.isInSet(neighbor?.marks ?? []));
  const text = node.text ?? "";
  const punctuation = edge.exec(text);
  if (lost.length === 0 || !punctuation) return [node];
  const released = node.type.schema.text(punctuation[0], node.marks.filter((mark) => !lost.includes(mark)));
  const rest = text.length > punctuation[0].length ? [node.type.schema.text(text.replace(edge, ""), node.marks)] : [];
  return edge !== ENDS_WITH_PUNCTUATION ? [released, ...rest] : [...rest, released];
}

/**
 * Markdown không cho dấu đóng `**` đứng giữa dấu câu và chữ (`**Lưu ý:**nộp`); thư viện sẽ tự chèn dấu cách. Đưa dấu
 * câu ra ngoài phần đậm để không thêm chữ nào.
 */
function movePunctuationOut(nodes: readonly Node[]): Node[] {
  const moved = nodes.flatMap((node, i) => {
    if (!isPlainText(node)) return [node];
    const before = nodes[i - 1];
    const after = nodes[i + 1];
    const tail = after?.isText && WORD_START.test(after.text ?? "") ? releasePunctuation(node, after, ENDS_WITH_PUNCTUATION) : [node];
    if (!before?.isText || !WORD_END.test(before.text ?? "")) return tail;
    return [...releasePunctuation(tail[0], before, STARTS_WITH_PUNCTUATION), ...tail.slice(1)];
  });
  // Sau bước trên, nút đứng trước mới có kiểu cuối cùng để so.
  return moved.flatMap((node, i) => (isPlainText(node) ? releaseClosingPunctuation(node, moved[i - 1]) : [node]));
}

const isBlank = (node: Node) => node.type.name === "hardBreak" || (node.isText && !node.text?.trim());
const isPlainText = (node: Node | undefined): node is Node =>
  node?.isText === true && !node.marks.some((mark) => mark.type.name === "code");

/** Bỏ dấu cách ở hai mép và ngắt dòng ở cuối đoạn: Markdown không giữ được, để lại thì lưu lần sau lại khác. */
function trimTextblock(block: Node): Node {
  let nodes = [...block.children];
  while (nodes.length > 0 && isBlank(nodes[nodes.length - 1])) nodes = nodes.slice(0, -1);
  while (nodes.length > 0 && nodes[0].isText && isBlank(nodes[0])) nodes = nodes.slice(1);
  const first = nodes[0];
  if (isPlainText(first)) nodes = [first.type.schema.text(first.text!.trimStart(), first.marks), ...nodes.slice(1)];
  const last = nodes[nodes.length - 1];
  if (isPlainText(last)) nodes = [...nodes.slice(0, -1), last.type.schema.text(last.text!.trimEnd(), last.marks)];
  return block.copy(Fragment.fromArray(movePunctuationOut(nodes)));
}

function normalize(node: Node): Node {
  if (node.type.spec.code || node.isLeaf) return node;
  if (node.isTextblock) return trimTextblock(node);
  return node.copy(Fragment.fromArray(node.children.map(normalize)));
}

function withoutTrailingBlanks(doc: Node): Node {
  let blocks = doc.children;
  while (blocks.length > 0 && blocks[blocks.length - 1].type.name === "paragraph" && blocks[blocks.length - 1].childCount === 0) {
    blocks = blocks.slice(0, -1);
  }
  return doc.copy(Fragment.fromArray([...blocks]));
}

/** Danh sách đánh số không bắt đầu từ 1 chỉ được nhận ra sau một dòng trống. */
function needsLooseLists(doc: Node): boolean {
  let found = false;
  doc.descendants((node, _pos, parent) => {
    if (node.type.name === "orderedList" && listStart(node) !== 1 && parent !== doc) found = true;
    return !found;
  });
  return found;
}

/** Dạng mà Markdown giữ được trọn vẹn. */
export function normalizeDoc(doc: Node): Node {
  return withoutTrailingBlanks(normalize(doc));
}

export function serializeDoc(doc: Node): string {
  const content = normalizeDoc(doc);
  if (content.childCount === 0) return "";
  return serializer.serialize(content, { tightLists: !needsLooseLists(content) }).trimEnd();
}
