import { act, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";

/** Ô mô tả có định dạng; được tải riêng nên phải đợi. */
export function findEditor(label = "Mô tả"): Promise<HTMLElement> {
  return screen.findByRole("textbox", { name: label }, { timeout: 5000 });
}

export function editorOf(element: HTMLElement): Editor {
  const { editor } = element as HTMLElement & { editor?: Editor };
  if (!editor) throw new Error("Phần tử không phải editor");
  return editor;
}

/** jsdom không gõ được vào vùng `contenteditable` của ProseMirror: chèn chữ ở cuối qua lệnh của editor. */
export async function typeInEditor(element: HTMLElement, text: string): Promise<void> {
  await act(async () => {
    element.focus();
    const editor = editorOf(element);
    editor.commands.setTextSelection(editor.state.doc.content.size);
    editor.view.dispatch(editor.state.tr.insertText(text));
  });
}
