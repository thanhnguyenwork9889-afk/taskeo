import type { SearchEntry, SearchGroupId, SearchGroupResult } from "@/shared/utils/search";

// Các mảnh thuần của hộp thoại tìm kiếm Ctrl+K.

/** `id` của `role="listbox"`; cũng là không gian tên cho `id` của từng `role="option"`. */
export const SEARCH_LISTBOX_ID = "search-dialog-results";

/**
 * `id` của một kết quả theo chỉ số trong dãy phẳng (`flattenSearchHits`), không theo `id` nghiệp vụ: id công
 * việc / file Drive có thể chứa ký tự không hợp lệ cho một `id` DOM.
 */
export function searchOptionId(index: number): string {
  return `${SEARCH_LISTBOX_ID}-option-${index}`;
}

/**
 * Giá trị cho `aria-activedescendant` của ô nhập: `undefined` khi chưa chọn gì (`-1`) hoặc chỉ số không hợp
 * lệ — thuộc tính phải vắng chứ không được trỏ tới một id không tồn tại.
 */
export function searchActiveOptionId(index: number): string | undefined {
  return Number.isInteger(index) && index >= 0 ? searchOptionId(index) : undefined;
}

/**
 * Khoá nhận dạng một kết quả xuyên nhóm: `id` chỉ chắc chắn không trùng trong cùng một nhóm (một công việc và
 * một file Drive có thể cùng `id`).
 */
export function searchHitKey(entry: Pick<SearchEntry, "group" | "id">): string {
  return `${entry.group}:${entry.id}`;
}

/** Một nhóm có kết quả, kèm chỉ số của kết quả đầu tiên trong dãy phẳng. */
export interface SearchSection {
  group: SearchGroupId;
  items: readonly SearchEntry[];
  /** Phần bị cắt theo trần mỗi nhóm (dòng "+N"); đã chuẩn hoá về số nguyên ≥ 0. */
  hiddenCount: number;
  /** Chỉ số của `items[0]` trong `flattenSearchHits(groups)` — ↑ / ↓ chạy trên dãy đó. */
  offset: number;
}

/** `hiddenCount` sạch: chỉ số nguyên dương mới đáng hiện thành dòng "+N". */
function hiddenCountOf(value: number): number {
  return Number.isInteger(value) && value > 0 ? value : 0;
}

/**
 * Các nhóm có kết quả, theo đúng thứ tự đầu vào, kèm `offset` để mỗi `role="option"` biết chỉ số của mình
 * trong dãy phẳng.
 */
export function searchSections(groups: readonly SearchGroupResult[]): SearchSection[] {
  const sections: SearchSection[] = [];
  let offset = 0;
  for (const group of groups) {
    if (group.items.length > 0) {
      sections.push({
        group: group.group,
        items: group.items,
        hiddenCount: hiddenCountOf(group.hiddenCount),
        offset,
      });
    }
    offset += group.items.length;
  }
  return sections;
}
