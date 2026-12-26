import { describe, expect, it } from "vitest";
import { CODE_PATTERN, errorCodeOf, matching, NAME_PATTERN } from "../error-fields";

const SECRET = "bi-mat@example.com";

describe("matching", () => {
  it.each(["TypeError", "PrismaClientKnownRequestError", "a_b.c$1", "A".repeat(64)])("giữ name %s", (name) => {
    expect(matching(name, NAME_PATTERN)).toBe(name);
  });

  it.each(["", `Loi ${SECRET}`, "A".repeat(65), 42, null, undefined])("bỏ name %s", (name) => {
    expect(matching(name, NAME_PATTERN)).toBeUndefined();
  });

  it.each(["P2002", "ECONNREFUSED", "23505", "A".repeat(32)])("giữ code %s", (code) => {
    expect(matching(code, CODE_PATTERN)).toBe(code);
  });

  it.each(["", "a.b", `P2002 ${SECRET}`, "A".repeat(33), 23505])("bỏ code %s", (code) => {
    expect(matching(code, CODE_PATTERN)).toBeUndefined();
  });
});

describe("errorCodeOf", () => {
  it("lấy code", () => {
    expect(errorCodeOf({ code: "P2002" })).toBe("P2002");
  });

  it("không có code thì lấy errorCode (PrismaClientInitializationError)", () => {
    expect(errorCodeOf(Object.assign(new Error("x"), { errorCode: "P1001" }))).toBe("P1001");
  });

  it("code được ưu tiên hơn errorCode", () => {
    expect(errorCodeOf({ code: "P2002", errorCode: "P1001" })).toBe("P2002");
  });

  it("code không hợp lệ thì dùng errorCode", () => {
    expect(errorCodeOf({ code: 23505, errorCode: "P1001" })).toBe("P1001");
  });

  it.each([{}, { code: `x ${SECRET}` }, { errorCode: 1001 }, null, undefined, "P2002", 42])(
    "%j → undefined",
    (value) => {
      expect(errorCodeOf(value)).toBeUndefined();
    },
  );
});
