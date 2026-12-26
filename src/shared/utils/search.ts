// Lõi thuần của hộp thoại tìm kiếm Ctrl+K: chuẩn hoá từ khoá, xếp hạng một kết quả, gom kết quả theo nhóm.
// Hai luật trái ngược nhau phải nhớ:
// - `matchesQuery` (lọc trang đang mở; khai ở đây, `shared/components/layout/ui-context.tsx` re-export dưới
//   đúng tên cũ cho các file của module) trả `true` khi từ khoá rỗng — "chưa lọc gì thì hiện hết".
// - `searchEntries` ở đây trả 0 kết quả khi từ khoá rỗng — palette không được đổ cả workspace ra màn hình.

/** Bốn nhóm kết quả của hộp thoại tìm kiếm. */
export type SearchGroupId = "task" | "project" | "space" | "doc";

/** Chỗ cần tới khi chọn một kết quả. */
export type SearchTarget =
  | { kind: "route"; href: string }
  | { kind: "external"; url: string }
  | { kind: "none"; reason: string };

/** Một kết quả đã sẵn sàng để hiển thị: tiêu đề, mô tả phụ (tuỳ chọn) và đích nhảy tới. */
export interface SearchEntry {
  group: SearchGroupId;
  id: string;
  title: string;
  subtitle?: string;
  target: SearchTarget;
}

/** Kết quả của một nhóm: đã cắt theo trần, `hiddenCount` là phần bị cắt (dòng "+N"). */
export interface SearchGroupResult {
  group: SearchGroupId;
  items: SearchEntry[];
  hiddenCount: number;
}

/** Thứ tự nhóm trên giao diện, cũng là thứ tự di chuyển bằng ↑ / ↓. */
export const SEARCH_GROUP_ORDER: readonly SearchGroupId[] = ["task", "project", "space", "doc"];

/** Số kết quả tối đa mỗi nhóm hiển thị; phần còn lại chỉ đếm vào `hiddenCount`. */
export const SEARCH_GROUP_LIMIT = 5;

/**
 * Cách chuẩn hoá duy nhất cho so khớp tìm kiếm / lọc của app (không áp cho so sánh tên trùng ở
 * `workspace-actions.ts`, nơi dấu phải được giữ): bỏ khoảng trắng hai đầu, hạ về chữ thường theo tiếng Việt
 * (`toLocaleLowerCase("vi")` để "HỌP" ↔ "họp", "Đ" ↔ "đ"), rồi bỏ dấu: tách NFD, xoá dấu kết hợp, đổi "đ" →
 * "d" (đ không phân rã bằng NFD).
 */
export function normalizeSearchText(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(LATIN_WITH_MARKS, "$1")
    .replace(/đ/g, "d");
}

/**
 * Một chữ Latin kèm một hay nhiều dấu kết hợp không chiếm chỗ (`\p{Mn}`: gồm U+0300–U+036F và các khối mở
 * rộng U+1AB0, U+1DC0, U+20D0, U+FE20); nhóm 1 là chữ gốc.
 */
const LATIN_WITH_MARKS = /(\p{Script=Latin})\p{Mn}+/gu;

/** Trường văn bản có thể vắng → chuỗi (dữ liệu API / store không luôn đủ, và có thể sai kiểu). */
function textField(value: string | null | undefined): string {
  return typeof value === "string" ? value : "";
}

/** Chuẩn hoá một trường có thể vắng, dùng cho dữ liệu từ API / store. */
function normalizeField(value: string | null | undefined): string {
  return normalizeSearchText(textField(value));
}

/** Số mục tối đa của cache field trong `matchesQuery`. */
export const MATCH_CACHE_MAX_ENTRIES = 2000;
/** Field dài hơn ngưỡng này không được giữ lại (mô tả tối đa 5000 ký tự vẫn vào cache). */
export const MATCH_CACHE_MAX_FIELD_LENGTH = 5000;
const MATCH_CACHE_MAX_TOTAL_CHARS = 4_000_000;

