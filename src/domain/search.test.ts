import { describe, expect, it } from "vitest";
import {
  SEARCH_GROUP_LIMIT,
  SEARCH_GROUP_ORDER,
  flattenSearchHits,
  normalizeSearchText,
  searchEntries,
  searchTier,
  type SearchEntry,
  type SearchGroupId,
} from "./search";

// Lõi thuần của hộp thoại tìm kiếm Ctrl+K (T023 · P1). Hai luật dễ sai nhất được ghim ở đây:
//   - từ khoá rỗng → **không** kết quả nào (ngược `matchesQuery` vốn trả `true` khi rỗng; nếu
//     không palette sẽ đổ cả workspace ra màn hình);
//   - thứ tự trong nhóm là thứ tự **toàn phần** (tier → title → id) nên không phụ thuộc thứ tự
//     mảng đầu vào.
// Test tránh khẳng định thứ tự giữa hai tên chỉ khác dấu: `localeCompare(..., "vi")` phụ thuộc
// phiên bản ICU của Node.

/** Cách chuẩn hoá cũ của `matchesQuery` trong `ui-context.tsx`, giữ lại để so sánh. */
function legacyNormalize(value: string): string {
  return value.trim().toLocaleLowerCase("vi");
}

function entry(fields: {
  id: string;
  title: string;
  group?: SearchGroupId;
  subtitle?: string;
}): SearchEntry {
  const { id, title, group = "task", subtitle } = fields;
  return {
    group,
    id,
    title,
    ...(subtitle === undefined ? {} : { subtitle }),
    target: { kind: "route", href: `/tasks?task=${id}` },
  };
}

/** Xáo trộn tất định (không dùng `Math.random`) để test không mong manh. */
function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = (i * 7 + 3) % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function idsOf(groups: readonly { group: SearchGroupId; items: SearchEntry[] }[], group: SearchGroupId): string[] {
  return groups.find((result) => result.group === group)?.items.map((item) => item.id) ?? [];
}

describe("normalizeSearchText", () => {
  it("cắt khoảng trắng hai đầu và hạ về chữ thường tiếng Việt", () => {
    expect(normalizeSearchText("  Ra Mắt  ")).toBe("ra mắt");
    expect(normalizeSearchText("HỌP")).toBe("họp");
    expect(normalizeSearchText("")).toBe("");
    expect(normalizeSearchText("   ")).toBe("");
  });

  it("khớp đúng hành vi chuẩn hoá cũ của matchesQuery", () => {
    const samples = ["", "   ", "Ra Mắt", "  HỌP   ", "Đặng ĐỨC", "ĐiỆn Thoại", "ABC-123", "\tTài liệu\n"];
    for (const sample of samples) expect(normalizeSearchText(sample)).toBe(legacyNormalize(sample));
  });
});

describe("searchTier", () => {
  it("0 khớp đầu tên · 1 khớp giữa tên · 2 chỉ khớp mô tả · null không khớp", () => {
    expect(searchTier("ra", "Ra mắt sản phẩm", "ghi chú")).toBe(0);
    expect(searchTier("mắt", "Ra mắt sản phẩm", "ghi chú")).toBe(1);
    expect(searchTier("ghi", "Ra mắt sản phẩm", "ghi chú")).toBe(2);
    expect(searchTier("xyz", "Ra mắt sản phẩm", "ghi chú")).toBeNull();
  });

  it("không phân biệt hoa thường tiếng Việt và bỏ khoảng trắng hai đầu từ khoá", () => {
    expect(searchTier("  RA MẮT ", "ra mắt sản phẩm")).toBe(0);
    expect(searchTier("họp", "Lịch HỌP tuần")).toBe(1);
    expect(searchTier("HỌP", "lịch họp tuần")).toBe(1);
  });

  it("từ khoá rỗng hoặc chỉ khoảng trắng → null (palette không khớp mọi thứ)", () => {
    expect(searchTier("", "Ra mắt")).toBeNull();
    expect(searchTier("   ", "Ra mắt")).toBeNull();
  });

  it("title / subtitle rỗng, undefined hoặc null đều không ném", () => {
    expect(searchTier("a", "")).toBeNull();
    expect(searchTier("a", undefined, undefined)).toBeNull();
    expect(searchTier("a", null, null)).toBeNull();
    expect(searchTier("a", null, "Cạnh a")).toBe(2);
    expect(searchTier("a", "An", null)).toBe(0);
  });
});

