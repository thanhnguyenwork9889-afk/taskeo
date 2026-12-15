import type { ISODate, Task } from "@/shared/types/types";

const pad = (value: number) => String(value).padStart(2, "0");

/** Ngày theo giờ địa phương dạng YYYY-MM-DD. */
export function toISODate(date: Date): ISODate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(date: ISODate, days: number): ISODate {
  const [year, month, day] = date.split("-").map(Number);
  return toISODate(new Date(year, month - 1, day + days));
}

/** Đổi YYYY-MM-DD thành Date lúc 12:00 để tránh lệch ngày do múi giờ. */
export function parseISODate(date: ISODate): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

/**
 * 0 giờ (giờ máy) của ngày YYYY-MM-DD, đổi ra mốc UTC dạng ISO 8601 (`…Z`).
 * Dùng làm `?from=` để server lọc đúng ngày theo lịch của người dùng (T039).
 */
export function startOfLocalDayIso(date: ISODate): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0).toISOString();
}

/** Khoảng năm nhận cho hạn chót (Postgres không có năm 0; chặn ngày vô lý trước khi tới DB). */
export const DUE_YEAR_MIN = 1900;
export const DUE_YEAR_MAX = 2100;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** true khi `YYYY-MM-DD` là ngày có thật (chặn 2026-02-31): đổi sang Date UTC rồi đổi ngược phải ra đúng chuỗi. */
function isRealIsoDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * true khi `value` là ngày API nhận (`YYYY-MM-DD` có thật, năm 1900–2100). Không dùng zod (R24) để
 * mọi nơi dùng `dates` (cả ô ngày ở client) không kéo zod theo; `validation.ts` dựng schema từ hàm này.
 */
export function isValidCalendarDate(value: string): value is ISODate {
  if (!ISO_DATE_PATTERN.test(value) || !isRealIsoDate(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= DUE_YEAR_MIN && year <= DUE_YEAR_MAX;
}

/**
 * Giá trị cần ghi từ bản nháp của ô ngày, hoặc `null` nếu chưa ghi (T029 · R1). Gõ năm bằng bàn phím
 * sinh `0002-…`, `0020-…`: chỉ ghi khi bản nháp là ngày API nhận (`isValidCalendarDate`) và khác
 * `current`. Ô rỗng ghi `{ value: null }` (xoá hạn) — trừ khi trình duyệt báo ngày đang gõ dở
 * (`incomplete`, tức `validity.badInput`: ô date trả `""` cả khi mới điền một phần).
 */
export function dueDateDraftCommit(
  draft: string,
  current: ISODate | null,
  options: { incomplete?: boolean } = {},
): { value: ISODate | null } | null {
  if (draft === "") return current !== null && !options.incomplete ? { value: null } : null;
  if (draft === current || !isValidCalendarDate(draft)) return null;
  return { value: draft };
}

/** Quá hạn = có hạn chót, hạn chót trước hôm nay và chưa xong. */
export function isOverdue(task: Pick<Task, "status" | "dueDate">, today: ISODate): boolean {
  return task.status !== "DONE" && task.dueDate !== null && task.dueDate < today;
}

export function formatDayMonth(date: ISODate): string {
  return parseISODate(date).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

export function formatFullDate(date: ISODate): string {
  return parseISODate(date).toLocaleDateString("vi-VN");
}

export function formatLongToday(now: Date): string {
  return now.toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("vi-VN");
}

/** "Hôm nay", "Ngày mai", "Hôm qua" hoặc dd/mm. */
export function relativeDayLabel(date: ISODate, today: ISODate): string {
  if (date === today) return "Hôm nay";
  if (date === addDays(today, 1)) return "Ngày mai";
  if (date === addDays(today, -1)) return "Hôm qua";
  return formatDayMonth(date);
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

export function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 11) return "Chào buổi sáng";
  if (hour < 14) return "Chào buổi trưa";
  if (hour < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}
