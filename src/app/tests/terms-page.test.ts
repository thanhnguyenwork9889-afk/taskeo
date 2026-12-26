import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { metadata } from "../terms/page";

const readSource = (relative: string) => readFileSync(path.resolve(import.meta.dirname, relative), "utf8");
const TERMS_SOURCE = readSource("../../modules/legal/views/terms-of-service.tsx");
const PARTS_SOURCE = readSource("../../modules/legal/views/legal-parts.tsx");
const PAGE_SOURCE = readSource("../terms/page.tsx");

describe("trang /terms", () => {
  it("khai tiêu đề để root layout ghép tên app", () => {
    expect(metadata.title).toBe("Điều khoản sử dụng");
  });

  // Trang phải prerender tĩnh ở mọi chế độ đăng nhập.
  it.each(['"use client"', "cookies(", "headers(", "Date.now", "new Date", "@/core/auth", "getAuthMode"])(
    "nội dung không dùng %s",
    (forbidden) => {
      expect(TERMS_SOURCE).not.toContain(forbidden);
      expect(PARTS_SOURCE).not.toContain(forbidden);
      expect(PAGE_SOURCE).not.toContain(forbidden);
    },
  );
});
