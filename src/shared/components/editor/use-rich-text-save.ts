"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useReducer, useRef } from "react";
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import { useDraftSave } from "@/shared/hooks/use-draft-save";
import { textDrafts } from "@/shared/utils/text-drafts";
import type { TextSaveResult } from "@/shared/utils/text-save";
import { editorMarkdown, replaceWithMarkdown, showMarkdown } from "./editor-content";
import { placeImage, type UploadedImage } from "./image-placeholders";
import { imageUploads } from "./image-uploads";

interface RichTextSaveOptions {
  editor: Editor;
  value: string;
  draftKey: string;
  maxLength: number;
  latest: () => string | undefined;
  save: (markdown: string) => Promise<TextSaveResult>;
  onUploadFailedAfterClose: (fileName: string, message: string) => void;
}

/** Nội dung editor ở lần đồng bộ gần nhất: khác nó nghĩa là người dùng đã sửa. */
interface Synced {
  editor: Editor;
  doc: Node;
  text: string;
}

interface ClosedField {
  draftKey: string;
  state: EditorState;
  /** Markdown ứng với `state`. */
  text: string;
  latest: () => string | undefined;
  store: (markdown: string) => void;
}

/** Chèn hình tải xong sau khi ô đã đóng, vào bản mới nhất chứ không phải bản lúc đóng. */
function placeInClosedField({ draftKey, latest, store, ...closed }: ClosedField) {
  let { state, text } = closed;
  return (id: string, image: UploadedImage) => {
    const newest = textDrafts.get(draftKey)?.text ?? latest();
    if (newest === undefined) return;
    if (newest !== text) state = state.apply(replaceWithMarkdown(state, newest));
    state = state.apply(placeImage(state, id, image));
    text = editorMarkdown(state.doc);
    store(text);
  };
}

/** Hiện `settled` trong editor mỗi khi nó đổi, trừ lúc người dùng đang sửa dở; `recheck` xét lại sau khi hết sửa. */
function useSyncedContent(editor: Editor, settled: string) {
  const syncedRef = useRef<Synced | null>(null);
  const [rechecks, recheck] = useReducer((count: number) => count + 1, 0);

  const show = (markdown: string) => {
    showMarkdown(editor, markdown);
    syncedRef.current = { editor, doc: editor.state.doc, text: markdown };
  };

  const sync = useEffectEvent(() => {
    const last = syncedRef.current;
    if (last?.editor === editor) {
      const isEditing = !editor.state.doc.eq(last.doc);
      if (last.text === settled || isEditing) return;
    }
    show(settled);
  });
  // Trước khi vẽ, để không thấy ô trống chớp qua.
  useLayoutEffect(() => sync(), [editor, settled, rechecks]);

  return { syncedRef, show, recheck };
}

/**
 * Tự lưu của editor, cùng quy tắc với `AutoSaveText`. Chỉ gửi khi nội dung thật sự bị sửa: mở ra xem không bao giờ
 * ghi lại mô tả cũ theo cách viết Markdown của app.
 */
export function useRichTextSave({ editor, value, draftKey, maxLength, latest, save, onUploadFailedAfterClose }: RichTextSaveOptions) {
  const { settled, failed, canDiscard, send, keep, discard: discardDraft } = useDraftSave({ draftKey, value, save });
  const { syncedRef, show, recheck } = useSyncedContent(editor, settled);

  const store = (markdown: string) => {
    if (markdown.length > maxLength) keep(markdown);
    else void send(markdown);
  };

  const commit = ({ resend = false } = {}) => {
    const last = syncedRef.current;
    const { doc } = editor.state;
    if (!last) return;
    const markdown = editorMarkdown(doc);
    if (!resend && (doc.eq(last.doc) || markdown === editorMarkdown(last.doc))) {
      syncedRef.current = { ...last, doc };
      // Sửa rồi trả lại như cũ: bản mới tới trong lúc gõ dở đã bị bỏ qua, giờ mới hiện được.
      recheck();
      return;
    }
    syncedRef.current = { editor, doc, text: markdown };
    store(markdown);
  };

  const place = useEffectEvent((id: string, image: UploadedImage) => {
    editor.view.dispatch(placeImage(editor.state, id, image));
    commit();
  });

  const close = useEffectEvent(() => {
    commit();
    const text = syncedRef.current?.text ?? settled;
    imageUploads.disconnect(draftKey, {
      place: placeInClosedField({ draftKey, state: editor.state, text, latest, store }),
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
