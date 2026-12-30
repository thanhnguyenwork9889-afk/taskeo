import type { Editor } from "@tiptap/core";
import { Fragment, Node } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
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

/** Đổi nội dung thành `markdown`, chỉ thay đoạn khác nhau để hình đang tải không mất chỗ chờ. */
export function replaceWithMarkdown(state: EditorState, markdown: string): Transaction {
  const next = Node.fromJSON(state.schema, markdownToDoc(markdown).toJSON());
  const start = state.doc.content.findDiffStart(next.content);
  const end = state.doc.content.findDiffEnd(next.content);
  if (start === null || !end) return state.tr;
  // Đoạn lặp lại làm hai mép chồng lên nhau: đẩy mép cuối ra cho đủ.
  const overlap = Math.max(0, start - Math.min(end.a, end.b));
  const tr = state.tr.replace(start, end.a + overlap, next.slice(start, end.b + overlap));
  return tr.doc.eq(next) ? tr : state.tr.replaceWith(0, state.doc.content.size, next.content);
}

/** Thay nội dung mà không tính là người dùng sửa, cũng không cho Ctrl+Z quay về bản trước. */
export function showMarkdown(editor: Editor, markdown: string): void {
  const tr = replaceWithMarkdown(editor.state, markdown);
  editor.view.dispatch(tr.setMeta("addToHistory", false).setMeta("preventUpdate", true));
}
