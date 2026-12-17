import { describe, expect, it, vi } from "vitest";

vi.mock("@/core/db", () => ({ prisma: {} }));

import { TokenDecryptError } from "@/core/crypto";
import { GoogleNotConnectedError } from "./client";
import {
  classifyDriveError,
  driveErrorLogFields,
  driveErrorReason,
  isDriveFileUnavailable,
  isDriveRateLimitReason,
  isInvalidGrantError,
  isRequestAbortedError,
  isSilentDriveError,
} from "./drive-errors";
import { RequestAbortedError } from "./deadline";
import { GoogleScopeMissingError } from "./granted-scopes";
import { GOOGLE_SCOPES } from "./scopes";

const GAXIOS_SYMBOL = Symbol.for("gaxios-gaxios-error");
const SECRETS = ["ya29.SECRET", "SECRET-IN-MESSAGE", "access_token=SECRET", "1//refresh-SECRET"];

/** Lỗi giống GaxiosError: name "Error", có config chứa token, response, status. */
function gaxiosLike(opts: { status?: unknown; symbol?: boolean; code?: unknown } = {}) {
  const err = new Error("Request failed SECRET-IN-MESSAGE ya29.SECRET") as Error & Record<PropertyKey, unknown>;
  err.config = {
    url: "https://www.googleapis.com/drive/v3/files?access_token=SECRET",
    headers: { Authorization: "Bearer ya29.SECRET" },
    data: { refresh_token: "1//refresh-SECRET" },
  };
  err.response = { status: opts.status, data: { error: "SECRET-IN-MESSAGE" }, config: err.config };
  if ("status" in opts) err.status = opts.status;
  if (opts.symbol) err[GAXIOS_SYMBOL] = "8.3.3";
  if ("code" in opts) err.code = opts.code;
  return err;
}

function expectNoSecrets(value: unknown) {
  const text = JSON.stringify(value);
  for (const s of SECRETS) expect(text).not.toContain(s);
  expect(text).not.toContain("googleapis.com");
  expect(text).not.toContain("Bearer");
}

