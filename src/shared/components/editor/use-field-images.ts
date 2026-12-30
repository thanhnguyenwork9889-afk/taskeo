"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Editor } from "@tiptap/core";
import { useUI } from "@/shared/components/layout/ui-context";
import { isAcceptedImage } from "./image-files";
import { addPlaceholder, markFailedPlaceholders, removePlaceholder } from "./image-placeholders";
import { imageUploads } from "./image-uploads";
import type { RichTextFieldProps } from "./rich-text-field";

const WRONG_TYPE_MESSAGE = "Chỉ chèn được hình PNG, JPEG, WebP hoặc GIF.";

/** Chèn, tải lại và bỏ hình của một ô. */
export function useFieldImages(editor: Editor, { draftKey, images }: Pick<RichTextFieldProps, "draftKey" | "images">) {
  const { notify } = useUI();
  const uploads = useSyncExternalStore(imageUploads.subscribe, () => imageUploads.list(draftKey), () => imageUploads.list(draftKey));

  useEffect(() => {
    const failed = uploads.filter((item) => item.status === "failed").map((item) => item.id);
    const tr = markFailedPlaceholders(editor.state, failed);
    if (tr) editor.view.dispatch(tr);
  }, [editor, uploads]);

  const add = (files: File[], at?: number) => {
    if (images.unavailable) return notify(images.unavailable);
    const accepted = files.filter(isAcceptedImage);
    if (accepted.length < files.length) notify(WRONG_TYPE_MESSAGE);
    for (const file of accepted) {
      const id = imageUploads.start(draftKey, file, images.upload);
      editor.view.dispatch(addPlaceholder(editor.state, { id, name: file.name, pos: at ?? editor.state.selection.to }));
    }
  };

  // Nút vừa bấm sẽ biến mất: đưa con trỏ về ô trước, nếu không chỗ đang đứng rơi về đầu trang và lúc rời ô không lưu.
  const retry = (id: string) => {
    editor.view.focus();
    imageUploads.retry(draftKey, id, images.upload);
  };

  const dismiss = (id: string) => {
    editor.view.focus();
    imageUploads.dismiss(draftKey, id);
    editor.view.dispatch(removePlaceholder(editor.state, id));
  };

  return { uploads, add, retry, dismiss };
}
