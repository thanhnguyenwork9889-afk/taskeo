"use client";

import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { dueDateDraftCommit } from "@/shared/utils/dates";
import type { ISODate } from "@/shared/types/types";

type NativeProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange" | "onBlur">;

interface DateDraftInputProps extends NativeProps {
  /** Giá trị đang lưu (server / store). Đổi từ ngoài (lưu xong, hoàn tác khi lỗi) thì bản nháp theo. */
  value: ISODate | null;
  /** Ghi một ngày hợp lệ hoặc `null` (xoá). Trả `false` khi ghi lỗi → bản nháp về lại `value`. */
  onCommit: (value: ISODate | null) => Promise<boolean> | void;
}

/**
 * Ô `type="date"` có bản nháp (T029 · R1). Gõ năm bằng bàn phím cho `onChange` ra 0002 / 0020 / 0202:
 * chỉ gọi `onCommit` khi bản nháp là ngày đầy đủ, hợp lệ (`dueDateDraftCommit`), khác giá trị đang
 * lưu. Rời ô mà bản nháp vẫn dở thì trả về giá trị đang lưu (kể cả khi chưa có ngày: ô trống lại).
 */
export function DateDraftInput({ value, onCommit, ...rest }: DateDraftInputProps) {
  const [draft, setDraft] = useState(value ?? "");
  const [synced, setSynced] = useState(value);
  // Giá trị đang lưu mới nhất, đọc được sau `await` (closure của lần render cũ đã cũ).
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  if (synced !== value) {
    setSynced(value);
    setDraft(value ?? "");
  }

  // Giá trị đang gửi: rời ô ngay sau `onChange` (trước khi `value` kịp đổi) không gửi lại lần nữa.
  const inFlight = useRef<ISODate | null | undefined>(undefined);

  const commit = async (next: string, incomplete = false) => {
    const change = dueDateDraftCommit(next, latest.current, { incomplete });
    if (!change || change.value === inFlight.current) return;
    inFlight.current = change.value;
    const ok = await onCommit(change.value);
    inFlight.current = undefined;
    if (ok === false) setDraft(latest.current ?? "");
  };

  return (
    <input
      {...rest}
      type="date"
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
        void commit(event.target.value, event.target.validity.badInput);
      }}
      onBlur={(event) => {
        const input = event.currentTarget;
        const { value: next, validity } = input;
        if (dueDateDraftCommit(next, latest.current, { incomplete: validity.badInput })) {
          void commit(next);
          return;
        }
        // Ngày gõ dở: `value` là "" nên khi chưa có ngày đang lưu, `draft` cũng "" và React không
        // chạm DOM — ô vẫn hiện ngày dở. Xoá phần dở trực tiếp trên DOM (R21).
        if (validity.badInput) input.value = "";
        if (next !== (latest.current ?? "")) setDraft(latest.current ?? "");
      }}
    />
  );
}
