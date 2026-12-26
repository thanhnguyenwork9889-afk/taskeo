// Hàm thuần cho múi giờ thiết bị: client gửi tên IANA qua `?tz=`, server cần cửa sổ "00:00 hôm nay → 00:00
// hôm sau" theo múi giờ đó để gọi Calendar `events.list`, rồi hiển thị giờ sự kiện dạng HH:mm trong cùng múi
// giờ.

import type { ISODate } from "@/shared/types";

/** Múi giờ mặc định khi client không gửi hoặc gửi tên không dùng được. */
export const DEFAULT_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Lệ tên IANA: chữ, số và `/ _ + -` (vd "Asia/Ho_Chi_Minh", "Etc/GMT+7"). */
const TIME_ZONE_NAME = /^[A-Za-z0-9/_+-]+$/;

/** Tên múi giờ dài nhất trong dữ liệu IANA chỉ ~33 ký tự; dài hơn 64 là rác. */
export const MAX_TIME_ZONE_LENGTH = 64;

/** Giờ (ms) để đổi offset ra số nguyên. */
const SECOND = 1000;

/** Một ngày (ms). */
const DAY = 86_400_000;

/** Giờ treo tường 00:00 ngày 1970-01-01: mốc dự phòng khi không đọc được ngày nào. */
const EPOCH_DAY_WALL = 0;

/**
 * Trần số entry cho hai cache dưới. Một server thật chỉ gặp vài chục múi giờ, nhưng khoá cache là chuỗi
 * client gửi qua `?tz=`: ICU không phân biệt hoa thường nên một múi giờ có 2^n biến thể tên.
 */
const MAX_CACHED_ZONES = 64;

const canonicalNames = new Map<string, string>();
const partFormatters = new Map<string, Intl.DateTimeFormat>();

/** Thêm vào cache, giữ đúng trần (Map lặp theo thứ tự chèn nên entry đầu là entry cũ nhất). */
function remember<T>(cache: Map<string, T>, key: string, value: T): T {
  if (cache.size >= MAX_CACHED_ZONES) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(key, value);
  return value;
}

/** Formatter đủ phần để suy ra giờ treo tường của một múi giờ; nhớ lại theo tên canonical. */
function partFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = partFormatters.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return remember(partFormatters, timeZone, formatter);
}

/**
 * Tên canonical của một múi giờ runtime hiểu được, hoặc `null`. Chỉ dùng trong nội bộ module này (khoá
 * cache), đừng gửi kết quả ra ngoài.
 */
export function normalizeTimeZone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value.length === 0 || value.length > MAX_TIME_ZONE_LENGTH) return null;
  if (!TIME_ZONE_NAME.test(value)) return null;
  const cached = canonicalNames.get(value);
  if (cached !== undefined) return cached;
  try {
    const formatter = new Intl.DateTimeFormat(undefined, { timeZone: value });
    return remember(canonicalNames, value, formatter.resolvedOptions().timeZone);
  } catch {
    return null;
  }
}

/** Tên múi giờ IANA mà runtime này hiểu được. */
export function isSupportedTimeZone(value: unknown): value is string {
  return normalizeTimeZone(value) !== null;
}

/** Dùng được thì lấy tên canonical, không thì về mặc định — để các hàm dưới không bao giờ ném. */
function safeTimeZone(timeZone: string): string {
  return normalizeTimeZone(timeZone) ?? DEFAULT_TIME_ZONE;
}

/**
 * Giờ treo tường của `time` ở `timeZone`, đóng gói lại thành mốc UTC cùng các con số (vd 00:30 ở Việt Nam →
 * `Date.UTC(..., 0, 30)`). Không phải mốc thật, chỉ để trừ ra offset.
 */
function wallClockAt(time: number, timeZone: string): number {
  const parts = partFormatter(timeZone).formatToParts(new Date(time));
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return Date.UTC(
    value("year"),
    value("month") - 1,
    value("day"),
    value("hour"),
    value("minute"),
    value("second"),
  );
}

/** Offset (ms) của `timeZone` tại mốc `time`: dương ở phía đông (UTC+7 → +7 h). */
function offsetAt(time: number, timeZone: string): number {
  return wallClockAt(time, timeZone) - Math.floor(time / SECOND) * SECOND;
}

/**
 * Giờ treo tường (dạng `wallClockAt`) → mốc thật. Không giả định ngày dài 24 h: quanh mốc chuyển DST offset
 * lúc nửa đêm khác offset lúc `now`, nên thử đúng hai ứng viên — offset một ngày trước và một ngày sau — rồi
 * kiểm lại từng cái bằng `wallClockAt`:
 * - hai ứng viên hợp lệ (giờ treo tường lặp hai lần, vd 00:00 ở America/Havana 01/11): lấy mốc sớm nhất, tức
 *   lần xảy ra đầu tiên;
 * - không ứng viên nào hợp lệ (giờ treo tường không tồn tại vì nhảy giờ đúng lúc đó, vd 00:00 ở Asia/Beirut
 *   29/03): lấy mốc muộn hơn, đó chính là mốc nhảy giờ — đầu ngày thật (01:00).
 */
