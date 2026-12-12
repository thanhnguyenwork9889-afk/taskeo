import { describe, expect, it } from "vitest";
import { summarizeAuthError, summarizeError } from "./error-summary";

const SECRET = "bi-mat@example.com";

/** Frame thật của V8 luôn có `:dòng:cột` ở cuối. */
const FRAME = /^\s*at .+:\d+:\d+\)?$/;

function expectNoSecret(value: unknown): void {
  expect(JSON.stringify(value)).not.toContain(SECRET);
  expect(JSON.stringify(value)).not.toContain("secret:1:1");
}

describe("summarizeError: name / code", () => {
  it("giữ name và frame, không giữ message", () => {
    const error = new TypeError(`hong: ${SECRET}`);
    const summary = summarizeError(error);
    expect(summary.name).toBe("TypeError");
    expect(summary.frames.length).toBeGreaterThan(0);
    for (const frame of summary.frames) expect(frame).toMatch(FRAME);
    expectNoSecret(summary);
    expect(summary).not.toHaveProperty("code");
  });

  it.each(["P2002", "ECONNREFUSED", "23505"])("giữ code %s", (code) => {
    const error = Object.assign(new Error("x"), { code });
    expect(summarizeError(error).code).toBe(code);
  });

  it.each([
    ["số", 23505],
    ["ký tự lạ", `P2002 ${SECRET}`],
    ["quá dài", "A".repeat(33)],
    ["rỗng", ""],
  ])("bỏ code dạng %s", (_label, code) => {
    const error = Object.assign(new Error("x"), { code });
    expect(summarizeError(error)).not.toHaveProperty("code");
  });

  it.each([`Loi ${SECRET}`, "A".repeat(65), "", 42])("name lạ %s → Error", (name) => {
    const error = new Error("x");
    Object.defineProperty(error, "name", { value: name });
    expect(summarizeError(error).name).toBe("Error");
  });

  it("không lấy meta, cause hay thuộc tính khác", () => {
    const error = Object.assign(new Error("x", { cause: new Error(SECRET) }), {
      meta: { target: SECRET },
    });
    const summary = summarizeError(error);
    expect(Object.keys(summary).sort()).toEqual(["frames", "name"]);
    expectNoSecret(summary);
  });

  it("không sửa lỗi gốc", () => {
    const error = new Error(SECRET);
    const before = error.stack;
    summarizeError(error);
    expect(error.message).toBe(SECRET);
    expect(error.stack).toBe(before);
  });
});

