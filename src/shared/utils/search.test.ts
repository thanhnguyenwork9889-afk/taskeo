import { describe, expect, it } from "vitest";
import {
  SEARCH_GROUP_LIMIT,
  SEARCH_GROUP_ORDER,
  flattenSearchHits,
  MATCH_CACHE_MAX_ENTRIES,
  MATCH_CACHE_MAX_FIELD_LENGTH,
  matchCacheHas,
  matchCacheSize,
  matchesQuery,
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

/** Cách chuẩn hoá cũ (T023: chỉ trim + hạ chữ thường, không bỏ dấu), giữ lại để so sánh. */
function legacyNormalize(value: string): string {
  return value.trim().toLocaleLowerCase("vi");
}

/** Bỏ dấu độc lập với bản cài đặt: để đối chiếu với `normalizeSearchText`. */
function stripMarks(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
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
  it("cắt khoảng trắng hai đầu, hạ chữ thường và bỏ dấu tiếng Việt (T058 F1)", () => {
    expect(normalizeSearchText("  Ra Mắt  ")).toBe("ra mat");
    expect(normalizeSearchText("HỌP")).toBe("hop");
    expect(normalizeSearchText("Đặng ĐỨC")).toBe("dang duc");
    expect(normalizeSearchText("Lộ trình")).toBe("lo trinh");
    expect(normalizeSearchText("")).toBe("");
    expect(normalizeSearchText("   ")).toBe("");
  });

  it("chuỗi đã ở dạng NFD cho cùng kết quả với dạng NFC", () => {
    expect(normalizeSearchText("Lộ trình".normalize("NFD"))).toBe("lo trinh");
    expect(normalizeSearchText("Đặng".normalize("NFD"))).toBe(normalizeSearchText("Đặng".normalize("NFC")));
  });

  it("chuỗi ASCII không đổi ngoài việc hạ chữ thường", () => {
    expect(normalizeSearchText("abc-123 xyz")).toBe("abc-123 xyz");
    expect(normalizeSearchText("ABC-123")).toBe("abc-123");
  });

  it("khác chuẩn hoá cũ (chỉ trim + hạ chữ thường) đúng ở phần dấu", () => {
    const samples = ["", "   ", "Ra Mắt", "  HỌP   ", "Đặng ĐỨC", "ĐiỆn Thoại", "ABC-123", "\tTài liệu\n"];
    for (const sample of samples) {
      expect(normalizeSearchText(sample)).toBe(stripMarks(legacyNormalize(sample)));
    }
    expect(legacyNormalize("Ra Mắt")).toBe("ra mắt");
    expect(normalizeSearchText("Ra Mắt")).toBe("ra mat");
  });

  it("chỉ bỏ dấu phạm vi Latin / tiếng Việt: Cyrillic và Nhật giữ nguyên dấu", () => {
    // "й" = и + U+0306, "が" = か + U+3099: không thuộc khối Combining Diacritical Marks U+0300–U+036F.
    expect(normalizeSearchText("Й")).toBe("й".normalize("NFD"));
    expect(normalizeSearchText("й")).not.toBe("и");
    expect(normalizeSearchText("が")).toBe("が".normalize("NFD"));
    expect(normalizeSearchText("が")).not.toBe("か");
    expect(normalizeSearchText("Café")).toBe("cafe");
  });
});

describe("tìm không dấu (T058 F1)", () => {
  it("matchesQuery: gõ không dấu khớp chữ có dấu và ngược lại", () => {
    expect(matchesQuery("cong viec", "Công việc")).toBe(true);
    expect(matchesQuery("lo trinh", "Lộ trình")).toBe(true);
    expect(matchesQuery("dang", "Đặng Đức")).toBe(true);
    expect(matchesQuery("công việc", "Cong viec")).toBe(true);
    expect(matchesQuery("họp", "lich hop")).toBe(true);
  });

  it("matchesQuery: bỏ dấu cả hai phía nên 'hop' khớp cả 'họp' lẫn 'hợp'", () => {
    expect(matchesQuery("hop", "Họp tuần")).toBe(true);
    expect(matchesQuery("hop", "Hợp đồng")).toBe(true);
  });

  it("searchTier: không dấu vẫn phân tầng đầu / giữa / mô tả", () => {
    expect(searchTier("cong", "Công việc", "ghi chú")).toBe(0);
    expect(searchTier("viec", "Công việc")).toBe(1);
    expect(searchTier("ghi chu", "Công việc", "ghi chú")).toBe(2);
    expect(searchTier("dang", "Đặng Đức")).toBe(0);
  });

  it("searchEntries: gõ không dấu ra mục có dấu, gõ có dấu ra mục không dấu", () => {
    const entries = [
      entry({ id: "t1", title: "Công việc" }),
      entry({ id: "p1", title: "Lộ trình", group: "project" }),
      entry({ id: "t2", title: "Cong viec khac" }),
    ];
    expect(idsOf(searchEntries("cong viec", entries), "task").sort()).toEqual(["t1", "t2"]);
    expect(idsOf(searchEntries("lo trinh", entries), "project")).toEqual(["p1"]);
    expect(idsOf(searchEntries("lộ trình", entries), "project")).toEqual(["p1"]);
    expect(idsOf(searchEntries("công việc", entries), "task").sort()).toEqual(["t1", "t2"]);
  });
});

