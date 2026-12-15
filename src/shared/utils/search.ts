// Lõi thuần của hộp thoại tìm kiếm Ctrl+K (T023): chuẩn hoá từ khoá, xếp hạng một kết quả, gom
// kết quả theo nhóm. Không I/O, không đọc đồng hồ, không bao giờ ném — `title` / `subtitle` của
// một kết quả có thể rỗng, `undefined` hoặc `null` (dữ liệu API / store không luôn đủ).
//
// Hai luật trái ngược nhau phải nhớ:
//   - `matchesQuery` (lọc trang đang mở; khai ở đây, `shared/components/layout/ui-context.tsx` re-export
//     dưới đúng tên cũ cho các file của module) trả `true` khi từ khoá rỗng — "chưa lọc gì thì
//     hiện hết".
//   - `searchEntries` ở đây trả **0 kết quả** khi từ khoá rỗng — palette không được đổ cả
//     workspace ra màn hình.
// Hai bên dùng chung đúng một cách chuẩn hoá: `normalizeSearchText` (hạ chữ thường + bỏ dấu, T058 F1).

/** Bốn nhóm kết quả của hộp thoại tìm kiếm. */
export type SearchGroupId = "task" | "project" | "space" | "doc";

/** Chỗ cần tới khi chọn một kết quả. `none` = không mở được, kèm lý do để `notify`. */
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
 * Cách chuẩn hoá **duy nhất** của cả app khi so khớp văn bản: bỏ khoảng trắng hai đầu, hạ về
 * chữ thường theo tiếng Việt (`toLocaleLowerCase("vi")` để "HỌP" ↔ "họp", "Đ" ↔ "đ"), rồi **bỏ
 * dấu** (T058 F1): tách NFD, xoá dấu kết hợp, đổi "đ" → "d" (đ không phân rã bằng NFD). Nhờ vậy
 * "cong viec" khớp "Công việc", "dang" khớp "Đặng"; bỏ dấu cả hai phía nên "hop" khớp cả "họp"
 * lẫn "hợp" (chấp nhận được).
 */
export function normalizeSearchText(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d");
}

/** Trường văn bản có thể vắng → chuỗi (dữ liệu API / store không luôn đủ, và có thể sai kiểu). */
function textField(value: string | null | undefined): string {
  return typeof value === "string" ? value : "";
}

/** Chuẩn hoá một trường có thể vắng, dùng cho dữ liệu từ API / store. */
function normalizeField(value: string | null | undefined): string {
  return normalizeSearchText(textField(value));
}

/**
 * So khớp không phân biệt hoa thường và dấu tiếng Việt (T058 F1), dùng để lọc danh sách của **trang đang mở**
 * (9 file trong `features/` gọi nó qua re-export ở `shared/components/layout/ui-context.tsx`).
 *
 * **Luật trái ngược `searchEntries`, có chủ ý:** từ khoá rỗng ở đây trả `true` ("chưa lọc gì thì
 * hiện hết"), còn `searchEntries` trả 0 kết quả (hộp thoại Ctrl+K không được đổ cả workspace ra
 * màn hình). Đừng sửa cho hai bên giống nhau. Khác nữa: ở đây chỉ cần chuỗi **chứa** từ khoá,
 * không xếp hạng đầu / giữa chuỗi.
 *
 * Field vắng hoặc sai kiểu được coi là chuỗi rỗng, không ném.
 */
export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = normalizeSearchText(query);
  if (!needle) return true;
  return fields.some((field) => normalizeField(field).includes(needle));
}

/**
 * Mức khớp của một kết quả, nhỏ hơn là xếp trước:
 * `0` tên khớp từ đầu chuỗi · `1` tên khớp ở giữa · `2` chỉ mô tả khớp · `null` không khớp.
 * Từ khoá rỗng hoặc chỉ khoảng trắng → `null` (không khớp gì cả).
 */
export function searchTier(
  query: string,
  title?: string | null,
  subtitle?: string | null,
): number | null {
  const needle = normalizeSearchText(query);
  if (!needle) return null;
  return tierOf(needle, { title: normalizeField(title), subtitle: normalizeField(subtitle) });
}

/** Một entry đã chuẩn hoá: cả hai trường đã qua `normalizeField`. */
interface NormalizedText {
  title: string;
  subtitle: string;
}

/**
 * Lõi xếp hạng, nhận **từ khoá đã chuẩn hoá** (khác rỗng) và entry **đã chuẩn hoá**.
 * `searchTier` chuẩn hoá tại chỗ (đường chậm, cho chuỗi rời); `searchEntries` đi qua bản có nhớ.
 */