describe("classifyDriveError", () => {
  it("GoogleNotConnectedError thật → not_connected", () => {
    expect(classifyDriveError(new GoogleNotConnectedError())).toEqual({
      kind: "not_connected",
      name: "GoogleNotConnectedError",
    });
  });

  it("GoogleScopeMissingError thật → scope_missing", () => {
    expect(classifyDriveError(new GoogleScopeMissingError(GOOGLE_SCOPES.drive))).toEqual({
      kind: "scope_missing",
      name: "GoogleScopeMissingError",
    });
  });

  it.each([403, 404, 500, 100, 599])("gaxios có symbol, status %i → google + status", (status) => {
    const result = classifyDriveError(gaxiosLike({ status, symbol: true }));
    expect(result).toEqual({ kind: "google", name: "GaxiosError", status });
    expectNoSecrets(result);
  });

  it("không có symbol nhưng có status số + config → google", () => {
    expect(classifyDriveError(gaxiosLike({ status: 403 }))).toEqual({
      kind: "google",
      name: "GaxiosError",
      status: 403,
    });
  });

  it("có symbol nhưng không có status (lỗi mạng) → google, không status", () => {
    const result = classifyDriveError(gaxiosLike({ symbol: true }));
    expect(result).toEqual({ kind: "google", name: "GaxiosError" });
    expect("status" in result).toBe(false);
  });

  it.each(["500", 9999, 99, 600, 403.5, Number.NaN, -1])("status lạ %s bị bỏ", (status) => {
    const result = classifyDriveError(gaxiosLike({ status, symbol: true }));
    expect(result).toEqual({ kind: "google", name: "GaxiosError" });
  });

  it("status chuỗi và không có symbol → không coi là gaxios", () => {
    expect(classifyDriveError(gaxiosLike({ status: "500" }))).toEqual({ kind: "unknown", name: "Error" });
  });

  it("gaxios có code TimeoutError → timeout", () => {
    const result = classifyDriveError(gaxiosLike({ symbol: true, code: "TimeoutError" }));
    expect(result).toEqual({ kind: "timeout", name: "TimeoutError" });
    expectNoSecrets(result);
  });

  it("gaxios có code AbortError → timeout", () => {
    expect(classifyDriveError(gaxiosLike({ symbol: true, code: "AbortError" }))).toEqual({
      kind: "timeout",
      name: "AbortError",
    });
  });

  it("DOMException TimeoutError / AbortError → timeout", () => {
    expect(classifyDriveError(new DOMException("timed out", "TimeoutError"))).toEqual({
      kind: "timeout",
      name: "TimeoutError",
    });
    expect(classifyDriveError(new DOMException("aborted", "AbortError"))).toEqual({
      kind: "timeout",
      name: "AbortError",
    });
  });

  it("Error có name TimeoutError → timeout", () => {
    const err = new Error("SECRET-IN-MESSAGE");
    err.name = "TimeoutError";
    expect(classifyDriveError(err)).toEqual({ kind: "timeout", name: "TimeoutError" });
  });

  it("Error thường → unknown với name", () => {
    expect(classifyDriveError(new TypeError("boom SECRET-IN-MESSAGE"))).toEqual({
      kind: "unknown",
      name: "TypeError",
    });
  });

  it("Error có name rỗng → UnknownError", () => {
    const err = new Error("x");
    err.name = "";
    expect(classifyDriveError(err)).toEqual({ kind: "unknown", name: "UnknownError" });
  });

  it.each([null, undefined, "ya29.SECRET", 42, { status: 500 }, { name: "GaxiosError", message: "ya29.SECRET" }])(
    "giá trị không phải Error %# → unknown",
    (value) => {
      const result = classifyDriveError(value);
      expect(result.kind).toBe("unknown");
      expect(result.name).toBe("UnknownError");
      expectNoSecrets(result);
    },
  );

  it("đối tượng có name GoogleNotConnectedError (khác realm) vẫn nhận diện theo name", () => {
    expect(classifyDriveError({ name: "GoogleNotConnectedError" }).kind).toBe("not_connected");
  });

  it("không đọc message / config / response (getter ném nếu bị đọc)", () => {
    const err = gaxiosLike({ status: 500, symbol: true });
    for (const key of ["message", "config", "response", "stack"]) {
      Object.defineProperty(err, key, {
        get() {
          throw new Error(`đọc ${key}`);
        },
      });
    }
    // config chỉ được kiểm tra bằng `in`, không đọc giá trị.
    expect(classifyDriveError(err)).toEqual({ kind: "google", name: "GaxiosError", status: 500 });
  });
});

describe("driveErrorLogFields", () => {
  it("google: error + status", () => {
    const fields = driveErrorLogFields(gaxiosLike({ status: 403, symbol: true }));
    expect(fields).toEqual({ error: "GaxiosError", status: 403 });
    expectNoSecrets(fields);
  });

  it("không có status → chỉ error", () => {
    const fields = driveErrorLogFields(new DOMException("t", "TimeoutError"));
    expect(fields).toEqual({ error: "TimeoutError" });
    expect("status" in fields).toBe(false);
  });

  it("chuỗi chứa token → UnknownError, không lộ token", () => {
    const fields = driveErrorLogFields("Bearer ya29.SECRET");
    expect(fields).toEqual({ error: "UnknownError" });
    expectNoSecrets(fields);
  });
});

describe("isSilentDriveError", () => {
  it("not_connected / scope_missing không log", () => {
    expect(isSilentDriveError("not_connected")).toBe(true);
    expect(isSilentDriveError("scope_missing")).toBe(true);
  });

  it("revoked (token bị thu hồi) được đối xử như chưa kết nối, không log lỗi", () => {
    expect(isSilentDriveError("revoked")).toBe(true);
  });

  it("các loại khác cần log", () => {
    expect(isSilentDriveError("timeout")).toBe(false);
    expect(isSilentDriveError("google")).toBe(false);
    expect(isSilentDriveError("unknown")).toBe(false);
    expect(isSilentDriveError("decrypt_failed")).toBe(false);
  });
});

