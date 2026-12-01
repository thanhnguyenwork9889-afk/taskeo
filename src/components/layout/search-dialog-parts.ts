import type { SearchEntry, SearchGroupId, SearchGroupResult } from "@/domain/search";

// Các mảnh **thuần** của hộp thoại tìm kiếm Ctrl+K (T023 · P9). Tách khỏi `search-dialog.tsx` để
// kiểm bằng unit test ở project `node` (`search-dialog-parts.test.ts`): id DOM cho
// `aria-activedescendant`, chỉ số bắt đầu của từng nhóm trong dãy phẳng, và câu nhắc trước khi
// điều hướng.
//
// T024 đã thêm project `jsdom` cho `*.test.tsx`, nên bản thân hộp thoại **cũng** có test
// (`search-dialog.test.tsx`) — việc tách này vẫn đáng giữ. Ranh giới giữa hai tầng: logic thuần ở
// `.test.ts` chạy ở `node` (nhanh, không cần DOM, duyệt được từng ca biên), còn `.test.tsx` lo
// phần nối dây, bàn phím, focus và các trạng thái chỉ thấy được khi render thật.
//
// Không React, không DOM, không I/O.

/** `id` của `role="listbox"`; cũng là không gian tên cho `id` của từng `role="option"`. */
export const SEARCH_LISTBOX_ID = "search-dialog-results";

/**
 * `id` của một kết quả theo **chỉ số trong dãy phẳng** (`flattenSearchHits`), không theo `id`
 * nghiệp vụ: id công việc / file Drive có thể chứa ký tự không hợp lệ cho một `id` DOM.
 */
export function searchOptionId(index: number): string {
  return `${SEARCH_LISTBOX_ID}-option-${index}`;
}

/**
 * Giá trị cho `aria-activedescendant` của ô nhập: `undefined` khi chưa chọn gì (`-1`) hoặc chỉ số
 * không hợp lệ — thuộc tính phải **vắng** chứ không được trỏ tới một id không tồn tại.
 */
export function searchActiveOptionId(index: number): string | undefined {
  return Number.isInteger(index) && index >= 0 ? searchOptionId(index) : undefined;
}

/**
 * Khoá nhận dạng một kết quả **xuyên nhóm**: `id` chỉ chắc chắn không trùng trong cùng một nhóm
 * (một công việc và một file Drive có thể cùng `id`). Hộp thoại lưu kết quả đang chọn bằng khoá
 * này thay vì bằng chỉ số, vì danh sách đổi theo từng ký tự gõ vào.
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
 * Các nhóm **có kết quả**, theo đúng thứ tự đầu vào, kèm `offset` để mỗi `role="option"` biết chỉ
 * số của mình trong dãy phẳng. Nhóm rỗng bị bỏ (không vẽ tiêu đề trống) nhưng vẫn không làm lệch
 * `offset` của nhóm sau. Không sửa `groups` và không sửa phần tử nào của nó.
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

/**
 * Câu nhắc hiện **trước khi** điều hướng tới trang chi tiết không gian / dự án ở chế độ
 * `configured`: `space-detail.tsx` / `project-detail.tsx` còn đọc store demo nên id thật từ API sẽ
 * ra trang "không tìm thấy" (T59 nối hai trang này vào API). Chế độ demo không nhắc gì.
 */
export const SEARCH_DETAIL_DEMO_DATA_NOTICE =
  "Trang chi tiết hiện vẫn đọc dữ liệu demo nên có thể chưa hiện mục bạn vừa chọn.";

/** Câu nhắc cho nhóm vừa chọn, hoặc `null` khi không cần nhắc gì. */
export function searchNavigationNotice(group: SearchGroupId, isDemo: boolean): string | null {
  if (isDemo) return null;
  return group === "space" || group === "project" ? SEARCH_DETAIL_DEMO_DATA_NOTICE : null;
}