// `matchesQuery` lọc danh sách của **trang đang mở** (9 file feature gọi nó qua re-export ở
// `shared/components/layout/ui-context.tsx`). Luật của nó **trái ngược** `searchEntries` một cách có chủ
// ý: từ khoá rỗng → `true` ("chưa lọc gì thì hiện hết"), còn `searchEntries` trả 0 kết quả (hộp
// thoại Ctrl+K không được đổ cả workspace ra màn hình). Đừng "sửa" cho giống nhau.
describe("matchesQuery", () => {
  it.each([
    ["rỗng", ""],
    ["chỉ khoảng trắng", "   "],
    ["tab và xuống dòng", "\t\n"],
  ])("từ khoá %s → true, kể cả khi không có field nào", (_label, query) => {
    expect(matchesQuery(query, "Họp tuần")).toBe(true);
    expect(matchesQuery(query, null, undefined)).toBe(true);
    expect(matchesQuery(query)).toBe(true);
  });

  it("không có field nào mà có từ khoá → false", () => {
    expect(matchesQuery("họp")).toBe(false);
  });

  it("field null / undefined / không phải chuỗi → không ném, không khớp", () => {
    expect(matchesQuery("họp", null, undefined)).toBe(false);
    const dirty = [42, true, {}, [], Symbol("x")] as unknown as (string | null | undefined)[];
    expect(() => matchesQuery("họp", ...dirty)).not.toThrow();
    expect(matchesQuery("họp", ...dirty)).toBe(false);
  });

  it("không phân biệt hoa thường tiếng Việt", () => {
    expect(matchesQuery("HỌP", "lịch họp tuần")).toBe(true);
    expect(matchesQuery("họp", "Lịch HỌP tuần")).toBe(true);
    expect(matchesQuery("ra mắt", "RA MẮT sản phẩm")).toBe(true);
    expect(matchesQuery("đức", "Đặng ĐỨC")).toBe(true);
  });

  it("khớp ở giữa chuỗi, không chỉ đầu chuỗi (khác searchTier)", () => {
    expect(matchesQuery("mắt", "Ra mắt sản phẩm")).toBe(true);
    expect(matchesQuery("xyz", "Ra mắt sản phẩm")).toBe(false);
  });

  it("nhiều field: khớp ở field thứ hai cũng tính", () => {
    expect(matchesQuery("họp", "Ra mắt", "ghi chú họp")).toBe(true);
    expect(matchesQuery("họp", "Ra mắt", null, undefined, "chuẩn bị HỌP")).toBe(true);
    expect(matchesQuery("họp", "Ra mắt", "ghi chú")).toBe(false);
  });

  it("field có khoảng trắng hai đầu vẫn khớp", () => {
    expect(matchesQuery("họp", "  Họp tuần  ")).toBe(true);
    expect(matchesQuery("  họp  ", "\tHọp tuần\n")).toBe(true);
  });
});

