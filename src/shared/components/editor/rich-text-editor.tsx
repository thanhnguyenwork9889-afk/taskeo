"use client";

import { useId, useState, type FocusEvent } from "react";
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
import { pastedFiles } from "./image-files";
import { ImagePlaceholders } from "./image-placeholders";
import { ImageUploadList } from "./image-upload-list";
import { isSafeLinkHref } from "./links";
import { serializeDoc } from "./markdown-serializer";
import { RichTextSkeleton, type RichTextFieldProps } from "./rich-text-field";
import { useEditorProps } from "./use-editor-props";
import { useFieldImages } from "./use-field-images";
import { useRichTextSave } from "./use-rich-text-save";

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

function EditorField({ editor, ...props }: RichTextFieldProps & { editor: Editor }) {
  const { label, value, draftKey, maxLength, latest, save, images } = props;
  const { notify } = useUI();
  const lengthId = useId();
  const errorId = useId();
  const { uploads, add, dismiss, retry } = useFieldImages(editor, props);
  const saving = useRichTextSave({
    editor,
    value,
    draftKey,
    maxLength,
    latest,
    save,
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
        <EditorBody editor={editor} label={label} describedBy={`${lengthId} ${errorId}`} invalid={saving.failed} onFiles={add} />
      </div>
      <LengthCounter id={lengthId} editor={editor} maxLength={maxLength} />
      <ImageUploadList uploads={uploads} onRetry={retry} onDismiss={dismiss} />
      <div id={errorId}>
        {saving.failed && (
          <SaveFailedNotice
            message={saving.tooLong ? "Mô tả quá dài nên chưa lưu. Rút ngắn rồi rời ô để lưu." : "Chưa lưu được. Chữ bạn gõ vẫn còn trong ô."}
            onRetry={saving.tooLong ? undefined : retrySave}
            onDiscard={saving.canDiscard ? discard : undefined}
          />
        )}
      </div>
    </div>
  );
}

interface EditorBodyProps {
  editor: Editor;
  label: string;
  describedBy: string;
  invalid: boolean;
  onFiles: (files: File[], at?: number) => void;
}

function EditorBody({ editor, label, describedBy, invalid, onFiles }: EditorBodyProps) {
  useEditorProps(editor, {
    attributes: {
      role: "textbox",
      "aria-multiline": "true",
      "aria-label": label,
      "aria-describedby": describedBy,
      ...(invalid && { "aria-invalid": "true" }),
      class: "rich-text min-h-36 px-3 py-3",
    },
    handleDOMEvents: { mousedown: holdFocusForLink, click: openLink },
    handlePaste: (_view, event) => {
      const files = pastedFiles(event.clipboardData);
      if (files.length > 0) onFiles(files);
      return files.length > 0;
    },
    handleDrop: (view, event, _slice, moved) => {
      // Kéo hình có sẵn sang chỗ khác: trình duyệt vẫn kèm file, nhưng đó là di chuyển chứ không phải hình mới.
      if (moved || view.dragging) return false;
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length === 0) return false;
      event.preventDefault();
      onFiles(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);
      return true;
    },
  });
  return <EditorContent editor={editor} />;
}

function LengthCounter({ id, editor, maxLength }: { id: string; editor: Editor; maxLength: number }) {
  const length = useEditorState({ editor, selector: ({ editor: e }) => serializeDoc(e.state.doc).length });
  const isTooLong = length > maxLength;
  return (
    <div id={id}>
      {length >= maxLength * COUNTER_RATIO && (
        <p className={cx("mt-1 text-right text-xs", isTooLong ? "text-red-700" : "text-muted")}>
          {length.toLocaleString("vi-VN")}/{maxLength.toLocaleString("vi-VN")} ký tự
        </p>
      )}
      {/* Chỉ báo lúc vừa vượt: đọc số đếm sau từng phím thì quá ồn. */}
      <p role="status" className="sr-only">
        {isTooLong && "Mô tả đã vượt giới hạn ký tự."}
      </p>
    </div>
  );
}