/**
 * Cache chuỗi gốc → chuỗi đã chuẩn hoá cho `matchesQuery`. `Map` giữ thứ tự chèn nên mục đầu tiên là mục cũ
 * nhất; đầy (theo số mục hoặc tổng ký tự) thì bỏ từ đầu.
 */
const matchFieldCache = new Map<string, string>();
let matchCacheChars = 0;

/** Số mục hiện có trong cache field của `matchesQuery` (dùng cho test). */
export function matchCacheSize(): number {
  return matchFieldCache.size;
}

/** Chuỗi (sau trim) có đang nằm trong cache field không (dùng cho test LRU). */
export function matchCacheHas(text: string): boolean {
  return matchFieldCache.has(text.trim());
}

/** Như `normalizeField` nhưng nhớ kết quả có trần; chuỗi quá dài chuẩn hoá thẳng, không giữ lại. */
function normalizeFieldCached(value: string | null | undefined): string {
  const text = textField(value).trim();
  if (text.length > MATCH_CACHE_MAX_FIELD_LENGTH) return normalizeSearchText(text);
  const cached = matchFieldCache.get(text);
  if (cached !== undefined) {
    matchFieldCache.delete(text);
    matchFieldCache.set(text, cached);
    return cached;
  }
  const normalized = normalizeSearchText(text);
  matchFieldCache.set(text, normalized);
  matchCacheChars += text.length;
  for (const oldest of matchFieldCache.keys()) {
    if (matchFieldCache.size <= MATCH_CACHE_MAX_ENTRIES && matchCacheChars <= MATCH_CACHE_MAX_TOTAL_CHARS) break;
    matchFieldCache.delete(oldest);
    matchCacheChars -= oldest.length;
  }
  return normalized;
}

/**
 * So khớp không phân biệt hoa thường và dấu tiếng Việt, dùng để lọc danh sách của trang đang mở (9 file trong
 * `modules/` gọi nó qua re-export ở `shared/components/layout/ui-context.tsx`).
 */
export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = normalizeSearchText(query);
  if (!needle) return true;
  return fields.some((field) => normalizeFieldCached(field).includes(needle));
}

/**
 * Mức khớp của một kết quả, nhỏ hơn là xếp trước: `0` tên khớp từ đầu chuỗi · `1` tên khớp ở giữa · `2` chỉ
 * mô tả khớp · `null` không khớp.
 */
export function searchTier(
  query: string,
  title?: string | null,
  subtitle?: string | null,
): number | null {
  const needle = normalizeSearchText(query);
  if (!needle) return null;
  return tierOf(needle, {
    title: normalizeField(title),
    subtitle: normalizeField(subtitle),
    rawTitle: "",
    rawSubtitle: "",
  });
}

/** Một entry đã chuẩn hoá: cả hai trường đã qua `normalizeField`. */
interface NormalizedText {
  title: string;
  subtitle: string;
  /** Chỉ hạ chữ thường (giữ dấu): để xếp khớp đúng dấu trước khớp không dấu. */
  rawTitle: string;
  rawSubtitle: string;
}

/** Hạ chữ thường theo tiếng Việt, giữ dấu; dùng cho bước xếp "khớp đúng dấu trước". */
function lowerField(value: string | null | undefined): string {
  return textField(value).trim().toLocaleLowerCase("vi");
}

/** Lõi xếp hạng, nhận từ khoá đã chuẩn hoá (khác rỗng) và entry đã chuẩn hoá. */
function tierOf(needle: string, text: NormalizedText): number | null {
  const index = text.title.indexOf(needle);
  if (index === 0) return 0;
  if (index > 0) return 1;
  return text.subtitle.includes(needle) ? 2 : null;
}

/** Bản đã chuẩn hoá của mỗi entry, nhớ theo chính object entry. */
const normalizedText = new WeakMap<SearchEntry, NormalizedText>();