function tierOf(needle: string, text: NormalizedText): number | null {
  const index = text.title.indexOf(needle);
  if (index === 0) return 0;
  if (index > 0) return 1;
  return text.subtitle.includes(needle) ? 2 : null;
}

/**
 * Bản đã chuẩn hoá của mỗi entry, nhớ theo **chính object entry**.
 *
 * Vì sao cần: `toLocaleLowerCase("vi")` đi qua ICU, không rẻ, mà trần thật của repo là 2000 công
 * việc (mô tả tới 5000 ký tự) + 1000 dự án + 200 không gian ⇒ cỡ 10⁷ ký tự. Không nhớ thì **mỗi
 * ký tự người dùng gõ** hạ chữ thường lại toàn bộ khối đó.
 *
 * Vì sao `WeakMap` chứ không `Map`: khoá là object entry nên bản ghi tự biến mất cùng entry và
 * cache **không bao giờ phình** (T020 từng bị RSS phình vì một cache `Map` không trần). Bên gọi
 * (`use-search-data.ts`) `useMemo` mảng entries theo dữ liệu, nên qua các lần gõ vẫn là cùng
 * object → trúng nhớ; dữ liệu đổi thì mapper tạo object mới → bản ghi mới, không bao giờ cũ.
 */
const normalizedText = new WeakMap<SearchEntry, NormalizedText>();

/** Bản chuẩn hoá của một entry, tính một lần cho mỗi object. */
function normalizedTextOf(entry: SearchEntry): NormalizedText {
  const cached = normalizedText.get(entry);
  if (cached !== undefined) return cached;
  const text: NormalizedText = {
    title: normalizeField(entry.title),
    subtitle: normalizeField(entry.subtitle),
  };
  normalizedText.set(entry, text);
  return text;
}

/** Trần thực tế: `limit` phải là số nguyên, ngược lại dùng `SEARCH_GROUP_LIMIT`. */
function groupLimit(limit: number): number {
  return Number.isInteger(limit) ? Math.max(0, limit) : SEARCH_GROUP_LIMIT;
}

/**
 * Thứ tự **toàn phần** trong một nhóm: `tier` tăng → `title` theo `localeCompare(..., "vi")` →
 * `id`. Có `id` chốt hạ nên cùng tập kết quả luôn ra cùng dãy, không phụ thuộc thứ tự đầu vào.
 */
function compareHits(a: { tier: number; entry: SearchEntry }, b: { tier: number; entry: SearchEntry }): number {
  if (a.tier !== b.tier) return a.tier - b.tier;
  const byTitle = textField(a.entry.title).localeCompare(textField(b.entry.title), "vi");
  if (byTitle !== 0) return byTitle;
  return a.entry.id < b.entry.id ? -1 : a.entry.id > b.entry.id ? 1 : 0;
}

/** Bốn nhóm rỗng, dùng khi chưa gõ gì. */
function emptyGroups(): SearchGroupResult[] {
  return SEARCH_GROUP_ORDER.map((group) => ({ group, items: [], hiddenCount: 0 }));
}

/**
 * Lọc + xếp hạng + gom kết quả theo nhóm.
 *
 * **Luôn** trả đúng `SEARCH_GROUP_ORDER.length` nhóm theo thứ tự đó: nhóm không có kết quả vẫn
 * có mặt với `items: []`, `hiddenCount: 0` (giao diện vẫn vẽ được tiêu đề nhóm / lời mời kết nối
 * Drive). Từ khoá rỗng hoặc chỉ khoảng trắng → mọi nhóm rỗng.
 *
 * Không sửa `entries` và không sửa phần tử nào của nó.
 */
export function searchEntries(
  query: string,
  entries: readonly SearchEntry[],
  limit: number = SEARCH_GROUP_LIMIT,
): SearchGroupResult[] {
  const needle = normalizeSearchText(query);
  if (!needle) return emptyGroups();
  const max = groupLimit(limit);
  const buckets = new Map<SearchGroupId, { tier: number; entry: SearchEntry }[]>();
  for (const entry of entries) {
    const tier = tierOf(needle, normalizedTextOf(entry));
    if (tier === null) continue;
    const bucket = buckets.get(entry.group);
    if (bucket === undefined) buckets.set(entry.group, [{ tier, entry }]);
    else bucket.push({ tier, entry });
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
 * Dãy phẳng mọi kết quả theo đúng thứ tự nhóm rồi thứ tự trong nhóm — hộp thoại dùng nó làm
 * danh sách để ↑ / ↓ chạy qua, nên chỉ số ở đây là chỉ số đang chọn.
 */
export function flattenSearchHits(groups: readonly SearchGroupResult[]): SearchEntry[] {
  return groups.flatMap((group) => group.items);
}
