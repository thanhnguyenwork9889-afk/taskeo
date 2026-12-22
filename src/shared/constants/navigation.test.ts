import { describe, expect, it } from "vitest";
import { DOCS_LIBRARY_LABEL } from "./labels";
import { isNavActive, NAV_ITEMS } from "./navigation";

const item = (href: string) => {
  const found = NAV_ITEMS.find((nav) => nav.href === href);
  if (!found) throw new Error(`Không có mục ${href}`);
  return found;
};

describe("NAV_ITEMS", () => {
  it("mục không lọc của /docs dùng nhãn trong labels.ts (T074)", () => {
    expect(item("/docs").label).toBe(DOCS_LIBRARY_LABEL);
  });
});

describe("isNavActive", () => {
  it("/docs không lọc → chỉ mục Kho lưu trữ sáng", () => {
    expect(isNavActive(item("/docs"), "/docs", null)).toBe(true);
    expect(isNavActive(item("/docs?type=doc"), "/docs", null)).toBe(false);
  });

  it.each(["doc", "sheet", "slide"])("/docs?type=%s → chỉ mục loại đó sáng", (type) => {
    expect(isNavActive(item(`/docs?type=${type}`), "/docs", type)).toBe(true);
    expect(isNavActive(item("/docs"), "/docs", type)).toBe(false);
  });

  it("trang khác /docs không sáng mục /docs", () => {
    expect(isNavActive(item("/docs"), "/tasks", null)).toBe(false);
    expect(isNavActive(item("/tasks"), "/tasks", null)).toBe(true);
  });
});