/** Gaxios có symbol, status, và `reason` đặt ở `response.data.error.errors[0]` và/hoặc `errors[0]`. */
function gaxiosWithReason(opts: { responseReason?: unknown; topReason?: unknown; status?: number }) {
  const err = gaxiosLike({ status: opts.status ?? 403, symbol: true });
  if ("responseReason" in opts) {
    err.response = {
      status: opts.status ?? 403,
      data: { error: { message: "SECRET-IN-MESSAGE", errors: [{ reason: opts.responseReason, message: "ya29.SECRET" }] } },
    };
  }
  if ("topReason" in opts) err.errors = [{ reason: opts.topReason, message: "SECRET-IN-MESSAGE" }];
  return err;
}

describe("driveErrorReason", () => {
  it.each([
    "forbidden",
    "insufficientFilePermissions",
    "appNotAuthorizedToFile",
    "rateLimitExceeded",
    "userRateLimitExceeded",
    "dailyLimitExceeded",
    "quotaExceeded",
  ])("đọc reason %s từ response.data.error.errors[0]", (reason) => {
    expect(driveErrorReason(gaxiosWithReason({ responseReason: reason }))).toBe(reason);
  });

  it.each(["badRequest", "invalid", "invalidParameter", "required", "fieldNotWritable"])(
    "đọc reason 400 %s (chẩn đoán request sai)",
    (reason) => {
      expect(driveErrorReason(gaxiosWithReason({ responseReason: reason, status: 400 }))).toBe(reason);
    },
  );

  it("đọc reason từ error.errors[0] khi response không có", () => {
    expect(driveErrorReason(gaxiosWithReason({ topReason: "userRateLimitExceeded" }))).toBe("userRateLimitExceeded");
  });

  it("ưu tiên response.data.error.errors[0]", () => {
    expect(driveErrorReason(gaxiosWithReason({ responseReason: "forbidden", topReason: "rateLimitExceeded" }))).toBe(
      "forbidden",
    );
  });

  it("reason ngoài danh sách cố định → undefined (không đưa chuỗi lạ vào log)", () => {
    expect(driveErrorReason(gaxiosWithReason({ responseReason: "ya29.SECRET" }))).toBeUndefined();
    expect(driveErrorReason(gaxiosWithReason({ topReason: "notARealReason" }))).toBeUndefined();
  });

  it.each([
    ["không có errors", gaxiosLike({ status: 403, symbol: true })],
    ["reason không phải chuỗi", gaxiosWithReason({ responseReason: 42 })],
    ["errors rỗng", Object.assign(gaxiosLike({ status: 403, symbol: true }), { errors: [] })],
    ["errors không phải mảng", Object.assign(gaxiosLike({ status: 403, symbol: true }), { errors: "forbidden" })],
  ])("%s → undefined", (_label, err) => {
    expect(driveErrorReason(err)).toBeUndefined();
  });

  it("lỗi không phải gaxios → undefined dù có errors[0].reason", () => {
    const err = Object.assign(new Error("x"), { errors: [{ reason: "forbidden" }] });
    expect(driveErrorReason(err)).toBeUndefined();
    expect(driveErrorReason(null)).toBeUndefined();
    expect(driveErrorReason("forbidden")).toBeUndefined();
  });

  it("getter ném khi đọc response / errors → undefined, không ném", () => {
    const err = gaxiosLike({ status: 403, symbol: true });
    for (const key of ["response", "errors"]) {
      Object.defineProperty(err, key, {
        get() {
          throw new Error(`đọc ${key}`);
        },
      });
    }
    expect(driveErrorReason(err)).toBeUndefined();
  });

  it("không đọc message / config", () => {
    const err = gaxiosWithReason({ responseReason: "forbidden" });
    for (const key of ["message", "config"]) {
      Object.defineProperty(err, key, {
        get() {
          throw new Error(`đọc ${key}`);
        },
      });
    }
    expect(driveErrorReason(err)).toBe("forbidden");
  });
});

