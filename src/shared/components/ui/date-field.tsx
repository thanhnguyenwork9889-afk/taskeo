"use client";

import { useRef, type InputHTMLAttributes } from "react";
import { CalendarDays } from "lucide-react";
import { control, cx } from "@/shared/components/ui/styles";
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
  /** Báo ô sai dù chữ chưa đủ dài (form đã từ chối nó). */
  invalid?: boolean;
  wrapperClassName?: string;
}

interface CalendarPickerProps {
  value: string;
  disabled?: boolean;
  onPick: (value: string) => void;
}

/**
 * Lịch của trình duyệt. Ô `type="date"` trong suốt nằm đè lên nút để chạm / bấm trúng chính nó (điện thoại mở
 * lịch không cần `showPicker`); bàn phím đi qua nút.
 */
function CalendarPicker({ value, disabled, onPick }: CalendarPickerProps) {
  const picker = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = () => {
    const input = picker.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      // Trình duyệt không hỗ trợ / chặn `showPicker`: thử cách cũ.
      input.focus();
      input.click();
    }
  };
  return (
    <span className="group absolute right-0 top-1/2 h-11 w-11 -translate-y-1/2 rounded-lg focus-within:ring-2 focus-within:ring-brand">
      <button
        ref={button}
        type="button"
        aria-label="Mở lịch"
        disabled={disabled}
        onClick={open}
        className={cx(control, "flex h-full w-full items-center justify-center text-muted group-hover:text-ink")}
      >
        <CalendarDays className="h-4 w-4" aria-hidden />
      </button>
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-label="Chọn ngày trên lịch"
        disabled={disabled}
        onClick={open}
        min={`${DUE_YEAR_MIN}-01-01`}
        max={`${DUE_YEAR_MAX}-12-31`}
        value={value}
        onChange={(event) => {
          onPick(event.target.value);
          button.current?.focus();
        }}
        onKeyDown={(event) => {
          // Bấm chuột để tiêu điểm ở ô trong suốt: không cho phím sửa ngày mà người dùng không thấy.
          if (event.key === "Tab") return;
          event.preventDefault();
          button.current?.focus();
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </span>
  );
}

/** Ô ngày dd/mm/yyyy kèm nút mở lịch: ô `type="date"` gốc hiện theo ngôn ngữ trình duyệt, không ép được. */
export function DateField({ value, onValueChange, onDone, invalid, className, wrapperClassName, ...rest }: DateFieldProps) {
  const isDate = isValidCalendarDate(value);
  const text = isDate ? formatFullDate(value) : value;

  const finish = () => {
    const next = parseDayMonthYear(text) ?? value;
    if (next !== value) onValueChange(next);
    onDone?.(next);
  };

  return (
    <span
      className={cx("relative block", wrapperClassName)}
      onBlur={(event) => {
        // Sang nút / ô lịch chưa phải rời: nếu không, ô đang trống sẽ ghi "xoá hạn" trước khi kịp chọn ngày.
        if (!event.currentTarget.contains(event.relatedTarget)) finish();
      }}
    >
      <input
        {...rest}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/yyyy"
        aria-invalid={!isDate && (invalid || text.length >= "dd/mm/yyyy".length)}
        value={text}
        onChange={(event) => {
          const masked = maskDayMonthYear(event.target.value, text);
          // Chỉ nhận ngay khi đủ dd/mm: "1/03/2027" có thể đang sửa dở "15/03/2027".
          const complete = masked.length === "dd/mm/yyyy".length ? parseDayMonthYear(masked) : null;
          onValueChange(complete ?? masked);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") finish();
        }}
        className={cx(className, "pr-12 aria-invalid:border-overdue")}
      />
      <CalendarPicker
        value={isDate ? value : ""}
        disabled={rest.disabled}
        onPick={(picked) => {
          onValueChange(picked);
          onDone?.(picked);
        }}
      />
    </span>
  );
}
