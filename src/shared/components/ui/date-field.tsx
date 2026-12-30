"use client";

import { useRef, type InputHTMLAttributes } from "react";
import { CalendarDays } from "lucide-react";
import { cx } from "@/shared/components/ui/styles";
import {
  DUE_YEAR_MAX,
  DUE_YEAR_MIN,
  formatFullDate,
  isValidCalendarDate,
  maskDayMonthYear,
  parseDayMonthYear,
} from "@/shared/utils/dates/dates";

type NativeProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange" | "onBlur" | "onKeyDown">;

export interface DateFieldProps extends NativeProps {
  /** `YYYY-MM-DD`, rỗng, hoặc nguyên chữ đang gõ dở (chưa thành ngày). */
  value: string;
  onValueChange: (value: string) => void;
  /** Người dùng gõ xong: rời ô hoặc nhấn Enter. */
  onDone?: (value: string) => void;
  wrapperClassName?: string;
}

/** Ô ngày dd/mm/yyyy kèm nút mở lịch: ô `type="date"` gốc hiện theo ngôn ngữ trình duyệt, không ép được. */
export function DateField({ value, onValueChange, onDone, className, wrapperClassName, ...rest }: DateFieldProps) {
  const picker = useRef<HTMLInputElement>(null);
  const isDate = isValidCalendarDate(value);
  const text = isDate ? formatFullDate(value) : value;

  const finish = () => {
    const next = parseDayMonthYear(text) ?? value;
    if (next !== value) onValueChange(next);
    onDone?.(next);
  };

  return (
    <span className={cx("relative block", wrapperClassName)}>
      <input
        {...rest}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/yyyy"
        aria-invalid={!isDate && text.length >= "dd/mm/yyyy".length}
        value={text}
        onChange={(event) => {
          const masked = maskDayMonthYear(event.target.value, text);
          // Chỉ nhận ngay khi đủ dd/mm: "1/03/2027" có thể đang sửa dở "15/03/2027".
          const complete = masked.length === "dd/mm/yyyy".length ? parseDayMonthYear(masked) : null;
          onValueChange(complete ?? masked);
        }}
        onBlur={finish}
        onKeyDown={(event) => {
          if (event.key === "Enter") finish();
        }}
        className={cx(className, "pr-10 aria-invalid:border-overdue")}
      />
      <button
        type="button"
        aria-label="Mở lịch"
        disabled={rest.disabled}
        onClick={() => picker.current?.showPicker?.()}
        className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted hover:text-ink"
      >
        <CalendarDays className="h-4 w-4" aria-hidden />
      </button>
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden
        min={`${DUE_YEAR_MIN}-01-01`}
        max={`${DUE_YEAR_MAX}-12-31`}
        value={isDate ? value : ""}
        onChange={(event) => {
          onValueChange(event.target.value);
          onDone?.(event.target.value);
        }}
        className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0"
      />
    </span>
  );
}
