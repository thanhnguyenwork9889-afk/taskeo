import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GOOGLE_SCOPES } from "@/core/google/scopes";
import { metadata } from "./page";

const readSource = (relative: string) => readFileSync(path.resolve(import.meta.dirname, relative), "utf8");
const POLICY_SOURCE = readSource("../../modules/legal/views/privacy-policy.tsx");
const PARTS_SOURCE = readSource("../../modules/legal/views/legal-parts.tsx");
const PAGE_SOURCE = readSource("./page.tsx");

describe("trang /privacy", () => {
  it("khai tiêu đề để root layout ghép tên app", () => {
    expect(metadata.title).toBe("Chính sách bảo mật");
  });

  // Trang phải prerender tĩnh ở mọi chế độ đăng nhập.
  it.each(['"use client"', "cookies(", "headers(", "Date.now", "new Date", "@/core/auth", "getAuthMode"])(
    "nội dung không dùng %s",
    (forbidden) => {
      expect(POLICY_SOURCE).not.toContain(forbidden);
      expect(PARTS_SOURCE).not.toContain(forbidden);
      expect(PAGE_SOURCE).not.toContain(forbidden);
    },
  );

  // Trang viết scope dạng literal, không import phần server của core/; test này giữ cho hai bên khớp nhau.
  it.each(Object.values(GOOGLE_SCOPES))("nêu scope đang khai trong scopes.ts: %s", (scope) => {
    expect(POLICY_SOURCE).toContain(scope.slice(scope.lastIndexOf("/") + 1));
  });
});
