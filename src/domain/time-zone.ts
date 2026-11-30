// Hàm thuần cho múi giờ thiết bị (T020): client gửi tên IANA qua `?tz=`, server cần
// cửa sổ "00:00 hôm nay → 00:00 hôm sau" theo múi giờ đó để gọi Calendar `events.list`,
// rồi hiển thị giờ sự kiện dạng HH:mm trong cùng múi giờ. Chỉ dùng `Intl`, không I/O.

/** Múi giờ mặc định khi client không gửi hoặc gửi tên không dùng được. */
export const DEFAULT_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Lệ tên IANA: chữ, số và `/ _ + -` (vd "Asia/Ho_Chi_Minh", "Etc/GMT+7"). */
const TIME_ZONE_NAME = /^[A-Za-z0-9/_+-]+$/;

/** Tên múi giờ dài nhất trong dữ liệu IANA chỉ ~33 ký tự; dài hơn 64 là rác. */
const MAX_TIME_ZONE_LENGTH = 64;

/** Giờ (ms) để đổi offset ra số nguyên. */
const SECOND = 1000;

const partFormatters = new Map<string, Intl.DateTimeFormat>();

/** Formatter đủ phần để suy ra giờ treo tường của một múi giờ; nhớ lại theo tên. */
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
  partFormatters.set(timeZone, formatter);
  return formatter;
}

/** Tên múi giờ IANA mà runtime này hiểu được. */
export function isSupportedTimeZone(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value.length > MAX_TIME_ZONE_LENGTH) return false;
  if (!TIME_ZONE_NAME.test(value)) return false;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Dùng được thì giữ, không thì về mặc định — để các hàm dưới không bao giờ ném. */
function safeTimeZone(timeZone: string): string {
  return isSupportedTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
}

/**
 * Giờ treo tường của `time` ở `timeZone`, đóng gói lại thành mốc UTC cùng các con số
 * (vd 00:30 ở Việt Nam → `Date.UTC(..., 0, 30)`). Không phải mốc thật, chỉ để trừ ra offset.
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
 * Giờ treo tường (dạng `wallClockAt`) → mốc thật. Đoán bằng offset tại chính con số đó
 * rồi chỉnh lại một lần, nên không giả định ngày dài 24 h: quanh mốc chuyển DST
 * offset lúc nửa đêm khác offset lúc `now`.
 */
function instantForWallClock(wall: number, timeZone: string): number {
  let instant = wall - offsetAt(wall, timeZone);
  for (let pass = 0; pass < 2; pass += 1) {
    const next = wall - offsetAt(instant, timeZone);
    if (next === instant) break;
    instant = next;
  }
  return instant;
}

/** Mốc UTC → RFC3339 có `Z`, bỏ millisecond luôn bằng 0 (Google Calendar nhận dạng này). */
function toRfc3339(time: number): string {
  return `${new Date(time).toISOString().slice(0, 19)}Z`;
}

/**
 * Cửa sổ một ngày theo múi giờ `timeZone`: RFC3339 UTC của 00:00 hôm nay → 00:00 hôm sau.
 * Ngày chuyển giờ mùa hè chỉ dài 23 h, ngày quay lại giờ mùa đông dài 25 h.
 * `timeZone` không dùng được → tính theo `DEFAULT_TIME_ZONE`.
 */
export function dayRangeInTimeZone(now: Date, timeZone: string): { timeMin: string; timeMax: string } {
  const zone = safeTimeZone(timeZone);
  const wallNow = wallClockAt(now.getTime(), zone);
  const start = new Date(wallNow);
  const midnight = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const nextMidnight = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 1);
  return {
    timeMin: toRfc3339(instantForWallClock(midnight, zone)),
    timeMax: toRfc3339(instantForWallClock(nextMidnight, zone)),
  };
}

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * Giờ của một mốc ISO theo múi giờ `timeZone`, dạng 24 h "HH:mm" (vd "09:05", "13:00").
 * ISO không đọc được hoặc múi giờ không dùng được → "".
 */
export function formatTimeInZone(iso: string, timeZone: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time) || !isSupportedTimeZone(timeZone)) return "";
  const wall = new Date(wallClockAt(time, timeZone));
  return `${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`;
}
