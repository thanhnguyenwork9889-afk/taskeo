import type { ISODate, Task } from "@/shared/types";

const pad = (value: number) => String(value).padStart(2, "0");

/** Ngày theo giờ địa phương dạng YYYY-MM-DD. */
export function toISODate(date: Date): ISODate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(date: ISODate, days: number): ISODate {
  const [year, month, day] = date.split("-").map(Number);
  return toISODate(new Date(year, month - 1, day + days));
}

/** 0 giờ (giờ máy) của ngày YYYY-MM-DD, đổi ra mốc UTC dạng ISO 8601 (`…Z`). */
export function startOfLocalDayIso(date: ISODate): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0).toISOString();
}

/** Khoảng năm nhận cho hạn chót (Postgres không có năm 0; chặn ngày vô lý trước khi tới DB). */
export const DUE_YEAR_MIN = 1900;
export const DUE_YEAR_MAX = 2100;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * true khi `YYYY-MM-DD` là ngày có thật (chặn 2026-02-31): đổi sang Date UTC rồi đổi ngược phải ra đúng
 * chuỗi.
 */
function isRealIsoDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** true khi `value` là ngày API nhận (`YYYY-MM-DD` có thật, năm 1900–2100). */
export function isValidCalendarDate(value: string): value is ISODate {
  if (!ISO_DATE_PATTERN.test(value) || !isRealIsoDate(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= DUE_YEAR_MIN && year <= DUE_YEAR_MAX;
}

/** Giá trị cần ghi từ bản nháp của ô ngày, hoặc `null` nếu chưa ghi. */
export function dueDateDraftCommit(
  draft: string,
  current: ISODate | null,
): { value: ISODate | null } | null {
  if (draft === "") return current !== null ? { value: null } : null;
  if (draft === current || !isValidCalendarDate(draft)) return null;
  return { value: draft };
}

/** Quá hạn = có hạn chót, hạn chót trước hôm nay và chưa xong. */
export function isOverdue(task: Pick<Task, "status" | "dueDate">, today: ISODate): boolean {
  return task.status !== "DONE" && task.dueDate !== null && task.dueDate < today;
}

/** dd/mm/yyyy — định dạng duy nhất cho hạn chót, không phụ thuộc ngôn ngữ trình duyệt. */
export function formatFullDate(date: ISODate): string {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

const DAY_MONTH_YEAR_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/** `d/m/yyyy` → `YYYY-MM-DD`; `null` khi chưa đủ hoặc không phải ngày nhận được. */
export function parseDayMonthYear(text: string): ISODate | null {
  const parts = DAY_MONTH_YEAR_PATTERN.exec(text);
  if (!parts) return null;
  const [, day, month, year] = parts;
  const date = `${year}-${pad(Number(month))}-${pad(Number(day))}`;
  return isValidCalendarDate(date) ? date : null;
}

/** Đã gõ xong đoạn ngày hoặc tháng, chờ dấu "/". */
const SEGMENT_DONE_PATTERN = /^(\d{2}|\d{1,2}\/\d{2})$/;

/** Ngày đầy đủ nằm lẫn trong chữ dán vào ("Hạn: 5/4/2027."); không dính chữ số ở hai đầu. */
const EMBEDDED_DATE_PATTERN = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/;

/** Chuẩn hoá chữ vừa gõ / dán vào ô ngày; chỉ tự chèn "/" khi đang gõ tiếp ở cuối. */
export function maskDayMonthYear(next: string, previous: string): string {
  const found = EMBEDDED_DATE_PATTERN.exec(next);
  if (found) return `${found[1]}/${found[2]}/${found[3]}`;
  const text = next.replace(/[-.]/g, "/").replace(/[^\d/]/g, "").replace(/\/{2,}$/, "/");
  const iso = /^\D*(\d{4}-\d{2}-\d{2})(?!\d)/.exec(next)?.[1];
  if (iso && isValidCalendarDate(iso)) return formatFullDate(iso);
  if (/^\d{8}$/.test(text)) return `${text.slice(0, 2)}/${text.slice(2, 4)}/${text.slice(4)}`;
  const appending = text.length > previous.length && text.startsWith(previous);
  if (appending && SEGMENT_DONE_PATTERN.test(text)) return `${text}/`;
  // Dấu "/" tự chèn đã bị xoá rồi gõ tiếp: chèn lại, nếu không chuỗi không bao giờ thành ngày.
  const slashLost = appending && SEGMENT_DONE_PATTERN.test(previous) && text[previous.length] !== "/";
  const fixed = slashLost ? `${previous}/${text.slice(previous.length)}` : text;
  if (fixed.length <= "dd/mm/yyyy".length) return fixed;
  // Gõ / dán chèn vào chuỗi đã đủ: bỏ phần vừa thêm thay vì cắt mất năm.
  return previous.length === "dd/mm/yyyy".length ? previous : fixed.slice(0, "dd/mm/yyyy".length);
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("vi-VN");
}

/** "Hôm nay", "Ngày mai", "Hôm qua" hoặc dd/mm/yyyy. */
export function relativeDayLabel(date: ISODate, today: ISODate): string {
  if (date === today) return "Hôm nay";
  if (date === addDays(today, 1)) return "Ngày mai";
  if (date === addDays(today, -1)) return "Hôm qua";
  return formatFullDate(date);
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function timeAgo(iso: string, now: Date): string {
  const diff = Math.max(0, now.getTime() - new Date(iso).getTime());
  if (diff < HOUR) return `${Math.max(1, Math.round(diff / MINUTE))} phút trước`;
  if (diff < DAY) return `${Math.round(diff / HOUR)} giờ trước`;
  return `${Math.round(diff / DAY)} ngày trước`;
}
