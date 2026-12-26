"use client";

import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { dueDateDraftCommit } from "@/shared/utils/dates/dates";
import type { ISODate } from "@/shared/types";

type NativeProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange" | "onBlur">;

interface DateDraftInputProps extends NativeProps {
  /** Giá trị đang lưu (server / store). Đổi từ ngoài (lưu xong, hoàn tác khi lỗi) thì bản nháp theo. */
  value: ISODate | null;
  /** Ghi một ngày hợp lệ hoặc `null` (xoá). Trả `false` khi ghi lỗi → bản nháp về lại `value`. */
  onCommit: (value: ISODate | null) => Promise<boolean> | void;
}

/** Ô `type="date"` có bản nháp. */
export function DateDraftInput({ value, onCommit, ...rest }: DateDraftInputProps) {
  const [draft, setDraft] = useState(value ?? "");
  const [synced, setSynced] = useState(value);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  if (synced !== value) {
    setSynced(value);
    setDraft(value ?? "");
  }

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
        // Ngày gõ dở: `value` là "" nên khi chưa có ngày đang lưu, `draft` cũng "" và React không chạm DOM —
        // ô vẫn hiện ngày dở.
        if (validity.badInput) input.value = "";
        if (next !== (latest.current ?? "")) setDraft(latest.current ?? "");
      }}
    />
  );
}
