import { describe, expect, it } from "vitest";
import { hrefFromInput } from "../links";

describe("hrefFromInput", () => {
  it.each([
    ["vidu.com/a", "https://vidu.com/a"],
    ["localhost:3000/a", "https://localhost:3000/a"],
    [" http://a.vn ", "http://a.vn"],
    ["ten@vidu.com", "mailto:ten@vidu.com"],
    ["mailto:ten@vidu.com", "mailto:ten@vidu.com"],
    ["tel:+84123", "tel:+84123"],
    ["tel:0909123456", "tel:0909123456"],
  ])("%s → %s", (input, expected) => expect(hrefFromInput(input)).toBe(expected));

  it.each(["", "  ", "hai chữ", "javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,x", "file:///c:/a", "user:pw@vidu.com"])("từ chối %j", (input) =>
    expect(hrefFromInput(input)).toBeNull(),
  );
});
