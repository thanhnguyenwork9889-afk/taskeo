"use client";

import { useRef, useState } from "react";
import type { WorkspaceActionResult } from "@/modules/workspace";
import { control, cx, field } from "@/shared/components/ui/styles";
import { isRetryableSaveFailure } from "../services/text-save";

/**
 * Chữ chưa lưu được, theo `draftKey`: đóng ngăn chi tiết khi đang mất mạng rồi mở lại vẫn còn (TC43).
 * Chỉ nằm trong bộ nhớ của tab; tải lại trang (gồm cả đăng xuất) là hết.
 */
const unsavedDrafts = new Map<string, string>();

interface AutoSaveTextProps {
  label: string;
  labelClassName: string;
  inputClassName: string;
  /** Giá trị đang lưu ở server. */
  value: string;
  /** Khoá của bản nháp, riêng cho từng công việc và từng ô. Nơi dùng đặt `key` cùng giá trị. */
  draftKey: string;
  maxLength: number;
  /** Bắt buộc có chữ: rời ô khi trống thì không gửi, ô về giá trị đang lưu. */
  required?: boolean;
  multiline?: boolean;
  placeholder?: string;
  save: (value: string) => Promise<WorkspaceActionResult<unknown>>;
}

/**
 * Ô chữ không kiểm soát, tự lưu khi rời ô (T029 · R2). So sánh sau khi trim nên chỉ khác khoảng trắng thì
 * không gửi. Sau khi gửi:
 * - Lưu được → ô hiện đúng chữ đã lưu.
 * - Lỗi thử lại được (`isRetryableSaveFailure`) → giữ chữ, báo ngay dưới ô kèm nút Thử lại.
 * - Server từ chối → ô về giá trị đang lưu, để màn hình khớp lại dữ liệu server.
 * - Người dùng đã gõ tiếp trong lúc chờ (R20) → không đè chữ mới, lần rời ô sau sẽ lưu nó.
 */
export function AutoSaveText({
  label, labelClassName, inputClassName, value, draftKey, maxLength, required = false, multiline = false, placeholder, save,
}: AutoSaveTextProps) {
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const sending = useRef<string | null>(null);
  const [unsaved, setUnsaved] = useState<string | null>(() => unsavedDrafts.get(draftKey) ?? null);

  const keepDraft = (draft: string | null) => {
    if (draft === null) unsavedDrafts.delete(draftKey);
    else unsavedDrafts.set(draftKey, draft);
    setUnsaved(draft);
  };

  const commit = async () => {
    const element = input.current;
    if (!element) return;
    const typed = element.value;
    const next = typed.trim();
    // Bấm Thử lại khi con trỏ còn trong ô: rời ô đã gửi đúng chữ này rồi.
    if (sending.current === next) return;
    if (next === value.trim() || (required && !next)) {
      element.value = value;
      keepDraft(null);
      return;
    }
    sending.current = next;
    const result = await save(next).finally(() => {
      if (sending.current === next) sending.current = null;
    });
    if (element.value !== typed) return;
    if (!result.ok && isRetryableSaveFailure(result)) {
      keepDraft(next);
      return;
    }
    element.value = result.ok ? next : value;
    keepDraft(null);
  };

  const showUnsaved = unsaved !== null && unsaved !== value;
  const inputProps = {
    ref: input,
    defaultValue: unsaved ?? value,
    maxLength,
    placeholder,
    onBlur: () => void commit(),
    "aria-invalid": showUnsaved || undefined,
    className: cx(field, inputClassName),
  };

  return (
    <div>
      <label className={labelClassName}>
        {label}
        {multiline ? <textarea {...inputProps} /> : <input {...inputProps} />}
      </label>
      {showUnsaved && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-red-700">
          Chưa lưu được. Chữ bạn gõ vẫn còn trong ô.
          <button type="button" onClick={() => void commit()} className={cx(control, "px-2 font-medium underline")}>
            Thử lại
          </button>
        </div>
      )}
    </div>
  );
}
