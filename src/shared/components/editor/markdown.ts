import { getSchema } from "@tiptap/core";
import { Fragment, type Node, type Schema } from "@tiptap/pm/model";
import { MarkdownParser } from "prosemirror-markdown";
import { hasLiteralBackslash } from "@/shared/utils/description-text";
import { editorExtensions } from "./extensions";
import { normalizeDoc, serializeDoc } from "./markdown-serializer";
import { createTokenizer } from "./markdown-tokenizer";

export const descriptionSchema: Schema = getSchema(editorExtensions());

const TOKENS: ConstructorParameters<typeof MarkdownParser>[2] = {
  paragraph: { block: "paragraph" },
  heading: { block: "heading", getAttrs: (token) => ({ level: Number(token.tag.slice(1)) }) },
  blockquote: { block: "blockquote" },
  bullet_list: { block: "bulletList" },
  ordered_list: { block: "orderedList", getAttrs: (token) => ({ start: Number(token.attrGet("start") ?? 1) }) },
  list_item: { block: "listItem" },
  task_list: { block: "taskList" },
  task_item: { block: "taskItem", getAttrs: (token) => ({ checked: token.meta?.checked === true }) },
  fence: { block: "codeBlock", getAttrs: (token) => ({ language: token.info.trim() || null }), noCloseToken: true },
  hr: { node: "horizontalRule" },
  hardbreak: { node: "hardBreak" },
  image: {
    node: "image",
    getAttrs: (token) => ({
      src: token.attrGet("src"),
      title: token.attrGet("title"),
      alt: token.children?.map((child) => child.content).join("") || null,
    }),
  },
  strong: { mark: "bold" },
  em: { mark: "italic" },
  s: { mark: "strike" },
  link: { mark: "link", getAttrs: (token) => ({ href: token.attrGet("href"), title: token.attrGet("title") }) },
  code_inline: { mark: "code", noCloseToken: true },
};

const parser = new MarkdownParser(descriptionSchema, createTokenizer(), TOKENS);
const literalParser = new MarkdownParser(descriptionSchema, createTokenizer({ literalBackslash: true }), TOKENS);

function wordCharacters(text: string): string {
  return (text.match(/[\p{L}\p{N}]/gu) ?? []).join("").toLowerCase();
}

/** Mỗi dòng thành một dòng chữ thường, không hiểu cú pháp nào. */
function plainTextDoc(text: string): Node {
  const { doc, paragraph, hardBreak } = descriptionSchema.nodes;
  const paragraphs = text.split("\n\n").map((block) => {
    const lines = block.split("\n").map((line) => (line ? [descriptionSchema.text(line)] : []));
    return paragraph.create(null, lines.flatMap((line, i) => (i ? [hardBreak.create(), ...line] : line)));
  });
  return doc.create(null, paragraphs);
}

/**
 * Markdown (hoặc mô tả cũ dạng chữ thuần) → tài liệu của editor. Nếu cách hiểu Markdown làm rơi hoặc đổi chữ, số nào
 * của bản gốc thì hiện nguyên văn: thà mất định dạng còn hơn mất nội dung.
 */
export function markdownToDoc(source: string): Node {
  const text = source.replace(/\r\n?/g, "\n").replace(/\0/g, "");
  try {
    const parsed = (hasLiteralBackslash(text) ? literalParser : parser).parse(text);
    parsed.check();
    if (wordCharacters(serializeDoc(parsed)) === wordCharacters(text)) return parsed;
  } catch {
    // Nội dung lược đồ không nhận: dùng bản nguyên văn bên dưới.
  }
  return plainTextDoc(text);
}

/** Chữ người dùng thấy, kể cả dấu cách giữa các chữ. */
function visibleText(doc: Node): string {
  return normalizeDoc(doc).textBetween(0, normalizeDoc(doc).content.size, "\n", "\n").replace(/[^\S\n]*\n\s*/g, "\n").trim();
}

function survivesRoundTrip(node: Node): boolean {
  const doc = node.type.name === "doc" ? node : descriptionSchema.nodes.doc.create(null, node);
  return visibleText(markdownToDoc(serializeDoc(doc))) === visibleText(doc);
}

const EMPHASIS = ["bold", "italic", "strike"];

/** Bỏ đậm / nghiêng / gạch của những đoạn mà dấu Markdown dính nhau đến mức đọc lại thành chữ `*`. */
function dropAmbiguousEmphasis(node: Node): Node {
  if (node.isLeaf || node.type.spec.code) return node;
  if (!node.isTextblock) return node.copy(Fragment.fromArray(node.children.map(dropAmbiguousEmphasis)));
  if (survivesRoundTrip(node)) return node;
  const plain = node.children.map((child) => child.mark(child.marks.filter((mark) => !EMPHASIS.includes(mark.type.name))));
  return node.copy(Fragment.fromArray(plain));
}

/** Tài liệu của editor → Markdown để lưu; chữ đọc lại luôn như chữ đang thấy. */
export function docToMarkdown(doc: Node): string {
  return serializeDoc(survivesRoundTrip(doc) ? doc : dropAmbiguousEmphasis(doc));
}