describe("summarizeError: frames", () => {
  it("message nhiều dòng có dòng `at` giả không lọt vào frames", () => {
    const error = new Error(`Invalid invocation:\n${SECRET}\n    at x (secret:1:1)\n    at y (secret:1:1)`);
    const summary = summarizeError(error);
    expect(summary.frames.length).toBeGreaterThan(0);
    expectNoSecret(summary);
  });

  it("chỉ lấy dòng dạng `at …:dòng:cột` nằm sau message", () => {
    const error = new Error("m");
    error.stack = `Error: m\n    at a (file.ts:1:2)\n    ${SECRET}\n    at async file.ts:3:4\n    at <anonymous>`;
    expect(summarizeError(error).frames).toEqual(["    at a (file.ts:1:2)", "    at async file.ts:3:4"]);
  });

  it("name đặt sau super() (kiểu Prisma) vẫn tách được frame", () => {
    const error = new Error(`dong 1\n${SECRET}`);
    error.stack = `Error: ${error.message}\n    at a (file.ts:1:2)`;
    error.name = "PrismaClientValidationError";
    expect(summarizeError(error)).toEqual({
      name: "PrismaClientValidationError",
      frames: ["    at a (file.ts:1:2)"],
    });
  });

  it("message không nằm trong stack (đổi sau khi tạo) → frames rỗng", () => {
    const error = new Error(`${SECRET}\n    at x (secret:1:1)`);
    expect(error.stack).toContain(SECRET);
    error.message = "khac";
    const summary = summarizeError(error);
    expect(summary.frames).toEqual([]);
    expectNoSecret(summary);
  });

  it.each([
    ["đoạn trước nhiều dòng", `Error: ${SECRET}\n    at x (secret:1:1)\nZZZ\n    at a (file.ts:1:2)`],
    ["đoạn trước không kết thúc bằng ': '", `${SECRET} at x (secret:1:1) ZZZ\n    at a (file.ts:1:2)`],
  ])("message khớp sai chỗ (%s) → frames rỗng", (_label, stack) => {
    const error = new Error("ZZZ");
    error.stack = stack;
    expect(summarizeError(error).frames).toEqual([]);
  });

  it("message rỗng → bỏ dòng tiêu đề, lấy các dòng sau", () => {
    const error = new Error();
    error.stack = "Error\n    at a (file.ts:1:2)\n    at b (file.ts:3:4)";
    expect(summarizeError(error).frames).toEqual(["    at a (file.ts:1:2)", "    at b (file.ts:3:4)"]);
  });

  it("message rỗng không lấy dòng tiêu đề dù nó có dạng frame", () => {
    const error = new Error();
    error.stack = "    at x (secret:1:1)\n    at a (file.ts:1:2)";
    expect(summarizeError(error).frames).toEqual(["    at a (file.ts:1:2)"]);
  });

  it("stack undefined → frames rỗng", () => {
    const error = new Error("x");
    error.stack = undefined;
    expect(summarizeError(error)).toEqual({ name: "Error", frames: [] });
  });
});

describe("summarizeError: giá trị không phải Error", () => {
  it.each([
    ["string", SECRET],
    ["object", null],
    ["object", { message: SECRET, name: SECRET, code: "P2002" }],
    ["undefined", undefined],
  ])("chỉ còn typeof %s", (type, value) => {
    expect(summarizeError(value)).toEqual({ name: "NonError", type, frames: [] });
  });
});

describe("summarizeAuthError", () => {
  /** Dựng tay đúng dạng AuthError của Auth.js, không import thư viện. */
  function authError(type: unknown, cause?: unknown): Error {
    const error = new Error(`auth ${SECRET}`, cause === undefined ? undefined : { cause });
    return Object.assign(error, { type });
  }

  it("lấy type và tóm tắt cause.err", () => {
    const original = Object.assign(new TypeError(`adapter ${SECRET}`), { code: "P2002" });
    const summary = summarizeAuthError(authError("EventError", { err: original, email: SECRET }));
    expect(summary).toEqual({
      type: "EventError",
      cause: { name: "TypeError", code: "P2002", frames: summarizeError(original).frames },
    });
    expectNoSecret(summary);
  });

  it("cause.err là AuthError → ghi thêm cause.type", () => {
    const inner = authError("AdapterError");
    expect(summarizeAuthError(authError("EventError", { err: inner })).cause?.type).toBe("AdapterError");
  });

  it("cause.err có type lạ → không có cause.type", () => {
    const inner = authError(`x ${SECRET}`);
    const summary = summarizeAuthError(authError("EventError", { err: inner }));
    expect(summary.cause).not.toHaveProperty("type");
    expectNoSecret(summary);
  });

  it.each([
    ["không có cause", undefined],
    ["cause không có err", { email: SECRET }],
    ["cause.err không phải Error", { err: SECRET }],
    ["cause là chuỗi", SECRET],
  ])("%s → chỉ { type }", (_label, cause) => {
    expect(summarizeAuthError(authError("MissingSecret", cause))).toEqual({ type: "MissingSecret" });
  });

  it.each([undefined, `x ${SECRET}`, 42])("type %s không hợp lệ → dùng name đã lọc", (type) => {
    const error = authError(type);
    error.name = "TypeError";
    expect(summarizeAuthError(error)).toEqual({ type: "TypeError" });
  });
});