function instantForWallClock(wall: number, timeZone: string): number {
  const before = wall - offsetAt(wall - DAY, timeZone);
  const after = wall - offsetAt(wall + DAY, timeZone);
  const earlier = Math.min(before, after);
  const later = Math.max(before, after);
  if (wallClockAt(earlier, timeZone) === wall) return earlier;
  if (wallClockAt(later, timeZone) === wall) return later;
  return later;
}

/** Mốc UTC → RFC3339 có `Z`, bỏ millisecond luôn bằng 0 (Google Calendar nhận dạng này). */
function toRfc3339(time: number): string {
  return `${new Date(time).toISOString().slice(0, 19)}Z`;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** Ngày lịch `YYYY-MM-DD` của một giờ treo tường (dạng `wallClockAt`). */
function isoDayFromWall(wall: number): ISODate {
  const day = new Date(wall);
  return `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`;
}

/** Dạng ngày lịch duy nhất hàm dưới nhận. */
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` → giờ treo tường lúc 00:00 ngày đó, `null` nếu chuỗi không đúng dạng. */
function wallMidnight(date: string): number | null {
  const parts = ISO_DAY.exec(date);
  if (parts === null) return null;
  return Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
}

/** Mốc thật (ms) lúc ngày có nửa đêm treo tường `wall` bắt đầu ở `zone` (tên đã canonical). */
function startOfDayInstant(wall: number, zone: string): number {
  return instantForWallClock(wall, zone);
}

/**
 * RFC3339 UTC của mốc bắt đầu ngày `date` ở `timeZone` — cùng mốc mà `rangeInTimeZone` dùng làm `timeMin`.
 * Không bao giờ ném.
 */
export function startOfDayInTimeZone(date: ISODate, timeZone: string): string | null {
  const wall = wallMidnight(date);
  const zone = normalizeTimeZone(timeZone);
  if (wall === null || zone === null) return null;
  return toRfc3339(startOfDayInstant(wall, zone));
}

/**
 * Cửa sổ RFC3339 UTC phủ trọn khoảng ngày `[from, to]` (inclusive hai đầu) theo múi giờ `timeZone`: 00:00
 * ngày `from` → 00:00 của ngày sau `to`. Hợp đồng ở các đầu vào lệch:
 * - `to` trước `from` → coi như `to = from`, tức cửa sổ một ngày; không ném, không trả cửa sổ âm (route kiểm
 *   `to >= from` và trả 400 trước khi tới đây, nên đây chỉ là lưới an toàn);
 * - một đầu không đúng dạng `YYYY-MM-DD` → lấy ngày của đầu còn lại; cả hai đầu sai → cửa sổ một ngày của
 *   `1970-01-01`;
 * - `timeZone` không dùng được → tính theo `DEFAULT_TIME_ZONE`.
 */
export function rangeInTimeZone(
  from: ISODate,
  to: ISODate,
  timeZone: string,
): { timeMin: string; timeMax: string } {
  const zone = safeTimeZone(timeZone);
  const start = wallMidnight(from) ?? wallMidnight(to) ?? EPOCH_DAY_WALL;
  const end = Math.max(wallMidnight(to) ?? start, start);
  return {
    timeMin: toRfc3339(startOfDayInstant(start, zone)),
    timeMax: toRfc3339(startOfDayInstant(end + DAY, zone)),
  };
}

/** Cửa sổ một ngày theo múi giờ `timeZone`: RFC3339 UTC của 00:00 hôm nay → 00:00 hôm sau. */
export function dayRangeInTimeZone(now: Date, timeZone: string): { timeMin: string; timeMax: string } {
  const zone = safeTimeZone(timeZone);
  const today = isoDayFromWall(wallClockAt(now.getTime(), zone));
  return rangeInTimeZone(today, today, timeZone);
}

/**
 * Ngày lịch (`YYYY-MM-DD`) của một mốc ISO theo múi giờ `timeZone` — 2025-05-07T17:30Z đã là ngày 08/05 ở
 * Việt Nam.
 */
export function dayInTimeZone(iso: string, timeZone: string): ISODate | null {
  const time = Date.parse(iso);
  const zone = normalizeTimeZone(timeZone);
  if (Number.isNaN(time) || zone === null) return null;
  return isoDayFromWall(wallClockAt(time, zone));
}

/** Giờ của một mốc ISO theo múi giờ `timeZone`, dạng 24 h "HH:mm" (vd "09:05", "13:00"). */
export function formatTimeInZone(iso: string, timeZone: string): string {
  const time = Date.parse(iso);
  const zone = normalizeTimeZone(timeZone);
  if (Number.isNaN(time) || zone === null) return "";
  const wall = new Date(wallClockAt(time, zone));
  return `${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`;
}

/**
 * Múi giờ IANA của thiết bị, gửi lên server qua `?tz=` để biên "hôm nay" / cửa sổ tuần, tháng trùng đồng hồ
 * trình duyệt.
 */
export function deviceTimeZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && zone.trim() ? zone.trim() : DEFAULT_TIME_ZONE;
}
