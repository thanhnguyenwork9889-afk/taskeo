import { describe, expect, it } from "vitest";
import { DOCS_LIBRARY_LABEL, PAGE_TITLE } from "../labels";
import { isNavActive, NAV_ITEMS } from "../navigation";

const item = (href: string) => {
  const found = NAV_ITEMS.find((nav) => nav.href === href);
  if (!found) throw new Error(`Không có mục ${href}`);
  return found;
};

describe("NAV_ITEMS", () => {
  it("đúng 4 mục theo thứ tự", () => {
    expect(NAV_ITEMS.map((nav) => [nav.label, nav.href])).toEqual([
      ["Hôm nay", "/"],
      ["Công việc", "/tasks"],
      ["Lịch", "/calendar"],
      ["Tài liệu", "/docs"],
    ]);
  });

  it("nhãn lấy từ labels.ts", () => {
    expect(item("/").label).toBe(PAGE_TITLE.overview);
    expect(item("/docs").label).toBe(DOCS_LIBRARY_LABEL);
  });
});

describe("isNavActive", () => {
  it("chỉ so pathname: /docs?type=sheet vẫn sáng Tài liệu", () => {
    // `?type=` không nằm trong pathname nên trang đã lọc vẫn là /docs.
    expect(isNavActive(item("/docs"), "/docs")).toBe(true);
  });

  it("chỉ sáng mục đúng trang", () => {
    expect(NAV_ITEMS.filter((nav) => isNavActive(nav, "/tasks"))).toEqual([item("/tasks")]);
    expect(NAV_ITEMS.filter((nav) => isNavActive(nav, "/spaces/s1"))).toEqual([]);
  });
});
