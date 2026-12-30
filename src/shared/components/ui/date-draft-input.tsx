"use client";

import { useEffect, useRef, useState } from "react";
import { DateField, type DateFieldProps } from "@/shared/components/ui/date-field";
import { dueDateDraftCommit, isValidCalendarDate } from "@/shared/utils/dates/dates";
import type { ISODate } from "@/shared/types";

export const INVALID_DUE_DATE_MESSAGE = "Ngày không hợp lệ, hạn chót giữ nguyên.";

interface DateDraftInputProps extends Omit<DateFieldProps, "value" | "onValueChange" | "onDone"> {
  /** Giá trị đang lưu (server / store). Đổi từ ngoài (lưu xong, hoàn tác khi lỗi) thì bản nháp theo. */
  value: ISODate | null;
  /** Ghi một ngày hợp lệ hoặc `null` (xoá). Trả `false` khi ghi lỗi → bản nháp về lại `value`. */
  onCommit: (value: ISODate | null) => Promise<boolean> | void;
  /** Rời ô với ngày sai / gõ dở: ô về ngày cũ, người gọi phải báo cho người dùng. */
  onReject: (message: string) => void;
}

/** `DateField` có bản nháp. */
export function DateDraftInput({ value, onCommit, onReject, ...rest }: DateDraftInputProps) {
  const [draft, setDraft] = useState<string>(value ?? "");
  const [synced, setSynced] = useState(value);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  if (synced !== value) {
    setSynced(value);
    // Đang gõ dở thì không đè (ví dụ lời ghi trước vừa lỗi và hoàn tác); rời ô sẽ về `value`.
    if (draft === "" || isValidCalendarDate(draft)) setDraft(value ?? "");
  }

  const inFlight = useRef<ISODate | null | undefined>(undefined);

  const commit = async (next: string) => {
    const change = dueDateDraftCommit(next, latest.current);
    if (!change || change.value === inFlight.current) return;
    inFlight.current = change.value;
    const ok = await onCommit(change.value);
    inFlight.current = undefined;
    if (ok === false) setDraft((current) => (current === next ? (latest.current ?? "") : current));
  };

  return (
    <DateField
      {...rest}
      value={draft}
      onValueChange={(next) => {
        setDraft(next);
        // Ô trống giữa chừng (bôi đen rồi gõ lại) chưa phải là xoá hạn: chờ `onDone`.
        if (isValidCalendarDate(next)) void commit(next);
      }}
      onDone={(next) => {
        if (next === "" || isValidCalendarDate(next)) void commit(next);
        else {
          setDraft(latest.current ?? "");
          onReject(INVALID_DUE_DATE_MESSAGE);
        }
      }}
    />
  );
}
