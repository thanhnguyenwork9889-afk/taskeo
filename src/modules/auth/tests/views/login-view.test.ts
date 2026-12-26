import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const LOGIN_SOURCE = readFileSync(path.resolve(import.meta.dirname, "../../views/login-view.tsx"), "utf8");

describe("trang /login", () => {
  it("có liên kết tới chính sách bảo mật", () => {
    expect(LOGIN_SOURCE).toContain('href="/privacy"');
    expect(LOGIN_SOURCE).toContain("Chính sách bảo mật");
  });

  it("có liên kết tới điều khoản sử dụng", () => {
    expect(LOGIN_SOURCE).toContain('href="/terms"');
    expect(LOGIN_SOURCE).toContain("Điều khoản sử dụng");
  });
});
