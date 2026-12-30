"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { useDraftSave } from "@/shared/hooks/use-draft-save";
import type { TextSaveResult } from "@/shared/utils/text-save";
import { editorMarkdown, showMarkdown } from "./editor-content";
import { placeImage, type UploadedImage } from "./image-placeholders";
import { imageUploads } from "./image-uploads";

interface RichTextSaveOptions {
  editor: Editor;
  value: string;
  draftKey: string;
  maxLength: number;
  save: (markdown: string) => Promise<TextSaveResult>;
  /** Số hình đang tải: chưa thay nội dung khi còn hình chờ chỗ. */
  uploadCount: number;
  onUploadFailedAfterClose: (fileName: string, message: string) => void;
}

/** Nội dung editor ở lần đồng bộ gần nhất: khác nó nghĩa là người dùng đã sửa. */
interface Synced {
  editor: Editor;
  doc: Node;
  text: string;
}

/**
 * Tự lưu của editor, cùng quy tắc với `AutoSaveText`. Chỉ gửi khi nội dung thật sự bị sửa: mở ra xem không bao giờ
 * ghi lại mô tả cũ theo cách viết Markdown của app.
 */
export function useRichTextSave({ editor, value, draftKey, maxLength, save, uploadCount, onUploadFailedAfterClose }: RichTextSaveOptions) {
  const { settled, failed, canDiscard, send, keep, discard: discardDraft } = useDraftSave({ draftKey, value, save });
  const synced = useRef<Synced | null>(null);

  const show = (markdown: string) => {
    showMarkdown(editor, markdown);
    synced.current = { editor, doc: editor.state.doc, text: markdown };
  };

  const sync = useEffectEvent(() => {
    const last = synced.current;
    if (last?.editor === editor) {
      const isEditing = !editor.state.doc.eq(last.doc);
      if (last.text === settled || isEditing || uploadCount > 0) return;
    }
    show(settled);
  });
  // Trước khi vẽ, để không thấy ô trống chớp qua.
  useLayoutEffect(() => sync(), [editor, settled, uploadCount]);

  const store = (markdown: string) => {
    if (markdown.length > maxLength) keep(markdown);
    else void send(markdown);
  };

  const commit = ({ resend = false } = {}) => {
    const last = synced.current;
    const { doc } = editor.state;
    if (!last || (!resend && doc.eq(last.doc))) return;
    const markdown = editorMarkdown(doc);
    const isSame = markdown === editorMarkdown(last.doc);
    synced.current = { editor, doc, text: isSame && !resend ? last.text : markdown };
    if (resend || !isSame) store(markdown);
  };

  const place = useEffectEvent((id: string, image: UploadedImage) => {
    editor.view.dispatch(placeImage(editor.state, id, image));
    commit();
  });

  const close = useEffectEvent(() => {
    commit();
    let { state } = editor;
    imageUploads.disconnect(draftKey, {
      place(id, image) {
        state = state.apply(placeImage(state, id, image));
        store(editorMarkdown(state.doc));
      },
      onFailure: onUploadFailedAfterClose,
    });
  });

  useEffect(() => {
    imageUploads.connect(draftKey, { place: (id, image) => place(id, image) });
    return () => close();
  }, [editor, draftKey]);

  const discard = () => {
    discardDraft();
    show(value);
  };

  return { failed, canDiscard, tooLong: failed && settled.length > maxLength, commit, discard };
}
