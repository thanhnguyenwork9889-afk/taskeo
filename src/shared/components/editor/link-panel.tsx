"use client";

import { useId, useState, type FormEvent, type KeyboardEvent } from "react";
import type { Editor } from "@tiptap/core";
import { ExternalLink } from "lucide-react";
import { control, cx, field, secondaryButton } from "@/shared/components/ui/styles";
import { hrefFromInput } from "./links";

interface LinkPanelProps {
  editor: Editor;
  /** Liên kết ở chỗ con trỏ lúc mở; rỗng = đang thêm mới. */
  initialHref: string;
  onClose: () => void;
}

function applyLink(editor: Editor, href: string) {
  const { empty } = editor.state.selection;
  const chain = editor.chain();
  if (empty && !editor.isActive("link")) {
    const text = href.replace(/^(?:mailto:|tel:)/, "");
    chain.insertContent({ type: "text", text, marks: [{ type: "link", attrs: { href } }] }).run();
    return;
  }
  chain.extendMarkRange("link").setLink({ href }).run();
}

/** Ô nhập địa chỉ cho liên kết đang chọn, kèm đường mở liên kết bằng bàn phím. */
export function LinkPanel({ editor, initialHref, onClose }: LinkPanelProps) {
  const id = useId();
  const [text, setText] = useState(initialHref);
  const [invalid, setInvalid] = useState(false);

  const close = () => {
    // Không dùng lệnh `focus` của Tiptap: nó đợi khung hình sau, khi đó ô nhập đã mất và con trỏ rơi về <body>.
    editor.view.focus();
    onClose();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const href = hrefFromInput(text);
    if (!href) {
      setInvalid(true);
      return;
    }
    applyLink(editor, href);
    close();
  };

  const remove = () => {
    editor.chain().extendMarkRange("link").unsetLink().run();
    close();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    // Chỉ đóng ô này, không đóng luôn ngăn chi tiết bên ngoài.
    event.stopPropagation();
    close();
  };

  return (
    <form onSubmit={submit} onKeyDown={onKeyDown} noValidate className="border-b border-line bg-brand-faint px-3 py-2">
      <label htmlFor={id} className="text-xs font-medium text-muted">
        Địa chỉ liên kết
      </label>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <input
          id={id}
          autoFocus
          inputMode="url"
          autoComplete="off"
          placeholder="https://"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setInvalid(false);
          }}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          className={cx(field, "flex-1 basis-52")}
        />
        <button type="submit" className={secondaryButton}>
          Gắn
        </button>
        {initialHref && (
          <>
            <button type="button" onClick={remove} className={secondaryButton}>
              Bỏ liên kết
            </button>
            <a href={initialHref} target="_blank" rel="noopener noreferrer" className={cx(control, "inline-flex items-center gap-2 px-2 text-sm font-medium text-brand-ink")}>
              <ExternalLink className="h-4 w-4" aria-hidden />
              Mở
            </a>
          </>
        )}
      </div>
      {invalid && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-red-700">
          Địa chỉ chưa đúng. Ví dụ: https://vidu.com hoặc ten@vidu.com
        </p>
      )}
    </form>
  );
}
