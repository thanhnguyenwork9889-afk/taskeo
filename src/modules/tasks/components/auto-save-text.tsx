"use client";

import { useRef, useState, useSyncExternalStore, type ChangeEvent, type FocusEvent } from "react";
import type { WorkspaceActionResult } from "@/modules/workspace";
import { control, cx, field } from "@/shared/components/ui/styles";
import { taskTextDrafts as drafts } from "../services/text-drafts";
import { isRetryableSaveFailure } from "../services/text-save";

interface AutoSaveTextProps {
  label: string;
  labelClassName: string;
  inputClassName: string;
  /** Giá trị trong workspace; có thể là bản lạc quan của chính lần lưu đang chạy. */
  value: string;
  /** Khoá của bản nháp, riêng cho từng công việc và từng ô. Nơi dùng đặt `key` cùng giá trị. */
  draftKey: string;
  maxLength: number;
  /** Bắt buộc có chữ: rời ô khi trống thì không gửi, ô về giá trị đang hiện trước đó. */
  required?: boolean;
  multiline?: boolean;
  placeholder?: string;
  save: (value: string) => Promise<WorkspaceActionResult<unknown>>;
}

/**
 * Ô chữ tự lưu khi rời ô (T029 · R2). Ô hiện: chữ đang gõ → bản nháp chưa lưu xong → `value`. So sánh sau khi
 * trim nên chỉ khác khoảng trắng thì không gửi. Sau khi gửi:
 * - Lưu được, hoặc server từ chối → bỏ bản nháp, ô theo `value` (đã tải lại từ server).
 * - Lỗi thử lại được (`isRetryableSaveFailure`) → giữ chữ, báo dưới ô kèm nút Thử lại. Chỉ gửi lại khi bấm nút hoặc
 *   sửa tiếp; chỉ bấm vào rồi rời ô thì không, để không đè giá trị mới hơn từ thiết bị khác. `value` khác bản nháp
 *   (đã tải lại được từ server) thì có thêm nút bỏ bản nháp để xem và dùng bản đã lưu. `value` trùng bản nháp thì
 *   không phân biệt được cache lạc quan với server đã lưu mà trả lời muộn: vẫn báo, gửi lại chữ y hệt là vô hại.
 * - Người dùng gõ tiếp trong lúc chờ (R20) → chữ đang gõ được giữ, lần rời ô sau sẽ lưu nó.
 */
export function AutoSaveText({
  label, labelClassName, inputClassName, value, draftKey, maxLength, required = false, multiline = false, placeholder, save,
}: AutoSaveTextProps) {
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const draft = useSyncExternalStore(drafts.subscribe, () => drafts.get(draftKey), () => undefined);
  const [typed, setTyped] = useState<string | null>(null);
  const settled = draft?.text ?? value;
  const failed = draft?.status === "failed";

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

  // Sang hai nút bên dưới thì chưa lưu: người dùng sắp chọn gửi hay bỏ chữ đang gõ.
  const leave = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) commit({ resend: false });
  };

  const inputProps = {
    ref: input,
    value: typed ?? settled,
    maxLength,
    placeholder,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setTyped(event.target.value),
    "aria-invalid": failed || undefined,
    className: cx(field, inputClassName),
  };

  return (
    <div onBlur={leave}>
      <label className={labelClassName}>
        {label}
        {multiline ? <textarea {...inputProps} /> : <input {...inputProps} />}
      </label>
      {failed && (
        // `preventDefault`: bấm nút không làm ô mất focus (Safari không cho nút nhận focus nên `relatedTarget` rỗng).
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
