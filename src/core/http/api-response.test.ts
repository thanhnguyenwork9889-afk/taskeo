import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  duplicateQueryKeyMessage,
  fail,
  failWithCode,
  handleUnexpected,
  isValidRouteId,
  ok,
  readJson,
  unauthorized,
  unavailable,
  validationError,
} from "./api-response";
import { reportServerError } from "../monitoring/report-server-error";

vi.mock("../monitoring/report-server-error", () => ({ reportServerError: vi.fn() }));

beforeEach(() => {
  vi.restoreAllMocks();
  vi.mocked(reportServerError).mockReset();
});

describe("ok / fail", () => {
  it("ok mặc định 200 với { data, error: null }", async () => {
    const response = ok({ a: 1 });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { a: 1 }, error: null });
  });

  it("ok nhận status tuỳ chọn", () => {
    expect(ok({}, 201).status).toBe(201);
  });

  it("fail trả { data: null, error: { message } } và chỉ thêm details khi có", async () => {
    expect(await fail(404, "Không tìm thấy").json()).toEqual({ data: null, error: { message: "Không tìm thấy" } });
    expect(await fail(400, "x", { a: 1 }).json()).toEqual({ data: null, error: { message: "x", details: { a: 1 } } });
  });

  it("fail không có code (tương thích ngược)", async () => {
    expect((await fail(400, "x").json()).error).not.toHaveProperty("code");
  });

  it("failWithCode trả { data: null, error: { message, code } }", async () => {
    const response = failWithCode(403, "Chưa kết nối", "drive_not_connected");
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Chưa kết nối", code: "drive_not_connected" },
    });
  });

  it("unauthorized / unavailable trả 401 / 503", () => {
    expect(unauthorized().status).toBe(401);
    expect(unavailable().status).toBe(503);
  });
});

describe("readJson", () => {
  const JSON_HEADERS = { "content-type": "application/json" };
  const UNSUPPORTED = {
    data: null,
    error: {
      message: "Dữ liệu gửi lên phải có Content-Type: application/json",
      code: "unsupported_media_type",
    },
  };

  it("đọc body JSON hợp lệ", async () => {
    const result = await readJson(new Request("http://x", { method: "POST", headers: JSON_HEADERS, body: '{"a":1}' }));
    expect(result).toEqual({ ok: true, value: { a: 1 } });
  });

  it.each(["application/json; charset=utf-8", "Application/JSON"])("chấp nhận Content-Type %s", async (type) => {
    const result = await readJson(
      new Request("http://x", { method: "POST", headers: { "content-type": type }, body: '{"a":1}' }),
    );
    expect(result).toEqual({ ok: true, value: { a: 1 } });
  });

  it("trả 400 khi JSON hỏng hoặc rỗng", async () => {
    for (const body of ["{", ""]) {
      const result = await readJson(new Request("http://x", { method: "POST", headers: JSON_HEADERS, body }));
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.response.status).toBe(400);
        expect((await result.response.json()).error.message).toBe("Dữ liệu gửi lên không phải JSON hợp lệ");
      }
    }
  });

  it.each([
    ["text/plain", "text/plain;charset=UTF-8"],
    ["form urlencoded", "application/x-www-form-urlencoded"],
    ["multipart", "multipart/form-data; boundary=abc"],
  ])("trả 415 và không đọc body khi Content-Type là %s", async (_label, type) => {
    const request = new Request("http://x", { method: "POST", headers: { "content-type": type }, body: '{"a":1}' });
    const result = await readJson(request);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(415);
      expect(await result.response.json()).toEqual(UNSUPPORTED);
    }
    expect(request.bodyUsed).toBe(false);
  });

  it("trả 415 khi vắng Content-Type", async () => {
    const request = new Request("http://x", { method: "POST" });
    expect(request.headers.get("content-type")).toBeNull();
    const result = await readJson(request);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(415);
      expect(await result.response.json()).toEqual(UNSUPPORTED);
    }
    expect(request.bodyUsed).toBe(false);
  });

  it("body chuỗi không header tự mang text/plain → 415", async () => {
    const request = new Request("http://x", { method: "POST", body: '{"a":1}' });
    const result = await readJson(request);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(415);
    expect(request.bodyUsed).toBe(false);
  });
});

describe("validationError", () => {
  it("trả 400 với details = z.flattenError", async () => {
    const parsed = z.strictObject({ name: z.string().min(1) }).safeParse({ name: "", extra: 1 });
    if (parsed.success) throw new Error("phải lỗi");
    const body = await validationError(parsed.error).json();
    expect(body.error.details).toEqual(z.flattenError(parsed.error));
  });
});

describe("handleUnexpected", () => {
  const SECRET = "Tiêu đề bí mật của nguoi-dung@example.com";

  /** Mọi thứ đã đưa cho console.error, kể cả thuộc tính không liệt kê của Error. */
  function logged(calls: unknown[][]): string {
    return calls
      .flat()
      .map((arg) => (arg instanceof Error ? `${arg.message}\n${arg.stack}` : JSON.stringify(arg)))
      .join("\n");
  }

  it("log route + name + code + frame, không có message; trả 500 chung", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = Object.assign(new TypeError(`Invalid invocation:\n${SECRET}\n    at ${SECRET} (secret:1:1)`), {
      code: "P2002",
      meta: { target: SECRET },
    });

    const response = handleUnexpected(error, "GET /api/spaces");

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      data: null,
      error: { message: "Đã có lỗi xảy ra, vui lòng thử lại sau" },
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith("GET /api/spaces", {
      name: "TypeError",
      code: "P2002",
      frames: expect.arrayContaining([expect.stringMatching(/^\s*at .+:\d+:\d+\)?$/)]),
    });
    expect(logged(spy.mock.calls)).not.toContain(SECRET);
    expect(logged(spy.mock.calls)).not.toContain("secret:1:1");
  });

  it("không in nội dung giá trị ném không phải Error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = handleUnexpected(SECRET, "ctx");

    expect(response.status).toBe(500);
    expect(spy).toHaveBeenCalledWith("ctx", { name: "NonError", type: "string", frames: [] });
    expect(logged(spy.mock.calls)).not.toContain(SECRET);
  });

  it("gửi lỗi đúng một lần kèm ngữ cảnh", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = new TypeError(SECRET);

    handleUnexpected(error, "GET /api/spaces");

    expect(reportServerError).toHaveBeenCalledTimes(1);
    expect(reportServerError).toHaveBeenCalledWith(error, "GET /api/spaces");
  });
});

describe("isValidRouteId", () => {
  it("nhận id 1–64 ký tự", () => {
    expect(isValidRouteId("a")).toBe(true);
    expect(isValidRouteId("clx0abc123")).toBe(true);
    expect(isValidRouteId("x".repeat(64))).toBe(true);
  });

  it("từ chối id rỗng hoặc dài hơn 64 ký tự", () => {
    expect(isValidRouteId("")).toBe(false);
    expect(isValidRouteId("x".repeat(65))).toBe(false);
  });

  it("từ chối id có ký tự NUL (Postgres không so được → 500)", () => {
    expect(isValidRouteId("a\u0000b")).toBe(false);
  });
});

describe("duplicateQueryKeyMessage", () => {
  it("nêu tên key bị gửi lặp", () => {
    expect(duplicateQueryKeyMessage("limit")).toBe('Tham số "limit" chỉ được gửi một lần');
  });
});
