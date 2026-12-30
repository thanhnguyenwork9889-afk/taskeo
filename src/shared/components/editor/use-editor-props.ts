"use client";

import { useLayoutEffect } from "react";
import type { Editor, EditorOptions } from "@tiptap/core";

/** Gắn thuộc tính và hàm xử lý mới nhất vào editor sau mỗi lần render. */
export function useEditorProps(editor: Editor, editorProps: EditorOptions["editorProps"]): void {
  useLayoutEffect(() => editor.setOptions({ editorProps }));
}
