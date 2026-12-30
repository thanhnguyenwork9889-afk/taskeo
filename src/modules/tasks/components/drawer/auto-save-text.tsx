"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type FocusEvent, type KeyboardEvent } from "react";
import type { WorkspaceActionResult } from "@/modules/workspace";
import { control, cx } from "@/shared/components/ui/styles";
import { taskTextDrafts as drafts } from "../../services/text/text-drafts";
import { isRetryableSaveFailure } from "../../services/text/text-save";

interface AutoSaveTextProps {
  /** Tên ô cho trình đọc màn hình; phần nhìn thấy do nơi dùng tự đặt. */
  label: string;
  inputClassName: string;
  /** Giá trị trong workspace; có thể là bản lạc quan của chính lần lưu đang chạy. */
  value: string;
  /** Khoá của bản nháp, riêng cho từng công việc và từng ô. */
  draftKey: string;
  maxLength: number;
  /** Bắt buộc có chữ: rời ô khi trống thì không gửi, ô về giá trị đang hiện trước đó. */
  required?: boolean;
  /** Được xuống dòng. Không bật thì chữ dài vẫn tự ngắt để thấy đủ, còn Enter là lưu. */
  multiline?: boolean;
  placeholder?: string;
  save: (value: string) => Promise<WorkspaceActionResult<unknown>>;
}

const toSingleLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, " ");

const lacksFieldSizing = () => typeof CSS !== "undefined" && !CSS.supports("field-sizing", "content");

/** Trình duyệt chưa có `field-sizing` thì tự đặt chiều cao theo nội dung. */
function fitHeight(node: HTMLTextAreaElement | null) {
  if (!node || !lacksFieldSizing()) return;
  // Ô co lại trong lúc đo làm khung cuộn bên ngoài nhảy: ghi nhớ rồi đặt lại vị trí cuộn.
  const scrolled: [Element, number][] = [];
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (parent.scrollTop > 0) scrolled.push([parent, parent.scrollTop]);
  }
  node.style.height = "auto";
  node.style.height = `${node.scrollHeight + node.offsetHeight - node.clientHeight}px`;
  for (const [parent, top] of scrolled) parent.scrollTop = top;
}

/** Bề rộng ô đổi (xoay máy, kéo cửa sổ) thì chữ ngắt dòng khác đi nên phải đo lại. */
function observeWidth(node: HTMLTextAreaElement | null) {
  if (!node || !lacksFieldSizing()) return;
  let width = node.offsetWidth;
  const observer = new ResizeObserver(() => {
    if (node.offsetWidth === width) return;
    width = node.offsetWidth;
    fitHeight(node);
  });
  observer.observe(node);
  return () => observer.disconnect();
}

/**
 * Ô chữ tự lưu khi rời ô. Sau khi gửi:
 * - Lưu được, hoặc server từ chối → bỏ bản nháp, ô theo `value` (đã tải lại từ server).
 * - Lỗi thử lại được (`isRetryableSaveFailure`) → giữ chữ, báo dưới ô kèm nút Thử lại.
 * - Người dùng gõ tiếp trong lúc chờ → chữ đang gõ được giữ, lần rời ô sau sẽ lưu nó.
 */
export function AutoSaveText({
  label, inputClassName, value, draftKey, maxLength, required = false, multiline = false, placeholder, save,
}: AutoSaveTextProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const draft = useSyncExternalStore(drafts.subscribe, () => drafts.get(draftKey), () => undefined);
  const [typed, setTyped] = useState<string | null>(null);
  const settled = draft?.text ?? value;
  const failed = draft?.status === "failed";
  const text = typed ?? settled;

  useLayoutEffect(() => fitHeight(input.current), [text]);
  useEffect(() => observeWidth(input.current), []);

  const change = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const node = event.target;
    if (!multiline && /[\r\n]/.test(node.value)) {
      // Tự ghi vào ô trước React để con trỏ ở sau chỗ vừa dán, không nhảy về cuối.
      const caret = toSingleLine(node.value.slice(0, node.selectionStart)).length;
      node.value = toSingleLine(node.value);
      node.setSelectionRange(caret, caret);
    }
    setTyped(node.value);
  };

  const send = async (text: string) => {
    const finish = drafts.begin(draftKey, text);
    let keep = true;
    try {
      const result = await save(text);
      keep = !result.ok && isRetryableSaveFailure(result);
    } finally {
      finish(keep ? "failed" : "done");
    }
  };

  const commit = ({ resend }: { resend: boolean }) => {
    const next = (typed ?? settled).trim();
    setTyped(null);
    if (required && !next) return;
    if (next !== settled.trim() || resend) void send(next);
  };

  const retry = () => {
    commit({ resend: true });
    // Nút biến mất khi đang gửi: đưa con trỏ về ô thay vì rơi về <body>.
    input.current?.focus();
  };

  const discard = () => {
    setTyped(null);
    drafts.discard(draftKey);
    input.current?.focus();
  };

  const leave = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) commit({ resend: false });
  };

  const inputProps = {
    ref: input,
    value: text,
    maxLength,
    placeholder,
    rows: multiline ? undefined : 1,
    onChange: change,
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => {
      // Enter chốt chữ của bộ gõ tiếng Việt thì không phải lệnh lưu.
      if (multiline || event.key !== "Enter" || event.nativeEvent.isComposing) return;
      event.preventDefault();
      event.currentTarget.blur();
    },
    "aria-invalid": failed || undefined,
    className: cx("block resize-none [field-sizing:content]", inputClassName),
  };

  return (
    <div onBlur={leave}>
      <label className="block">
        <span className="sr-only">{label}</span>
        <textarea {...inputProps} />
      </label>
      {failed && (
        // `preventDefault`: bấm nút không làm ô mất focus (Safari không cho nút nhận focus nên
        // `relatedTarget` rỗng).
        <div role="alert" onMouseDown={(event) => event.preventDefault()} className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-red-700">
          Chưa lưu được. Chữ bạn gõ vẫn còn trong ô.
          <button type="button" onClick={retry} className={cx(control, "px-2 font-medium underline")}>
            Thử lại
          </button>
          {draft?.text !== value && (
            <button type="button" onClick={discard} className={cx(control, "px-2 underline")}>
              Dùng bản đã lưu
            </button>
          )}
        </div>
      )}
    </div>
  );
}