describe("isDriveRateLimitReason", () => {
  it.each(["rateLimitExceeded", "userRateLimitExceeded", "dailyLimitExceeded", "quotaExceeded", "sharingRateLimitExceeded"] as const)(
    "%s → true",
    (reason) => {
      expect(isDriveRateLimitReason(reason)).toBe(true);
    },
  );

  it.each(["forbidden", "insufficientFilePermissions", "appNotAuthorizedToFile", "invalid", "badRequest", undefined] as const)("%s → false", (reason) => {
    expect(isDriveRateLimitReason(reason)).toBe(false);
  });
});

describe("isDriveFileUnavailable", () => {
  it("404 → true", () => {
    expect(isDriveFileUnavailable(gaxiosLike({ status: 404, symbol: true }))).toBe(true);
  });

  it.each(["forbidden", "insufficientFilePermissions", "appNotAuthorizedToFile", "lạ"])("403 reason %s → true", (reason) => {
    expect(isDriveFileUnavailable(gaxiosWithReason({ responseReason: reason }))).toBe(true);
  });

  it("403 không có reason → true", () => {
    expect(isDriveFileUnavailable(gaxiosLike({ status: 403, symbol: true }))).toBe(true);
  });

  it.each(["rateLimitExceeded", "userRateLimitExceeded", "dailyLimitExceeded", "quotaExceeded", "sharingRateLimitExceeded"])(
    "403 rate limit %s → false",
    (reason) => {
      expect(isDriveFileUnavailable(gaxiosWithReason({ responseReason: reason }))).toBe(false);
    },
  );

  it.each([400, 401, 429, 500, 503])("gaxios %i → false", (status) => {
    expect(isDriveFileUnavailable(gaxiosLike({ status, symbol: true }))).toBe(false);
  });

  it("lỗi không phải gaxios có status 404 → false", () => {
    expect(isDriveFileUnavailable(Object.assign(new Error("x"), { status: 404 }))).toBe(false);
  });

  it.each([null, undefined, "404", {}, new GoogleNotConnectedError()])("giá trị khác %# → false, không ném", (value) => {
    expect(isDriveFileUnavailable(value)).toBe(false);
  });
});

/** Lỗi refresh token của google-auth-library: GaxiosError 400, body `{ error, error_description }`. */
function oauthError(opts: { status?: number; data?: unknown; symbol?: boolean } = {}) {
  const status = opts.status ?? 400;
  const err = gaxiosLike({ status, symbol: opts.symbol ?? true });
  err.response = {
    status,
    data: "data" in opts ? opts.data : { error: "invalid_grant", error_description: "Token has been expired or revoked. ya29.SECRET" },
    config: err.config,
  };
  return err;
}