/** Bản chuẩn hoá của một entry, tính một lần cho mỗi object. */
function normalizedTextOf(entry: SearchEntry): NormalizedText {
  const cached = normalizedText.get(entry);
  if (cached !== undefined) return cached;
  const text: NormalizedText = {
    title: normalizeField(entry.title),
    subtitle: normalizeField(entry.subtitle),
    rawTitle: lowerField(entry.title),
    rawSubtitle: lowerField(entry.subtitle),
  };
  normalizedText.set(entry, text);
  return text;
}

/** Trần thực tế: `limit` phải là số nguyên, ngược lại dùng `SEARCH_GROUP_LIMIT`. */
function groupLimit(limit: number): number {
  return Number.isInteger(limit) ? Math.max(0, limit) : SEARCH_GROUP_LIMIT;
}

/** Một kết quả khớp: `exact` = từ khoá khớp cả dấu (chưa bỏ dấu) ở đúng chỗ của `tier`. */
interface Hit {
  tier: number;
  exact: boolean;
  entry: SearchEntry;
}

/** Khớp đúng dấu ở đúng chỗ của `tier`: 0 đầu tên · 1 trong tên · 2 trong mô tả. */
function isAccentExact(rawNeedle: string, tier: number, text: NormalizedText): boolean {
  if (tier === 0) return text.rawTitle.startsWith(rawNeedle);
  if (tier === 1) return text.rawTitle.includes(rawNeedle);
  return text.rawSubtitle.includes(rawNeedle);
}

/**
 * Thứ tự toàn phần trong một nhóm: `tier` tăng → khớp đúng dấu trước → `title` theo `localeCompare(...,
 * "vi")` → `id`.
 */
function compareHits(a: Hit, b: Hit): number {
  if (a.tier !== b.tier) return a.tier - b.tier;
  if (a.exact !== b.exact) return a.exact ? -1 : 1;
  const byTitle = textField(a.entry.title).localeCompare(textField(b.entry.title), "vi");
  if (byTitle !== 0) return byTitle;
  return a.entry.id < b.entry.id ? -1 : a.entry.id > b.entry.id ? 1 : 0;
}

/** Bốn nhóm rỗng, dùng khi chưa gõ gì. */
function emptyGroups(): SearchGroupResult[] {
  return SEARCH_GROUP_ORDER.map((group) => ({ group, items: [], hiddenCount: 0 }));
}

/** Lọc + xếp hạng + gom kết quả theo nhóm. */
export function searchEntries(
  query: string,
  entries: readonly SearchEntry[],
  limit: number = SEARCH_GROUP_LIMIT,
): SearchGroupResult[] {
  const needle = normalizeSearchText(query);
  if (!needle) return emptyGroups();
  const max = groupLimit(limit);
  const rawNeedle = query.trim().toLocaleLowerCase("vi");
  const buckets = new Map<SearchGroupId, Hit[]>();
  for (const entry of entries) {
    const text = normalizedTextOf(entry);
    const tier = tierOf(needle, text);
    if (tier === null) continue;
    const hit: Hit = { tier, exact: isAccentExact(rawNeedle, tier, text), entry };
    const bucket = buckets.get(entry.group);
    if (bucket === undefined) buckets.set(entry.group, [hit]);
    else bucket.push(hit);
  }
  return SEARCH_GROUP_ORDER.map((group) => {
    // `hits` là mảng của riêng hàm này nên xếp tại chỗ không chạm mảng đầu vào.
    const hits = buckets.get(group) ?? [];
    hits.sort(compareHits);
    const items = hits.slice(0, max).map((hit) => hit.entry);
    return { group, items, hiddenCount: hits.length - items.length };
  });
}

/**
 * Dãy phẳng mọi kết quả theo đúng thứ tự nhóm rồi thứ tự trong nhóm — hộp thoại dùng nó làm danh sách để ↑ /
 * ↓ chạy qua, nên chỉ số ở đây là chỉ số đang chọn.
 */
export function flattenSearchHits(groups: readonly SearchGroupResult[]): SearchEntry[] {
  return groups.flatMap((group) => group.items);
}