// `matchesQuery` chạy mỗi lần render / gõ phím trên mô tả tới 5000 ký tự × 1000 dự án, nên chuẩn hoá
// field đi qua một cache CÓ TRẦN (số mục + độ dài tối đa của chuỗi được giữ).
describe("matchesQuery · cache có trần", () => {
  it("kết quả khớp không đổi dù field đã nằm trong cache", () => {
    const field = "Kế hoạch Lộ trình quý";
    for (let round = 0; round < 3; round += 1) {
      expect(matchesQuery("lo trinh", field)).toBe(true);
      expect(matchesQuery("xyz", field)).toBe(false);
    }
  });

  it("cache là LRU: mục vừa dùng lại không bị đẩy trước mục cũ hơn (T129 M2)", () => {
    const hot = "Mục được dùng đi dùng lại";
    matchesQuery("x", hot);
    for (let index = 0; index < MATCH_CACHE_MAX_ENTRIES * 2; index += 1) {
      matchesQuery("x", `Mục lạnh số ${index}`);
      matchesQuery("x", hot);
    }
    expect(matchCacheHas(hot)).toBe(true);
    expect(matchCacheHas("Mục lạnh số 0")).toBe(false);
  });

  it("khoá cache đã trim: biến thể khoảng trắng dùng chung một mục (T129 L3)", () => {
    const before = matchCacheSize();
    matchesQuery("x", "  Trim chung khoá A  ");
    matchesQuery("x", "Trim chung khoá A");
    matchesQuery("x", "\tTrim chung khoá A\n");
    expect(matchCacheSize() - before).toBeLessThanOrEqual(1);
    expect(matchCacheHas("Trim chung khoá A")).toBe(true);
  });

  // Chỉ chứng minh trần số mục (size đúng bằng trần sau khi nạp gấp đôi), KHÔNG chứng minh thứ tự
  // đẩy mục cũ: kết quả khớp luôn được tính lại nên không dò được mục nào bị bỏ nếu không export thêm.
  it("số mục không bao giờ vượt trần", () => {
    for (let index = 0; index < MATCH_CACHE_MAX_ENTRIES * 2; index += 1) {
      matchesQuery("x", `Công việc số ${index}`);
      expect(matchCacheSize()).toBeLessThanOrEqual(MATCH_CACHE_MAX_ENTRIES);
    }
    expect(matchCacheSize()).toBe(MATCH_CACHE_MAX_ENTRIES);
    expect(matchesQuery("cong viec so 0", "Công việc số 0")).toBe(true);
  });

  // Trần tổng ký tự (4_000_000, không export): 900 field × 5000 ký tự = 4,5·10⁶ > trần trong khi
  // 900 mục < MATCH_CACHE_MAX_ENTRIES, nên chỉ nhánh trần ký tự mới có thể đẩy mục ra (còn ≤ 800).
  it("tổng ký tự vượt trần thì cache bỏ bớt mục dù chưa chạm trần số mục", () => {
    const fieldCount = 900;
    expect(fieldCount).toBeLessThan(MATCH_CACHE_MAX_ENTRIES);
    for (let index = 0; index < fieldCount; index += 1) {
      const tail = ` ZQCHARCAP${index}`;
      const field = `Lộ trình ${"a".repeat(MATCH_CACHE_MAX_FIELD_LENGTH - "Lộ trình ".length - tail.length)}${tail}`;
      expect(field.length).toBe(MATCH_CACHE_MAX_FIELD_LENGTH);
      expect(matchesQuery(`zqcharcap${index}`, field)).toBe(true);
      expect(matchesQuery("zqcharcap-khong-co", field)).toBe(false);
    }
    expect(matchCacheSize()).toBeLessThan(fieldCount);
    expect(matchCacheSize()).toBeLessThanOrEqual(800);
  });

  it("chuỗi quá dài vẫn khớp đúng nhưng không bị giữ lại", () => {
    const before = matchCacheSize();
    const long = `${"Lộ trình ".repeat(Math.ceil(MATCH_CACHE_MAX_FIELD_LENGTH / 9) + 1)}cuối`;
    expect(long.length).toBeGreaterThan(MATCH_CACHE_MAX_FIELD_LENGTH);
    expect(matchesQuery("lo trinh cuoi", long)).toBe(true);
    expect(matchCacheSize()).toBe(before);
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

// `searchEntries` nhớ bản đã chuẩn hoá của mỗi entry trong một `WeakMap` theo chính object entry
// (bên gọi `useMemo` mảng entries nên qua các lần gõ vẫn là cùng object). Khoá là object → bản ghi
// tự biến mất cùng entry, cache không bao giờ phình. Các test dưới giữ cho bộ nhớ đó không bao giờ
// trả nhầm giữa hai từ khoá hay giữ lại nội dung cũ.
describe("searchEntries · nhớ bản chuẩn hoá giữa các lần gõ", () => {
  it("cùng một mảng entries, nhiều từ khoá khác nhau → mỗi lần vẫn đúng", () => {
    const entries = [
      entry({ id: "t1", title: "Họp tuần", subtitle: "chuẩn bị tài liệu" }),
      entry({ id: "t2", title: "Ra mắt sản phẩm", subtitle: "cần họp trước" }),
      entry({ id: "p1", title: "Dự án HỌP nội bộ", group: "project" }),
    ];
    // Gõ dần từng ký tự rồi xoá bớt: cùng object entries đi qua nhiều từ khoá liên tiếp.
    expect(idsOf(searchEntries("h", entries), "task")).toEqual(["t1", "t2"]);
    expect(idsOf(searchEntries("họp", entries), "task")).toEqual(["t1", "t2"]);
    expect(idsOf(searchEntries("họp", entries), "project")).toEqual(["p1"]);
    expect(idsOf(searchEntries("ra", entries), "task")).toEqual(["t2"]);
    expect(idsOf(searchEntries("tài liệu", entries), "task")).toEqual(["t1"]);
    expect(idsOf(searchEntries("xyz", entries), "task")).toEqual([]);
    // Quay lại từ khoá đã gõ trước đó phải ra đúng kết quả cũ, không phải kết quả của lần giữa.
    expect(idsOf(searchEntries("họp", entries), "task")).toEqual(["t1", "t2"]);
  });

  it("gọi lại với cùng từ khoá và cùng mảng → kết quả y nguyên", () => {
    const entries = [
      entry({ id: "t1", title: "Họp tuần" }),
      entry({ id: "t2", title: "Chuẩn bị họp" }),
    ];
    const first = searchEntries("họp", entries);
    expect(searchEntries("họp", entries)).toEqual(first);
    expect(searchEntries("họp", [...entries])).toEqual(first);
  });

  it("đổi nội dung bằng object mới → kết quả cập nhật theo", () => {
    const stale = entry({ id: "t1", title: "Họp tuần" });
    expect(idsOf(searchEntries("ra mắt", [stale]), "task")).toEqual([]);
    const fresh = entry({ id: "t1", title: "Ra mắt sản phẩm" });
    expect(idsOf(searchEntries("ra mắt", [fresh]), "task")).toEqual(["t1"]);
    expect(idsOf(searchEntries("họp", [fresh]), "task")).toEqual([]);
    // Object cũ vẫn khớp từ khoá cũ: hai bản ghi rời nhau, không ghi đè lẫn nhau.
    expect(idsOf(searchEntries("họp", [stale]), "task")).toEqual(["t1"]);
  });

  it("entry có title / subtitle undefined, null hoặc không phải chuỗi: gọi nhiều lần vẫn không ném", () => {
    const entries = [
      { group: "task", id: "t1", title: undefined, target: { kind: "none", reason: "x" } },
      { group: "task", id: "t2", title: null, subtitle: null, target: { kind: "none", reason: "x" } },
      { group: "task", id: "t3", title: 42, subtitle: {}, target: { kind: "none", reason: "x" } },
      { group: "task", id: "t4", title: "Họp", subtitle: 7, target: { kind: "none", reason: "x" } },
    ] as unknown as SearchEntry[];
    for (const query of ["h", "họp", "42", "7"]) {
      expect(() => searchEntries(query, entries)).not.toThrow();
    }
    expect(idsOf(searchEntries("họp", entries), "task")).toEqual(["t4"]);
    expect(idsOf(searchEntries("42", entries), "task")).toEqual([]);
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

describe("bỏ dấu và xếp hạng đúng dấu (T129)", () => {
  it("L4: dấu kết hợp ngoài U+0300–U+036F sau chữ Latin cũng bị bỏ", () => {
    // U+1DC4 (Combining Macron-Acute) và U+20D0 (Combining Left Harpoon Above) sau chữ Latin.
    expect(normalizeSearchText("a\u1dc4")).toBe("a");
    expect(normalizeSearchText("e\u20d0")).toBe("e");
    // Chữ không phải Latin giữ nguyên dấu (й không thành и; kết quả ở dạng NFD).
    expect(normalizeSearchText("й")).toBe("й".normalize("NFD"));
    expect(normalizeSearchText("й")).not.toBe("и");
  });

  it("R7: cùng mức khớp, khớp đúng dấu xếp trước khớp không dấu (dù tên dài hơn / sau theo chữ cái)", () => {
    const entries = [
      entry({ id: "a", title: "Hop đồng cũ" }),
      entry({ id: "b", title: "Họp tuần" }),
      entry({ id: "c", title: "Hợp tác" }),
    ];

    const typedAccent = searchEntries("họp", entries)[0].items.map((item) => item.id);
    expect(typedAccent[0]).toBe("b");

    const typedPlain = searchEntries("hop", entries)[0].items.map((item) => item.id);
    expect(typedPlain[0]).toBe("a");
    expect(typedPlain.sort()).toEqual(["a", "b", "c"]);
  });

  it("R7: mức khớp vẫn thắng độ khớp dấu (đầu tên không dấu trước giữa tên đúng dấu)", () => {
    const entries = [
      entry({ id: "mid", title: "Buổi họp" }),
      entry({ id: "start", title: "Hop nhóm" }),
    ];
    expect(searchEntries("họp", entries)[0].items.map((item) => item.id)).toEqual(["start", "mid"]);
  });
});
