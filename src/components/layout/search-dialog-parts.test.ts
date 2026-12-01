import { describe, expect, it } from "vitest";
import { flattenSearchHits, SEARCH_GROUP_ORDER, type SearchEntry, type SearchGroupId, type SearchGroupResult } from "@/domain/search";
import {
  SEARCH_LISTBOX_ID,
  searchActiveOptionId,
  searchHitKey,
  searchNavigationNotice,
  searchOptionId,
  searchSections,
} from "./search-dialog-parts";

// Những mảnh thuần của hộp thoại tìm kiếm (T023 · P9). File này ở project `node`
// (`environment: "node"`) nên không render gì; ba mảnh dưới đây tách khỏi hộp thoại đúng để duyệt
// hết các ca ở chỗ dễ sai âm thầm:
//   - `offset` của mỗi nhóm phải trùng chỉ số trong dãy phẳng `flattenSearchHits`, nếu lệch thì ↑/↓
//     tô sáng dòng này mà Enter mở dòng khác;
//   - `id` của `role="option"` là thứ `aria-activedescendant` trỏ tới: sai một ký tự là trình đọc
//     màn hình không đọc gì mà giao diện vẫn trông đúng;
//   - câu nhắc trước khi điều hướng **chỉ** được hiện ở chế độ configured cho Không gian / Dự án.
//
// Hộp thoại render thật là việc của `search-dialog.test.tsx` (project `jsdom`, T024 · P5): bàn
// phím, focus, đích nhảy tới. Hai tầng bù nhau — logic thuần vẫn nên nằm ở `.test.ts` chạy ở
// `node` thay vì kiểm gián tiếp qua một lần render.

function entry(group: SearchGroupId, id: string): SearchEntry {
  return { group, id, title: id, target: { kind: "route", href: `/${group}/${id}` } };
}

function groupsOf(
  counts: Partial<Record<SearchGroupId, { items: number; hiddenCount?: number }>>,
): SearchGroupResult[] {
  return SEARCH_GROUP_ORDER.map((group) => {
    const spec = counts[group];
    return {
      group,
      items: Array.from({ length: spec?.items ?? 0 }, (_, index) => entry(group, `${group}-${index}`)),
      hiddenCount: spec?.hiddenCount ?? 0,
    };
  });
}

describe("searchOptionId", () => {
  it("dựng id ổn định theo chỉ số, nằm trong không gian tên của listbox", () => {
    expect(searchOptionId(0)).toBe(`${SEARCH_LISTBOX_ID}-option-0`);
    expect(searchOptionId(3)).toBe(`${SEARCH_LISTBOX_ID}-option-3`);
  });

  it("mỗi chỉ số một id khác nhau", () => {
    const ids = [0, 1, 2, 10].map(searchOptionId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("searchActiveOptionId", () => {
  it("chỉ số hợp lệ → id của đúng option đó", () => {
    expect(searchActiveOptionId(2)).toBe(searchOptionId(2));
  });

  it("chưa chọn gì (-1) → undefined để không đặt aria-activedescendant", () => {
    expect(searchActiveOptionId(-1)).toBeUndefined();
  });

  it("chỉ số rác (số thập phân, NaN, -0.5) → undefined, không ném", () => {
    expect(searchActiveOptionId(1.5)).toBeUndefined();
    expect(searchActiveOptionId(Number.NaN)).toBeUndefined();
    expect(searchActiveOptionId(-0.5)).toBeUndefined();
  });
});

describe("searchHitKey", () => {
  it("cùng id ở hai nhóm khác nhau → hai khoá khác nhau", () => {
    expect(searchHitKey(entry("task", "x1"))).not.toBe(searchHitKey(entry("doc", "x1")));
  });

  it("cùng một kết quả → cùng khoá (chọn xong gõ thêm ký tự vẫn nhận ra nó)", () => {
    expect(searchHitKey(entry("project", "p1"))).toBe(searchHitKey({ group: "project", id: "p1" }));
  });

  it("id rỗng hoặc có ký tự lạ vẫn ra khoá, không ném", () => {
    expect(searchHitKey({ group: "space", id: "" })).toBe("space:");
    expect(searchHitKey({ group: "space", id: "a b/c?d" })).toBe("space:a b/c?d");
  });
});

describe("searchSections", () => {
  it("bỏ nhóm rỗng, giữ thứ tự SEARCH_GROUP_ORDER", () => {
    const sections = searchSections(groupsOf({ task: { items: 2 }, doc: { items: 1 } }));
    expect(sections.map((section) => section.group)).toEqual(["task", "doc"]);
  });

  it("offset trùng chỉ số trong dãy phẳng, kể cả khi có nhóm rỗng ở giữa", () => {
    const groups = groupsOf({ task: { items: 2 }, space: { items: 3 }, doc: { items: 1 } });
    const hits = flattenSearchHits(groups);
    const sections = searchSections(groups);
    expect(sections.map((section) => section.offset)).toEqual([0, 2, 5]);
    for (const section of sections) {
      section.items.forEach((item, index) => {
        expect(hits[section.offset + index]).toBe(item);
      });
    }
  });

  it("mọi nhóm rỗng → mảng rỗng", () => {
    expect(searchSections(groupsOf({}))).toEqual([]);
    expect(searchSections([])).toEqual([]);
  });

  it("giữ hiddenCount cho dòng \"+N\"", () => {
    const sections = searchSections(groupsOf({ task: { items: 5, hiddenCount: 3 } }));
    expect(sections[0].hiddenCount).toBe(3);
  });

  it("hiddenCount âm hoặc không phải số nguyên → 0 (không hiện dòng \"+N\" vô nghĩa)", () => {
    const sections = searchSections([
      { group: "task", items: [entry("task", "t1")], hiddenCount: -2 },
      { group: "doc", items: [entry("doc", "d1")], hiddenCount: 1.5 },
    ]);
    expect(sections.map((section) => section.hiddenCount)).toEqual([0, 0]);
  });

  it("không sửa đầu vào", () => {
    const groups = groupsOf({ task: { items: 2, hiddenCount: 1 } });
    const snapshot = JSON.stringify(groups);
    searchSections(groups);
    expect(JSON.stringify(groups)).toBe(snapshot);
  });
});

describe("searchNavigationNotice", () => {
  it("chế độ demo → không nhắc gì ở cả bốn nhóm", () => {
    for (const group of SEARCH_GROUP_ORDER) {
      expect(searchNavigationNotice(group, true)).toBeNull();
    }
  });

  it("chế độ configured → nhắc ở Không gian và Dự án (trang chi tiết còn đọc store demo)", () => {
    expect(searchNavigationNotice("space", false)).toMatch(/\S/);
    expect(searchNavigationNotice("project", false)).toBe(searchNavigationNotice("space", false));
  });

  it("chế độ configured → không nhắc ở Công việc và Tài liệu", () => {
    expect(searchNavigationNotice("task", false)).toBeNull();
    expect(searchNavigationNotice("doc", false)).toBeNull();
  });
});
