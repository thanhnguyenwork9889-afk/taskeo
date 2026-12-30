import type { JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";
import { descriptionToText } from "@/shared/utils/description-text";
import { descriptionSchema, docToMarkdown, markdownToDoc } from "../markdown";

const reopen = (doc: Node) => markdownToDoc(docToMarkdown(doc));
const wordCharacters = (text: string) => (text.match(/[\p{L}\p{N}]/gu) ?? []).join("");

describe("mô tả cũ dạng chữ thuần", () => {
  it.each([
    ["xuống dòng", "Dòng một\nDòng hai\n\nĐoạn mới", 'doc(paragraph("Dòng một", hardBreak, "Dòng hai"), paragraph("Đoạn mới"))'],
    ["dòng trống thừa", "a\n\n\nb", 'doc(paragraph("a"), paragraph, paragraph("b"))'],
    ["thụt lề", "a\n    thụt", 'doc(paragraph("a", hardBreak, "    thụt"))'],
    ["CRLF", "a\r\nb", 'doc(paragraph("a", hardBreak, "b"))'],
    ["gạch dưới bằng dấu =", "Tiêu đề\n===", 'doc(paragraph("Tiêu đề", hardBreak, "==="))'],
    ["thẻ HTML", "a <b>x</b> <script>alert(1)</script>", 'doc(paragraph("a <b>x</b> <script>alert(1)</script>"))'],
    ["thực thể HTML", "&lt; &nbsp;", 'doc(paragraph("&lt; &nbsp;"))'],
    ["đường dẫn Windows", "\\\\server\\share \\.", 'doc(paragraph("\\\\\\\\server\\\\share \\\\."))'],
    ["dấu sao trong câu lệnh", "SELECT *, count(*) from t", 'doc(paragraph("SELECT *, count(*) from t"))'],
    ["ô việc ngoài danh sách", "[x] việc", 'doc(paragraph("[x] việc"))'],
  ])("giữ %s", (_name, source, expected) => {
    expect(markdownToDoc(source).toString()).toBe(expected);
  });

  it.each(["a | b\n- | -\n1 | 2", "a | b\n--|--\n1 | 2", "[1]: http://x.com\nabc", "1. một\n3. ba", ">".repeat(150) + " sâu"])(
    "không rơi chữ, số nào: %s",
    (source) => {
      expect(wordCharacters(docToMarkdown(markdownToDoc(source)))).toBe(wordCharacters(source));
    },
  );

  it("URL gõ trần thành link và lưu lại đúng như cũ", () => {
    const source = "Xem https://example.com/a_b?x=1&y=2 nhé";
    const doc = markdownToDoc(source);
    expect(doc.firstChild?.child(1).marks[0].attrs.href).toBe("https://example.com/a_b?x=1&y=2");
    expect(docToMarkdown(doc)).toBe(source);
  });
});

describe("cú pháp hỗ trợ", () => {
  it("lưu rồi mở lại không đổi một ký tự", () => {
    const source =
      "# H1\n\n**đậm** *nghiêng* ~~gạch~~ `mã` [link](https://a.b/c)\n\n- a\n  - b\n- c\n\n1. x\n2. y\n\n- [ ] t\n- [x] u\n  - [ ] v\n\n> q1\n> q2\n\n```js\nlet a = 1;\n```\n\n![hình](/api/files/images/abc)\n\n---\n\nhết";
    expect(docToMarkdown(markdownToDoc(source))).toBe(source);
  });

  it("đậm liền nghiêng giữ cả hai định dạng", () => {
    const source = "**đậm***nghiêng*";
    expect(markdownToDoc(source).toString()).toBe('doc(paragraph(bold("đậm"), italic("nghiêng")))');
    expect(docToMarkdown(markdownToDoc(source))).toBe(source);
  });

  it("code trong link vẫn giữ link", () => {
    const source = "[`npm`](https://npmjs.com)";
    expect(docToMarkdown(markdownToDoc(source))).toBe(source);
  });

  it("tài liệu rỗng lưu thành chuỗi rỗng", () => {
    expect(docToMarkdown(markdownToDoc(""))).toBe("");
    expect(docToMarkdown(markdownToDoc("  \n\n"))).toBe("");
  });
});

describe("dấu câu sát phần nhấn mạnh", () => {
  const paragraph = (...content: JSONContent[]) => descriptionSchema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph", content }] });
  const text = (value: string, ...marks: string[]): JSONContent => ({ type: "text", text: value, marks: marks.map((type) => ({ type })) });

  it.each([
    ["đuôi", paragraph(text("Đậm", "bold"), text(" và "), text("Lưu ý:", "bold"), text("nộp trước")), "**Đậm** và **Lưu ý**:nộp trước"],
    ["đầu và đuôi", paragraph(text("a"), text('"trích"', "italic"), text("nhé")), 'a"*trích*"nhé'],
    ["mở đầu bằng dấu phẩy", paragraph(text("a "), text(", b", "italic"), text(" c")), "a , *b* c"],
    ["có dấu cách", paragraph(text("Lưu ý:", "bold"), text(" nộp")), "**Lưu ý:** nộp"],
  ])("không thêm dấu cách nào: %s", (_name, doc, saved) => {
    expect(docToMarkdown(doc)).toBe(saved);
    expect(reopen(doc).textContent).toBe(doc.textContent);
  });
});

describe("định dạng viết tiếp trước dấu phẩy", () => {
  it.each([
    "**~~Huỷ buổi họp~~**~~, dời lịch~~",
    "*~~việc cũ~~*~~; bỏ~~",
    "[*mục A*](https://a.vn)*, mục B*",
    "[~~mục A~~](https://a.vn)~~, mục B~~",
  ])("%s lưu lại y nguyên", (source) => {
    expect(docToMarkdown(markdownToDoc(source))).toBe(source);
  });

  it("có dấu cách ở giữa → chỉ dấu câu ra ngoài, chữ vẫn giữ định dạng", () => {
    const strike = { type: "strike" };
    const content = [
      { type: "text", text: "cũ ", marks: [{ type: "bold" }, strike] },
      { type: "text", text: ", bỏ", marks: [strike] },
    ];
    const saved = docToMarkdown(descriptionSchema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph", content }] }));
    expect(saved).toBe("**~~cũ~~** , ~~bỏ~~");
    expect(docToMarkdown(markdownToDoc(saved))).toBe(saved);
  });
});

describe("link và ảnh không an toàn", () => {
  it.each(["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "file:///c", "//evil.vn", "/api/x"])(
    "không tạo link %s, chữ vẫn còn",
    (href) => {
      const doc = markdownToDoc(`[x](${href}) ![y](${href})`);
      expect(doc.toString()).not.toMatch(/link|image/);
      expect(doc.textContent).toContain(href);
    },
  );

  it("ảnh ở máy chủ khác thành link, không tự tải", () => {
    const doc = markdownToDoc("![theo dõi](https://evil.vn/p.png)");
    expect(doc.toString()).toBe('doc(paragraph("!", link("theo dõi")))');
    expect(reopen(doc).eq(doc)).toBe(true);
  });

  it("bỏ link không an toàn khi lưu", () => {
    const link = descriptionSchema.marks.link.create({ href: "javascript:alert(1)" });
    const paragraph = descriptionSchema.nodes.paragraph.create(null, descriptionSchema.text("x", [link]));
    expect(docToMarkdown(descriptionSchema.nodes.doc.create(null, paragraph))).toBe("x");
  });
});

const SEED = 7919;
const DOCUMENTS = 1500;
const WORDS = ["chữ", "Việt", "*", "_", "a*b*", "# x", "- y", "1. z", "2) z", "[a](b)", "`", "~~", "<b>", "&amp;", "\\", "\\d", ", x", ") y", ".env,", "  ", "!", "|", "> q", "+ p", "https://a.vn/x_y_z", "===", "---", "[ ] k"];
const LEGACY = ["a", "chữ", "*", "_", "`", "~~", "|", "<b>", "[1]: http://x.vn", "\n", "\n\n", "    ", "- ", "1. ", "3) ", "#", " ", "> ", "![a](http://b.vn/c)", "[x] ", "](", "https://a.vn/b?c=1&d=2", "&amp;", "\\", "---", "```", "**", "|-|", ", ", "(*)"];

/** Bộ sinh ngẫu nhiên có hạt giống (mulberry32), để lần chạy nào cũng cùng dữ liệu. */
function createRandom(seed: number): (max: number) => number {
  let state = seed;
  return (max) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * max);
  };
}

function createGenerator(random: (max: number) => number) {
  const pick = <T>(items: readonly T[]): T => items[random(items.length)];
  const times = <T>(max: number, make: () => T): T[] => Array.from({ length: 1 + random(max) }, make);
  const marks = [{ type: "bold" }, { type: "italic" }, { type: "strike" }, { type: "code" }, { type: "link", attrs: { href: "https://a.vn/b_(c)" } }];
  const text = (): JSONContent => ({ type: "text", text: pick(WORDS), ...(random(3) === 0 && { marks: [pick(marks)] }) });
  const paragraph = (): JSONContent => ({ type: "paragraph", content: times(4, () => (random(8) ? text() : { type: "hardBreak" })) });
  const item = (type: string, depth: number, attrs?: object): JSONContent => ({
    type,
    attrs,
    content: [paragraph(), ...(random(3) ? [] : [block(depth + 1)])],
  });
  function block(depth = 0): JSONContent {
    switch (random(depth > 1 ? 3 : 9)) {
      case 3: return { type: "heading", attrs: { level: 1 + random(6) }, content: times(3, text) };
      case 4: return { type: "bulletList", content: times(3, () => item("listItem", depth)) };
      case 5: return { type: "orderedList", attrs: { start: 1 + random(12) }, content: times(3, () => item("listItem", depth)) };
      case 6: return { type: "taskList", content: times(3, () => item("taskItem", depth, { checked: random(2) === 1 })) };
      case 7: return { type: "blockquote", content: [paragraph(), block(depth + 1)] };
      case 8: return { type: "codeBlock", content: [{ type: "text", text: pick(["a\n  *b*\n```\n", "\n\nx", "`", "C:\\new `x` \\d"]) }] };
      default: return paragraph();
    }
  }
  return { pick, times, block };
}

function structure(doc: Node): string {
  const names: string[] = [];
  doc.descendants((node) => {
    const { checked = "", level = "", start = "" } = node.attrs;
    if (node.isBlock) names.push(`${node.type.name}${checked}${level}${start}`);
  });
  return names.join().replace(/(?:,?paragraph)+$/, "");
}

/** Chữ theo dòng, giữ dấu cách giữa các chữ; chỉ bỏ dấu cách ở mép dòng và dòng trống. */
const visible = (doc: Node) =>
  doc.textBetween(0, doc.content.size, "\n", "\n").split("\n").map((line) => line.trim()).filter(Boolean).join("\n");

/** Chữ nằm trong link và trong code: hai định dạng không bao giờ được phép rơi. */
function marked(doc: Node): string {
  const found = { link: "", code: "" };
  doc.descendants((node) => {
    for (const mark of node.marks) {
      if (mark.type.name === "link" && node.text?.trim()) found.link += `${mark.attrs.href} ${node.text.trim()};`;
      if (mark.type.name === "code") found.code += node.text;
    }
  });
  return JSON.stringify(found).replace(/\s/g, "");
}

describe("nội dung ngẫu nhiên", () => {
  const generator = createGenerator(createRandom(SEED));

  it("tài liệu bất kỳ giữ chữ, cấu trúc và không đổi ở lần lưu sau", () => {
    for (let i = 0; i < DOCUMENTS; i++) {
      const doc = descriptionSchema.nodeFromJSON({ type: "doc", content: generator.times(3, () => generator.block()) });
      const saved = docToMarkdown(doc);
      const again = markdownToDoc(saved);
      expect(visible(again), saved).toBe(visible(doc));
      expect(structure(again), saved).toBe(structure(doc));
      expect(marked(again), saved).toBe(marked(doc));
      expect(docToMarkdown(again)).toBe(saved);
      expect(descriptionToText(saved), saved).toBe(visible(doc).replace(/\s+/g, " "));
    }
  });

  it("chữ thuần bất kỳ không rơi chữ, số nào", () => {
    for (let i = 0; i < DOCUMENTS; i++) {
      const source = generator.times(12, () => generator.pick(LEGACY)).join("");
      const saved = docToMarkdown(markdownToDoc(source));
      expect(wordCharacters(saved), source).toBe(wordCharacters(source));
      expect(docToMarkdown(markdownToDoc(saved)), source).toBe(saved);
    }
  });
});