describe("searchEntries", () => {
  it("luôn trả đủ 4 nhóm theo SEARCH_GROUP_ORDER", () => {
    const groups = searchEntries("họp", [entry({ id: "t1", title: "Họp tuần" })]);
    expect(groups.map((result) => result.group)).toEqual([...SEARCH_GROUP_ORDER]);
    expect(SEARCH_GROUP_ORDER).toEqual(["task", "project", "space", "doc"]);
  });

  it("nhóm không có kết quả vẫn xuất hiện với items rỗng và hiddenCount 0", () => {
    const groups = searchEntries("họp", [entry({ id: "t1", title: "Họp tuần" })]);
    for (const result of groups) {
      if (result.group === "task") continue;
      expect(result.items).toEqual([]);
      expect(result.hiddenCount).toBe(0);
    }
  });

  it.each([
    ["rỗng", ""],
    ["chỉ khoảng trắng", "   "],
    ["chỉ tab và xuống dòng", "\t\n"],
  ])("từ khoá %s → mọi nhóm rỗng", (_label, query) => {
    const entries = [
      entry({ id: "t1", title: "Họp tuần" }),
      entry({ id: "p1", title: "Dự án A", group: "project" }),
      entry({ id: "s1", title: "Không gian A", group: "space" }),
      entry({ id: "d1", title: "Tài liệu A", group: "doc" }),
    ];
    const groups = searchEntries(query, entries);
    expect(groups).toHaveLength(SEARCH_GROUP_ORDER.length);
    for (const result of groups) {
      expect(result.items).toEqual([]);
      expect(result.hiddenCount).toBe(0);
    }
    expect(flattenSearchHits(groups)).toEqual([]);
  });

  it("không phân biệt hoa thường tiếng Việt", () => {
    const entries = [
      entry({ id: "t1", title: "ra mắt sản phẩm" }),
      entry({ id: "t2", title: "HỌP nhóm" }),
    ];
    expect(idsOf(searchEntries("Ra Mắt", entries), "task")).toEqual(["t1"]);
    expect(idsOf(searchEntries("HỌP", entries), "task")).toEqual(["t2"]);
    expect(idsOf(searchEntries("họp", entries), "task")).toEqual(["t2"]);
  });

  it("khớp đầu chuỗi xếp trước khớp giữa chuỗi", () => {
    const entries = [
      entry({ id: "t1", title: "Chuẩn bị họp" }),
      entry({ id: "t2", title: "Họp tuần" }),
    ];
    expect(idsOf(searchEntries("họp", entries), "task")).toEqual(["t2", "t1"]);
  });

  it("chỉ khớp mô tả xếp sau mọi kết quả khớp tên", () => {
    const entries = [
      entry({ id: "t1", title: "Zz", subtitle: "có họp trong mô tả" }),
      entry({ id: "t2", title: "Chuẩn bị họp" }),
      entry({ id: "t3", title: "Họp tuần" }),
    ];
    expect(idsOf(searchEntries("họp", entries), "task")).toEqual(["t3", "t2", "t1"]);
  });

  it("xáo trộn thứ tự mảng đầu vào → kết quả y nguyên", () => {
    const entries = [
      entry({ id: "t1", title: "Họp tuần" }),
      entry({ id: "t2", title: "Họp quý" }),
      entry({ id: "t3", title: "Chuẩn bị họp" }),
      entry({ id: "t4", title: "Ghi chú", subtitle: "nhắc họp" }),
      entry({ id: "p1", title: "Họp ban dự án", group: "project" }),
      entry({ id: "s1", title: "Nhóm họp", group: "space" }),
    ];
    const expected = searchEntries("họp", entries);
    for (let round = 0; round < 5; round += 1) {
      expect(searchEntries("họp", shuffled(entries))).toEqual(expected);
    }
    expect(idsOf(expected, "task")).toEqual(["t2", "t1", "t3", "t4"]);
  });

  it("hai phần tử cùng title khác id → xếp theo id", () => {
    const entries = [
      entry({ id: "t3", title: "Họp tuần" }),
      entry({ id: "t1", title: "Họp tuần" }),
      entry({ id: "t2", title: "Họp tuần" }),
    ];
    expect(idsOf(searchEntries("họp", entries), "task")).toEqual(["t1", "t2", "t3"]);
  });

  it("trần mỗi nhóm: 6 khớp → 5 kết quả và hiddenCount 1", () => {
    const entries = Array.from({ length: 6 }, (_unused, index) =>
      entry({ id: `t${index + 1}`, title: `Họp ${index + 1}` }),
    );
    const [tasks] = searchEntries("họp", entries);
    expect(SEARCH_GROUP_LIMIT).toBe(5);
    expect(tasks.items).toHaveLength(5);
    expect(tasks.hiddenCount).toBe(1);
  });

  it("đúng 5 khớp → hiddenCount 0", () => {
    const entries = Array.from({ length: 5 }, (_unused, index) =>
      entry({ id: `t${index + 1}`, title: `Họp ${index + 1}` }),
    );
    const [tasks] = searchEntries("họp", entries);
    expect(tasks.items).toHaveLength(5);
    expect(tasks.hiddenCount).toBe(0);
  });

  it("trần tính riêng từng nhóm", () => {
    const entries = [
      ...Array.from({ length: 6 }, (_unused, index) => entry({ id: `t${index}`, title: `Họp ${index}` })),
      ...Array.from({ length: 6 }, (_unused, index) =>
        entry({ id: `d${index}`, title: `Họp ${index}`, group: "doc" }),
      ),
    ];
    const groups = searchEntries("họp", entries);
    for (const group of ["task", "doc"] as const) {
      const result = groups.find((item) => item.group === group);
      expect(result?.items).toHaveLength(5);
      expect(result?.hiddenCount).toBe(1);
    }
  });

  it("limit tuỳ chọn thay trần mặc định", () => {
    const entries = Array.from({ length: 4 }, (_unused, index) =>
      entry({ id: `t${index}`, title: `Họp ${index}` }),
    );
    const [tasks] = searchEntries("họp", entries, 2);
    expect(tasks.items.map((item) => item.id)).toEqual(["t0", "t1"]);
    expect(tasks.hiddenCount).toBe(2);
  });

  it("title / subtitle rỗng, undefined hoặc null đều không ném", () => {
    const entries = [
      entry({ id: "t1", title: "" }),
      { group: "task", id: "t2", title: undefined, target: { kind: "none", reason: "x" } },
      { group: "task", id: "t3", title: null, subtitle: null, target: { kind: "none", reason: "x" } },
      { group: "task", id: "t4", title: "Họp", subtitle: null, target: { kind: "none", reason: "x" } },
    ] as unknown as SearchEntry[];
    expect(() => searchEntries("họp", entries)).not.toThrow();
    expect(idsOf(searchEntries("họp", entries), "task")).toEqual(["t4"]);
    expect(() => searchEntries("", entries)).not.toThrow();
  });

  it("mảng đầu vào rỗng vẫn trả 4 nhóm rỗng", () => {
    const groups = searchEntries("họp", []);
    expect(groups.map((result) => result.group)).toEqual([...SEARCH_GROUP_ORDER]);
    expect(groups.every((result) => result.items.length === 0)).toBe(true);
  });

  it("không sửa mảng đầu vào", () => {
    const entries = [
      entry({ id: "t2", title: "Họp quý" }),
      entry({ id: "t1", title: "Họp tuần" }),
    ];
    const snapshot = [...entries];
    searchEntries("họp", entries);
    expect(entries).toEqual(snapshot);
    expect(entries[0].id).toBe("t2");
  });
});

describe("flattenSearchHits", () => {
  it("phẳng theo đúng thứ tự nhóm rồi thứ tự trong nhóm", () => {
    const entries = [
      entry({ id: "d1", title: "Họp tổng kết", group: "doc" }),
      entry({ id: "s1", title: "Họp nội bộ", group: "space" }),
      entry({ id: "p1", title: "Họp ban dự án", group: "project" }),
      entry({ id: "t2", title: "Họp quý" }),
      entry({ id: "t1", title: "Họp tuần" }),
    ];
    const hits = flattenSearchHits(searchEntries("họp", entries));
    expect(hits.map((hit) => hit.id)).toEqual(["t2", "t1", "p1", "s1", "d1"]);
  });

  it("bỏ qua nhóm rỗng", () => {
    const hits = flattenSearchHits(searchEntries("họp", [entry({ id: "s1", title: "Họp", group: "space" })]));
    expect(hits.map((hit) => hit.id)).toEqual(["s1"]);
  });
});
