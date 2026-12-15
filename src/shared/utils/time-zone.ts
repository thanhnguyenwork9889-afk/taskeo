// Hàm thuần cho múi giờ thiết bị (T020): client gửi tên IANA qua `?tz=`, server cần
// cửa sổ "00:00 hôm nay → 00:00 hôm sau" theo múi giờ đó để gọi Calendar `events.list`,
// rồi hiển thị giờ sự kiện dạng HH:mm trong cùng múi giờ. T021 mở rộng sang một khoảng
// ngày (tuần 7 ngày, lưới tháng 42 ngày). Chỉ dùng `Intl`, không I/O.

import type { ISODate } from "@/shared/types/types";

/** Múi giờ mặc định khi client không gửi hoặc gửi tên không dùng được. */
export const DEFAULT_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Lệ tên IANA: chữ, số và `/ _ + -` (vd "Asia/Ho_Chi_Minh", "Etc/GMT+7"). */
const TIME_ZONE_NAME = /^[A-Za-z0-9/_+-]+$/;

/**
 * Tên múi giờ dài nhất trong dữ liệu IANA chỉ ~33 ký tự; dài hơn 64 là rác. Cũng là trần độ
 * dài của `?tz=` trong `listCalendarEventsQuerySchema` — một hằng cho một giới hạn, để Zod
 * không bao giờ nhận một chuỗi mà `normalizeTimeZone` ở đây đã từ chối vì quá dài.
 */
export const MAX_TIME_ZONE_LENGTH = 64;

/** Giờ (ms) để đổi offset ra số nguyên. */
const SECOND = 1000;

/**
 * Một ngày (ms). Chỉ cộng vào **giờ treo tường** (lịch UTC, không có DST nên nửa đêm + 24 h
 * luôn là nửa đêm hôm sau) và để lấy mốc lùi / tiến một ngày quanh mốc chuyển DST — **không**
 * bao giờ cộng vào mốc thật, vì ngày thật ở múi giờ có DST dài 23 h / 25 h.
 */
const DAY = 86_400_000;

/** Giờ treo tường 00:00 ngày 1970-01-01: mốc dự phòng khi không đọc được ngày nào. */
const EPOCH_DAY_WALL = 0;