describe("token bị thu hồi (invalid_grant)", () => {
  it("gaxios 400 + response.data.error = invalid_grant → revoked", () => {
    const err = oauthError();
    const info = classifyDriveError(err);
    expect(info).toEqual({ kind: "revoked", name: "InvalidGrant", status: 400 });
    expect(isInvalidGrantError(err)).toBe(true);
    expect(isSilentDriveError(info.kind)).toBe(true);
    expectNoSecrets(info);
  });

  it("nhận diện cả khi không có symbol (status số + config)", () => {
    expect(classifyDriveError(oauthError({ symbol: false })).kind).toBe("revoked");
  });

  it("log fields an toàn: InvalidGrant + 400", () => {
    const fields = driveErrorLogFields(oauthError());
    expect(fields).toEqual({ error: "InvalidGrant", status: 400 });
    expectNoSecrets(fields);
  });

  it.each([
    ["error khác", { error: "invalid_request" }],
    ["error là chuỗi bí mật", { error: "SECRET-IN-MESSAGE" }],
    ["data thiếu", undefined],
    ["data null", null],
    ["data là chuỗi", "invalid_grant"],
    ["error không phải chuỗi", { error: { message: "invalid_grant" } }],
    ["error là mảng", { error: ["invalid_grant"] }],
    ["chỉ error_description", { error_description: "invalid_grant" }],
  ])("400 với %s → google, không revoked", (_label, data) => {
    const err = oauthError({ data });
    expect(classifyDriveError(err)).toEqual({ kind: "google", name: "GaxiosError", status: 400 });
    expect(isInvalidGrantError(err)).toBe(false);
  });

  it.each([401, 403, 500])("gaxios %i dù body có invalid_grant → không revoked", (status) => {
    const err = oauthError({ status });
    expect(classifyDriveError(err)).toEqual({ kind: "google", name: "GaxiosError", status });
    expect(isInvalidGrantError(err)).toBe(false);
  });

  it.each([401, 403])("lỗi Drive API %i thông thường → không revoked", (status) => {
    const err = gaxiosWithReason({ responseReason: "forbidden", status });
    expect(classifyDriveError(err).kind).toBe("google");
    expect(isInvalidGrantError(err)).toBe(false);
  });

  it("đối tượng không phải gaxios có response.data.error = invalid_grant → không revoked", () => {
    const plain = { status: 400, response: { status: 400, data: { error: "invalid_grant" } } };
    expect(classifyDriveError(plain).kind).toBe("unknown");
    expect(isInvalidGrantError(plain)).toBe(false);
    const errObj = Object.assign(new Error("x"), { response: { data: { error: "invalid_grant" } } });
    expect(classifyDriveError(errObj).kind).toBe("unknown");
    expect(isInvalidGrantError(errObj)).toBe(false);
  });

  it("không đọc message / config / stack (getter ném nếu bị đọc)", () => {
    const err = oauthError();
    for (const key of ["message", "config", "stack"]) {
      Object.defineProperty(err, key, {
        get() {
          throw new Error(`đọc ${key}`);
        },
      });
    }
    expect(classifyDriveError(err)).toEqual({ kind: "revoked", name: "InvalidGrant", status: 400 });
    expect(isInvalidGrantError(err)).toBe(true);
  });

  it("không đọc headers / error_description của response", () => {
    const err = oauthError();
    const data = { error: "invalid_grant" };
    Object.defineProperty(data, "error_description", {
      get() {
        throw new Error("đọc error_description");
      },
    });
    const response = { status: 400, data };
    Object.defineProperty(response, "headers", {
      get() {
        throw new Error("đọc headers");
      },
    });
    err.response = response;
    expect(isInvalidGrantError(err)).toBe(true);
  });

  it("getter ném trên response → không ném, xếp vào google 400", () => {
    const err = oauthError();
    Object.defineProperty(err, "response", {
      get() {
        throw new Error("đọc response");
      },
    });
    expect(() => classifyDriveError(err)).not.toThrow();
    expect(classifyDriveError(err)).toEqual({ kind: "google", name: "GaxiosError", status: 400 });
    expect(isInvalidGrantError(err)).toBe(false);
  });

  it.each([null, undefined, "invalid_grant", 400, {}])("giá trị lạ %# → false, không ném", (value) => {
    expect(isInvalidGrantError(value)).toBe(false);
  });

  it("driveErrorReason của lỗi revoked → undefined", () => {
    const err = oauthError();
    // Dù có errors[0].reason hợp lệ, revoked không còn là kind "google".
    err.errors = [{ reason: "forbidden" }];
    expect(driveErrorReason(err)).toBeUndefined();
  });
});

