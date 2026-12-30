"use client";

import { useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { useEditorState } from "@tiptap/react";
import type { ChainedCommands, Editor } from "@tiptap/core";
import { Bold, Code, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListChecks, ListOrdered, SquareCode, Strikethrough, TextQuote, type LucideIcon } from "lucide-react";
import { DESCRIPTION_IMAGE_TYPES } from "@/shared/utils/google/description-images";
import { cx } from "@/shared/components/ui/styles";
import { LinkPanel } from "./link-panel";

interface FormatAction {
  label: string;
  icon: LucideIcon;
  isActive: (editor: Editor) => boolean;
  run: (chain: ChainedCommands) => ChainedCommands;
}

const FORMATS: readonly FormatAction[] = [
  { label: "Đậm", icon: Bold, isActive: (e) => e.isActive("bold"), run: (c) => c.toggleBold() },
  { label: "Nghiêng", icon: Italic, isActive: (e) => e.isActive("italic"), run: (c) => c.toggleItalic() },
  { label: "Gạch ngang chữ", icon: Strikethrough, isActive: (e) => e.isActive("strike"), run: (c) => c.toggleStrike() },
  { label: "Tiêu đề lớn", icon: Heading2, isActive: (e) => e.isActive("heading", { level: 2 }), run: (c) => c.toggleHeading({ level: 2 }) },
  { label: "Tiêu đề nhỏ", icon: Heading3, isActive: (e) => e.isActive("heading", { level: 3 }), run: (c) => c.toggleHeading({ level: 3 }) },
  { label: "Danh sách dấu chấm", icon: List, isActive: (e) => e.isActive("bulletList"), run: (c) => c.toggleBulletList() },
  { label: "Danh sách số", icon: ListOrdered, isActive: (e) => e.isActive("orderedList"), run: (c) => c.toggleOrderedList() },
  { label: "Danh sách việc", icon: ListChecks, isActive: (e) => e.isActive("taskList"), run: (c) => c.toggleTaskList() },
  { label: "Trích dẫn", icon: TextQuote, isActive: (e) => e.isActive("blockquote"), run: (c) => c.toggleBlockquote() },
  { label: "Mã trong dòng", icon: Code, isActive: (e) => e.isActive("code"), run: (c) => c.toggleCode() },
  { label: "Khối mã", icon: SquareCode, isActive: (e) => e.isActive("codeBlock"), run: (c) => c.toggleCodeBlock() },
];

const LINK_INDEX = FORMATS.length;
const IMAGE_INDEX = FORMATS.length + 1;
const BUTTON_COUNT = FORMATS.length + 2;

function nextIndex(key: string, index: number): number | null {
  if (key === "ArrowRight") return (index + 1) % BUTTON_COUNT;
  if (key === "ArrowLeft") return (index - 1 + BUTTON_COUNT) % BUTTON_COUNT;
  if (key === "Home") return 0;
  if (key === "End") return BUTTON_COUNT - 1;
  return null;
}

interface EditorToolbarProps {
  editor: Editor;
  /** Có giá trị = chưa gắn hình được, và đây là lý do. */
  imagesUnavailable?: string;
  onPickImages: (files: File[]) => void;
  onImagesUnavailable: () => void;
}

/** Cả thanh là một điểm dừng Tab, đi giữa các nút bằng phím mũi tên. */
function useRovingFocus() {
  const [current, setCurrent] = useState(0);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const next = nextIndex(event.key, current);
    if (next === null) return;
    event.preventDefault();
    setCurrent(next);
    event.currentTarget.querySelectorAll("button")[next]?.focus();
  };
  return { onKeyDown, buttonProps: (index: number): RovingProps => ({ tabIndex: index === current ? 0 : -1, onFocus: () => setCurrent(index) }) };
}

/** Thanh định dạng của ô mô tả. */
export function EditorToolbar({ editor, imagesUnavailable, onPickImages, onImagesUnavailable }: EditorToolbarProps) {
  const { onKeyDown, buttonProps } = useRovingFocus();
  const [link, setLink] = useState<string | null>(null);
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ formats: FORMATS.map((format) => format.isActive(e)), link: e.isActive("link") }),
  });

  return (
    <>
      <div role="toolbar" aria-label="Định dạng mô tả" onKeyDown={onKeyDown} className="flex flex-wrap gap-0.5 border-b border-line p-1">
        {FORMATS.map((format, index) => (
          <ToolButton
            key={format.label}
            label={format.label}
            icon={format.icon}
            pressed={active.formats[index]}
            onPress={() => format.run(editor.chain().focus()).run()}
            {...buttonProps(index)}
          />
        ))}
        <ToolButton
          label="Liên kết"
          icon={Link2}
          pressed={active.link}
          expanded={link !== null}
          onPress={() => setLink(link === null ? String(editor.getAttributes("link").href ?? "") : null)}
          {...buttonProps(LINK_INDEX)}
        />
        <ImageButton unavailable={imagesUnavailable} onPick={onPickImages} onUnavailable={onImagesUnavailable} {...buttonProps(IMAGE_INDEX)} />
      </div>
      {link !== null && <LinkPanel editor={editor} initialHref={link} onClose={() => setLink(null)} />}
    </>
  );
}

interface RovingProps {
  tabIndex: number;
  onFocus: () => void;
}

interface ImageButtonProps extends RovingProps {
  unavailable?: string;
  onPick: (files: File[]) => void;
  onUnavailable: () => void;
}

function ImageButton({ unavailable, onPick, onUnavailable, ...roving }: ImageButtonProps) {
  const picker = useRef<HTMLInputElement>(null);

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    // Xoá lựa chọn để chọn lại đúng file đó vẫn có sự kiện.
    event.target.value = "";
    if (files.length > 0) onPick(files);
  };

  return (
    <>
      <ToolButton
        label="Chèn hình"
        icon={ImagePlus}
        unavailable={unavailable}
        onPress={() => (unavailable ? onUnavailable() : picker.current?.click())}
        {...roving}
      />
      <input ref={picker} type="file" hidden multiple accept={DESCRIPTION_IMAGE_TYPES.join(",")} onChange={pick} aria-label="Chọn hình" />
    </>
  );
}

interface ToolButtonProps extends RovingProps {
  label: string;
  icon: LucideIcon;
  pressed?: boolean;
  expanded?: boolean;
  unavailable?: string;
  onPress: () => void;
}

function ToolButton({ label, icon: Icon, pressed, expanded, unavailable, onPress, tabIndex, onFocus }: ToolButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={unavailable ?? label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-disabled={unavailable ? true : undefined}
      tabIndex={tabIndex}
      onFocus={onFocus}
      // Giữ con trỏ và vùng chọn trong ô khi bấm chuột.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
      className={cx(
        "flex h-11 w-11 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:h-9 md:w-8",
        pressed ? "bg-brand-soft text-brand" : "hover:bg-brand-faint",
        unavailable && "opacity-50",
      )}
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
}