/**
 * Trần số entry cho hai cache dưới. Một server thật chỉ gặp vài chục múi giờ, nhưng khoá
 * cache là chuỗi client gửi qua `?tz=`: ICU không phân biệt hoa thường nên một múi giờ có
 * 2^n biến thể tên. Mỗi `Intl.DateTimeFormat` giữ ~34 KB bộ nhớ native ngoài heap V8 (GC và
 * --max-old-space-size không với tới khi Map còn giữ), nên cache không trần là một đường
 * làm phình RSS đến OOM. Quá trần thì xoá entry cũ nhất.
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
 * Tên canonical của một múi giờ runtime hiểu được, hoặc `null`. Chuẩn hoá vì ICU nhận cả
 * `"asia/ho_chi_minh"`, `"ASIA/HO_CHI_MINH"`, `"US/Pacific"`… — gộp hết về một tên để hai
 * cache trên không nở theo số biến thể client gửi lên.
 *
 * **Chỉ dùng trong nội bộ module này (khoá cache), đừng gửi kết quả ra ngoài.** "Canonical" của
 * ICU là **bí danh cũ**, không phải tên IANA hiện đại: `Asia/Ho_Chi_Minh` → `"Asia/Saigon"`,
 * `Asia/Kolkata` → `"Asia/Calcutta"`, `Europe/Kyiv` → `"Europe/Kiev"`, `"+07"` → `"+07:00"`
 * (chuỗi mà chính `TIME_ZONE_NAME` ở trên từ chối, nên hàm này không idempotent). T020 đã thử
 * cho route gửi tên canonical xuống `events.list` của Google rồi hoàn nguyên vì lý do đó.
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
 * Giờ treo tường (dạng `wallClockAt`) → mốc thật. Không giả định ngày dài 24 h: quanh mốc
 * chuyển DST offset lúc nửa đêm khác offset lúc `now`, nên thử đúng hai ứng viên — offset
 * một ngày trước và một ngày sau — rồi kiểm lại từng cái bằng `wallClockAt`:
 * - hai ứng viên hợp lệ (giờ treo tường lặp hai lần, vd 00:00 ở America/Havana 01/11):
 *   lấy mốc sớm nhất, tức lần xảy ra đầu tiên;
 * - không ứng viên nào hợp lệ (giờ treo tường không tồn tại vì nhảy giờ đúng lúc đó, vd 00:00
 *   ở Asia/Beirut 29/03): lấy mốc muộn hơn, đó chính là mốc nhảy giờ — đầu ngày thật (01:00).
 * Vòng lặp fixpoint không làm được việc này: ở zone nhảy giờ đúng 00:00 nó dao động giữa hai
 * ứng viên và dừng ở phía nào tuỳ số lượt.
 *
 * Nhánh khoảng trống giả định mốc nhảy giờ rơi đúng vào giờ treo tường đang hỏi — đúng với mọi
 * múi giờ IANA hiện nay (khoảng trống bắt đầu đúng 00:00, vd Asia/Beirut, Africa/Cairo,
 * Atlantic/Azores, America/Santiago); đã quét vét cạn mọi zone × mỗi ngày 2024-2027: 0 ca lệch.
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

/**
 * `YYYY-MM-DD` → giờ treo tường lúc 00:00 ngày đó, `null` nếu chuỗi không đúng dạng.
 * Thành phần ngoài phạm vi được `Date.UTC` quy về ngày thật ("2025-02-30" → 02/03).
 */
function wallMidnight(date: string): number | null {
  const parts = ISO_DAY.exec(date);
  if (parts === null) return null;
  return Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
}

/**
 * Mốc thật (ms) lúc ngày có nửa đêm treo tường `wall` **bắt đầu** ở `zone` (tên đã canonical).
 *
 * Đường quy nửa đêm **duy nhất** của module: `startOfDayInTimeZone`, `rangeInTimeZone` và
 * `dayRangeInTimeZone` đều đi qua đây, nên không có hai cách tính nửa đêm song song lệch nhau.
 * Ngữ nghĩa ở zone nhảy giờ đúng nửa đêm do `instantForWallClock` quyết định: 00:00 không tồn
 * tại → mốc nhảy giờ (01:00 địa phương); 00:00 lặp hai lần → lần xảy ra đầu tiên.
 */
function startOfDayInstant(wall: number, zone: string): number {
  return instantForWallClock(wall, zone);
}

/**
 * RFC3339 UTC của **mốc bắt đầu** ngày `date` ở `timeZone` — cùng mốc mà `rangeInTimeZone`
 * dùng làm `timeMin`. Ngày không đúng dạng `YYYY-MM-DD` hoặc múi giờ không dùng được → `null`
 * (không im lặng về mặc định, giống `dayInTimeZone`). Không bao giờ ném.
 *
 * Dùng để trả lời "mốc này có đúng là lúc ngày đó bắt đầu không" bằng **mốc thật** chứ không
 * bằng nhãn "HH:mm": ở ngày chuyển DST nhãn và mốc không tương ứng một-một (Asia/Beirut
 * 30/03/2025 bắt đầu lúc nhãn "01:00"; America/Havana 02/11/2025 có hai mốc mang nhãn "00:00"
 * mà chỉ mốc đầu là đầu ngày).
 */
export function startOfDayInTimeZone(date: ISODate, timeZone: string): string | null {
  const wall = wallMidnight(date);
  const zone = normalizeTimeZone(timeZone);
  if (wall === null || zone === null) return null;
  return toRfc3339(startOfDayInstant(wall, zone));
}