describe("token không giải mã được (TokenDecryptError)", () => {
  const HINT = "Không giải mã được token Google — kiểm tra TOKEN_ENCRYPTION_KEY";

  /** Lỗi cùng tên nhưng message chứa bí mật: phân loại không được đọc message. */
  function decryptErrorWithSecretMessage() {
    const err = new Error("v1:SECRET-IN-MESSAGE ya29.SECRET Unsupported state");
    err.name = "TokenDecryptError";
    return err;
  }

  it("TokenDecryptError thật → decrypt_failed", () => {
    // Act
    const info = classifyDriveError(new TokenDecryptError());

    // Assert
    expect(info).toEqual({ kind: "decrypt_failed", name: "TokenDecryptError" });
  });

  it("nhận diện theo name (khác realm / không import lớp)", () => {
    // Act
    const info = classifyDriveError({ name: "TokenDecryptError" });

    // Assert
    expect(info.kind).toBe("decrypt_failed");
  });

  it("không silent: không coi là chưa kết nối / thu hồi", () => {
    // Act
    const kind = classifyDriveError(new TokenDecryptError()).kind;

    // Assert
    expect(isSilentDriveError(kind)).toBe(false);
    expect(isInvalidGrantError(new TokenDecryptError())).toBe(false);
  });

  it("driveErrorReason → undefined", () => {
    // Act + Assert
    expect(driveErrorReason(new TokenDecryptError())).toBeUndefined();
  });

  it("log fields có error, kind, hint; không status", () => {
    // Act
    const fields = driveErrorLogFields(new TokenDecryptError());

    // Assert
    expect(fields).toEqual({ error: "TokenDecryptError", kind: "decrypt_failed", hint: HINT });
  });

  it("log fields không chứa message của lỗi (không lộ token)", () => {
    // Act
    const fields = driveErrorLogFields(decryptErrorWithSecretMessage());

    // Assert
    expect(fields).toEqual({ error: "TokenDecryptError", kind: "decrypt_failed", hint: HINT });
    expectNoSecrets(fields);
    expect(JSON.stringify(fields)).not.toContain("Unsupported state");
  });

  it("kind khác giữ nguyên hình dạng log (không thêm kind / hint)", () => {
    // Act
    const unknown = driveErrorLogFields(new TypeError("x"));
    const google = driveErrorLogFields(gaxiosLike({ status: 500, symbol: true }));

    // Assert
    expect(unknown).toEqual({ error: "TypeError" });
    expect(google).toEqual({ error: "GaxiosError", status: 500 });
  });
});

describe("request bị bỏ (RequestAbortedError)", () => {
  it("lỗi thật → aborted, khác timeout", () => {
    expect(classifyDriveError(new RequestAbortedError())).toEqual({ kind: "aborted", name: "RequestAbortedError" });
    expect(isRequestAbortedError(new RequestAbortedError())).toBe(true);
    expect(driveErrorLogFields(new RequestAbortedError())).toEqual({ error: "RequestAbortedError" });
  });

  it("GaxiosError bọc lỗi (code chép từ cause) → aborted, không lộ config", () => {
    const info = classifyDriveError(gaxiosLike({ symbol: true, code: new RequestAbortedError().code }));
    expect(info).toEqual({ kind: "aborted", name: "RequestAbortedError" });
    expectNoSecrets(info);
  });

  it("không silent (không bao giờ thành not_connected) và không phải revoked / google", () => {
    const error = new RequestAbortedError();
    expect(isSilentDriveError(classifyDriveError(error).kind)).toBe(false);
    expect(isInvalidGrantError(error)).toBe(false);
    expect(isDriveFileUnavailable(error)).toBe(false);
    expect(driveErrorReason(error)).toBeUndefined();
  });

  it.each([null, undefined, "RequestAbortedError", new DOMException("x", "AbortError"), new Error("x")])(
    "lỗi khác %# → false",
    (value) => {
      expect(isRequestAbortedError(value)).toBe(false);
    },
  );
});
