import type { Editor } from "@tiptap/core";
import { Fragment, Node } from "@tiptap/pm/model";
import { descriptionSchema, docToMarkdown, markdownToDoc } from "./markdown";

/** Bỏ các đoạn trống ở cuối: editor tự thêm một đoạn để gõ tiếp sau danh sách hay khối code. */
function withoutTrailingBlanks(doc: Node): Node {
  let count = doc.childCount;
  while (count > 0 && doc.child(count - 1).type.name === "paragraph" && doc.child(count - 1).childCount === 0) count--;
  return doc.copy(Fragment.fromArray(doc.children.slice(0, count)));
}

/** Nội dung editor → Markdown như server sẽ lưu (đã bỏ khoảng trắng hai đầu). */
export function editorMarkdown(doc: Node): string {
  const trimmed = withoutTrailingBlanks(doc);
  if (trimmed.childCount === 0) return "";
  return docToMarkdown(Node.fromJSON(descriptionSchema, trimmed.toJSON())).trim();
}

/** Thay cả nội dung mà không tính là người dùng sửa, cũng không cho Ctrl+Z quay về bản trước. */
export function showMarkdown(editor: Editor, markdown: string): void {
  const doc = Node.fromJSON(editor.schema, markdownToDoc(markdown).toJSON());
  const { tr } = editor.state;
  editor.view.dispatch(tr.replaceWith(0, tr.doc.content.size, doc.content).setMeta("addToHistory", false).setMeta("preventUpdate", true));
}