/**
 * Cửa sổ RFC3339 UTC phủ trọn khoảng ngày `[from, to]` (inclusive hai đầu) theo múi giờ
 * `timeZone`: 00:00 ngày `from` → 00:00 của ngày **sau** `to`.
 *
 * Cửa sổ 7 / 42 ngày **không** bằng n×24 h, nên cả hai đầu đều đi qua `instantForWallClock`
 * (hai ứng viên rồi kiểm lại) thay vì cộng `n * DAY` vào mốc đầu: ngày chuyển giờ mùa hè chỉ
 * dài 23 h, ngày quay lại giờ mùa đông dài 25 h (zone nhảy 30 phút như Australia/Lord_Howe ra
 * 23,5 h / 24,5 h). Múi giờ nhảy giờ đúng lúc nửa đêm: cửa sổ bắt đầu ở mốc nhảy (01:00 địa
 * phương) khi 00:00 không tồn tại, và ở lần 00:00 đầu tiên khi nửa đêm lặp hai lần.
 *
 * Hợp đồng ở các đầu vào lệch:
 * - `to` **trước** `from` → coi như `to = from`, tức cửa sổ một ngày; không ném, không trả cửa
 *   sổ âm (route kiểm `to >= from` và trả 400 trước khi tới đây, nên đây chỉ là lưới an toàn);
 * - một đầu không đúng dạng `YYYY-MM-DD` → lấy ngày của đầu còn lại; cả hai đầu sai → cửa sổ
 *   một ngày của `1970-01-01`;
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

/**
 * Cửa sổ một ngày theo múi giờ `timeZone`: RFC3339 UTC của 00:00 hôm nay → 00:00 hôm sau.
 * Ca đặc biệt của `rangeInTimeZone` với ngày lịch của `now` ở cả hai đầu — xem hàm đó cho
 * cách xử lý DST và múi giờ không dùng được.
 */
export function dayRangeInTimeZone(now: Date, timeZone: string): { timeMin: string; timeMax: string } {
  const zone = safeTimeZone(timeZone);
  const today = isoDayFromWall(wallClockAt(now.getTime(), zone));
  return rangeInTimeZone(today, today, timeZone);
}

/**
 * Ngày lịch (`YYYY-MM-DD`) của một mốc ISO theo múi giờ `timeZone` — 2025-05-07T17:30Z đã là
 * ngày 08/05 ở Việt Nam. ISO không đọc được hoặc múi giờ không dùng được → `null`.
 */
export function dayInTimeZone(iso: string, timeZone: string): ISODate | null {
  const time = Date.parse(iso);
  const zone = normalizeTimeZone(timeZone);
  if (Number.isNaN(time) || zone === null) return null;
  return isoDayFromWall(wallClockAt(time, zone));
}

/**
 * Giờ của một mốc ISO theo múi giờ `timeZone`, dạng 24 h "HH:mm" (vd "09:05", "13:00").
 * ISO không đọc được hoặc múi giờ không dùng được → "".
 */
export function formatTimeInZone(iso: string, timeZone: string): string {
  const time = Date.parse(iso);
  const zone = normalizeTimeZone(timeZone);
  if (Number.isNaN(time) || zone === null) return "";
  const wall = new Date(wallClockAt(time, zone));
  return `${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`;
}

/**
 * Múi giờ IANA của thiết bị, gửi lên server qua `?tz=` để biên "hôm nay" / cửa sổ tuần, tháng
 * trùng đồng hồ trình duyệt. Giá trị chỉ đi vào query key và URL fetch, **không** in ra HTML,
 * nên không gây lệch hydration. Runtime không có dữ liệu múi giờ (trả rỗng) → dùng cùng mặc
 * định với server. Chỉ đọc `Intl`, không đọc `window`, nên nằm được ở `shared/utils/`.
 */
export function deviceTimeZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && zone.trim() ? zone.trim() : DEFAULT_TIME_ZONE;
}
