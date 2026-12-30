"use client";

import { useState, useSyncExternalStore, type FocusEvent } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import type { Editor, Extensions } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import type { EditorView } from "@tiptap/pm/view";
import { useUI } from "@/shared/components/layout/ui-context";
import { SaveFailedNotice } from "@/shared/components/ui/save-failed-notice";
import { cx } from "@/shared/components/ui/styles";
import { DescriptionImage } from "./description-image";
import { EditorToolbar } from "./editor-toolbar";
import { editorExtensions } from "./extensions";
import { isAcceptedImage, pastedFiles } from "./image-files";
import { addPlaceholder, ImagePlaceholders, removePlaceholder } from "./image-placeholders";
import { ImageUploadList } from "./image-upload-list";
import { imageUploads } from "./image-uploads";
import { isSafeLinkHref } from "./links";
import { serializeDoc } from "./markdown-serializer";
import { RichTextSkeleton, type RichTextFieldProps } from "./rich-text-field";
import { useEditorProps } from "./use-editor-props";
import { useRichTextSave } from "./use-rich-text-save";

const WRONG_TYPE_MESSAGE = "Chỉ chèn được hình PNG, JPEG, WebP hoặc GIF.";
/** Gần tới giới hạn mới hiện số đếm. */
const COUNTER_RATIO = 0.9;

function fieldExtensions(placeholder: string): Extensions {
  return [
    ...editorExtensions().filter((extension) => extension.name !== "image"),
    DescriptionImage,
    ImagePlaceholders,
    Placeholder.configure({ placeholder }),
  ];
}

/** Link dưới con trỏ chuột, nếu lần bấm này là để mở: đang đọc, hoặc giữ Ctrl / Cmd khi đang sửa. */
function linkToOpen(view: EditorView, event: MouseEvent): string | null {
  const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
  const href = anchor?.getAttribute("href");
  if (!href || !isSafeLinkHref(href) || event.button !== 0) return null;
  return !view.hasFocus() || event.ctrlKey || event.metaKey ? href : null;
}

/** Không cho lần bấm mở link đặt con trỏ vào ô. */
function holdFocusForLink(view: EditorView, event: MouseEvent): boolean {
  if (!linkToOpen(view, event)) return false;
  event.preventDefault();
  return true;
}

function openLink(view: EditorView, event: MouseEvent): boolean {
  const href = linkToOpen(view, event);
  if (!href) return false;
  event.preventDefault();
  window.open(href, "_blank", "noopener,noreferrer");
  return true;
}

/** Ô mô tả có định dạng và hình, tự lưu khi rời ô. Dùng qua `RichTextField` để chỉ tải khi cần. */
export function RichTextEditor(props: RichTextFieldProps) {
  const [extensions] = useState(() => fieldExtensions(props.placeholder ?? ""));
  // Tạo sau khi gắn vào trang: tạo lúc render thì Tiptap có thể huỷ nó trước, khi cây còn đang chờ Suspense.
  const editor = useEditor({ extensions, immediatelyRender: false });
  // `null` lúc đầu và khi trang bị `<Activity>` ẩn (editor bị huỷ rồi được tạo lại).
  return editor ? <EditorField {...props} editor={editor} /> : <RichTextSkeleton />;
}

/** Chèn, tải lại và bỏ hình của một ô. */
function useFieldImages(editor: Editor, { draftKey, images }: RichTextFieldProps) {
  const { notify } = useUI();
  const uploads = useSyncExternalStore(imageUploads.subscribe, () => imageUploads.list(draftKey), () => imageUploads.list(draftKey));

  const add = (files: File[], at?: number) => {
    if (images.unavailable) return notify(images.unavailable);
    const accepted = files.filter(isAcceptedImage);
    if (accepted.length < files.length) notify(WRONG_TYPE_MESSAGE);
    for (const file of accepted) {
      const id = imageUploads.start(draftKey, file, images.upload);
      editor.view.dispatch(addPlaceholder(editor.state, { id, name: file.name, pos: at ?? editor.state.selection.to }));
    }
  };

  const dismiss = (id: string) => {
    imageUploads.dismiss(draftKey, id);
    editor.view.dispatch(removePlaceholder(editor.state, id));
  };

  return { uploads, add, dismiss, retry: (id: string) => imageUploads.retry(draftKey, id, images.upload) };
}

function EditorField({ editor, ...props }: RichTextFieldProps & { editor: Editor }) {
  const { label, value, draftKey, maxLength, save, images } = props;
  const { notify } = useUI();
  const { uploads, add, dismiss, retry } = useFieldImages(editor, props);
  const saving = useRichTextSave({
    editor,
    value,
    draftKey,
    maxLength,
    save,
    uploadCount: uploads.filter((item) => item.status === "uploading").length,
    onUploadFailedAfterClose: (name, message) => notify(`Chưa chèn được hình ${name}. ${message} Mở lại mô tả để tải lại.`),
  });

  const leave = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) saving.commit();
  };

  const retrySave = () => {
    saving.commit({ resend: true });
    editor.commands.focus();
  };

  const discard = () => {
    saving.discard();
    editor.commands.focus();
  };

  return (
    <div onBlur={leave}>
      <div className={cx("overflow-hidden rounded-lg border bg-white focus-within:ring-2 focus-within:ring-brand", saving.failed ? "border-red-700" : "border-line-strong")}>
        <EditorToolbar editor={editor} imagesUnavailable={images.unavailable} onPickImages={add} onImagesUnavailable={() => add([])} />
        <EditorBody editor={editor} label={label} invalid={saving.failed} onFiles={add} />
      </div>
      <LengthCounter editor={editor} maxLength={maxLength} />
      <ImageUploadList uploads={uploads} onRetry={retry} onDismiss={dismiss} />
      {saving.failed && (
        <SaveFailedNotice
          message={saving.tooLong ? "Mô tả quá dài nên chưa lưu. Rút ngắn rồi rời ô để lưu." : "Chưa lưu được. Chữ bạn gõ vẫn còn trong ô."}
          onRetry={saving.tooLong ? undefined : retrySave}
          onDiscard={saving.canDiscard ? discard : undefined}
        />
      )}
    </div>
  );
}

interface EditorBodyProps {
  editor: Editor;
  label: string;
  invalid: boolean;
  onFiles: (files: File[], at?: number) => void;
}

function EditorBody({ editor, label, invalid, onFiles }: EditorBodyProps) {
  useEditorProps(editor, {
    attributes: {
      role: "textbox",
      "aria-multiline": "true",
      "aria-label": label,
      ...(invalid && { "aria-invalid": "true" }),
      class: "rich-text min-h-36 px-3 py-3",
    },
    handleDOMEvents: { mousedown: holdFocusForLink, click: openLink },
    handlePaste: (_view, event) => {
      const files = pastedFiles(event.clipboardData);
      if (files.length > 0) onFiles(files);
      return files.length > 0;
    },
    handleDrop: (view, event) => {
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length === 0) return false;
      event.preventDefault();
      onFiles(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);
      return true;
    },
  });
  return <EditorContent editor={editor} />;
}

function LengthCounter({ editor, maxLength }: { editor: Editor; maxLength: number }) {
  const length = useEditorState({ editor, selector: ({ editor: e }) => serializeDoc(e.state.doc).length });
  if (length < maxLength * COUNTER_RATIO) return null;
  return (
    <p className={cx("mt-1 text-right text-xs", length > maxLength ? "text-red-700" : "text-muted")}>
      {length.toLocaleString("vi-VN")}/{maxLength.toLocaleString("vi-VN")} ký tự
    </p>
  );
}
