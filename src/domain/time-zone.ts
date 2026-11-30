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

/** Một ngày (ms): chỉ dùng để lấy mốc lùi / tiến một ngày quanh mốc chuyển DST. */
const DAY = 86_400_000;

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

/**
 * Cửa sổ một ngày theo múi giờ `timeZone`: RFC3339 UTC của 00:00 hôm nay → 00:00 hôm sau.
 * Ngày chuyển giờ mùa hè chỉ dài 23 h, ngày quay lại giờ mùa đông dài 25 h (nhảy 30 phút như
 * Australia/Lord_Howe ra 23,5 h / 24,5 h). Múi giờ nhảy giờ đúng lúc nửa đêm: ngày bắt đầu ở
 * mốc nhảy (01:00 địa phương) khi 00:00 không tồn tại, và ở lần 00:00 đầu tiên khi nửa đêm
 * lặp hai lần — xem `instantForWallClock`.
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
  const zone = normalizeTimeZone(timeZone);
  if (Number.isNaN(time) || zone === null) return "";
  const wall = new Date(wallClockAt(time, zone));
  return `${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`;
}
