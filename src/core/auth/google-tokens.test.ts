import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Account } from "next-auth";
import type { AdapterAccount } from "next-auth/adapters";
import { decrypt, type TokenColumn, type TokenContext } from "@/core/crypto";
import { GOOGLE_SCOPES } from "@/core/google/scopes";
import {
  GOOGLE_AUTHORIZATION_PARAMS,
  buildIncrementalAuthorizationParams,
  buildReSignInTokenUpdate,
  encryptAdapterAccountTokens,
} from "@/core/auth/google-tokens";

/** Ngữ cảnh AAD mà `google-tokens.ts` phải gắn cho tài khoản Google `g-123` (T086). */
const ctx = (column: TokenColumn): TokenContext => ({ userId: "user-1", provider: "google", providerAccountId: "g-123", column });

function adapterAccount(overrides: Partial<AdapterAccount> = {}): AdapterAccount {
  return {
    userId: "user-1",
    type: "oidc",
    provider: "google",
    providerAccountId: "g-123",
    access_token: "access-plain",
    refresh_token: "refresh-plain",
    id_token: "id-plain",
    expires_at: 1_800_000_000,
    scope: "openid email profile",
    token_type: "bearer",
    ...overrides,
  };
}

function account(overrides: Partial<Account> = {}): Account {
  return {
    type: "oidc",
    provider: "google",
    providerAccountId: "g-123",
    access_token: "access-plain",
    refresh_token: "refresh-plain",
    id_token: "id-plain",
    expires_at: 1_800_000_000,
    scope: "openid email profile",
    ...overrides,
  };
}

beforeEach(() => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GOOGLE_AUTHORIZATION_PARAMS", () => {
  it("chỉ xin scope đăng nhập, offline + consent + include_granted_scopes", () => {
    expect(GOOGLE_AUTHORIZATION_PARAMS).toEqual({
      scope: "openid email profile",
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
    });
  });
});

describe("buildIncrementalAuthorizationParams", () => {
  it("gộp scope đăng nhập với drive.file", () => {
    const params = buildIncrementalAuthorizationParams([GOOGLE_SCOPES.drive]);
    expect(params.scope).toBe("openid email profile https://www.googleapis.com/auth/drive.file");
  });

  it("giữ access_type, prompt, include_granted_scopes như đăng nhập", () => {
    const params = buildIncrementalAuthorizationParams([GOOGLE_SCOPES.drive]);
    expect(params).toEqual({
      scope: "openid email profile https://www.googleapis.com/auth/drive.file",
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
    });
  });

  it("bỏ scope trùng, giữ thứ tự", () => {
    const params = buildIncrementalAuthorizationParams([
      GOOGLE_SCOPES.drive,
      GOOGLE_SCOPES.calendarRead,
      GOOGLE_SCOPES.drive,
    ]);
    expect(params.scope).toBe(
      `openid email profile ${GOOGLE_SCOPES.drive} ${GOOGLE_SCOPES.calendarRead}`,
    );
  });

  it("gọi lặp cho kết quả như nhau và không tích luỹ scope", () => {
    const first = buildIncrementalAuthorizationParams([GOOGLE_SCOPES.drive]);
    const second = buildIncrementalAuthorizationParams([GOOGLE_SCOPES.drive]);
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });

  it("không mutate GOOGLE_AUTHORIZATION_PARAMS", () => {
    const result = buildIncrementalAuthorizationParams([GOOGLE_SCOPES.drive]);
    expect(GOOGLE_AUTHORIZATION_PARAMS.scope).toBe("openid email profile");
    expect(result).not.toBe(GOOGLE_AUTHORIZATION_PARAMS);
  });

  it("mảng rỗng chỉ còn scope đăng nhập", () => {
    expect(buildIncrementalAuthorizationParams([])).toEqual(GOOGLE_AUTHORIZATION_PARAMS);
  });

  it("dùng được làm tham số thứ ba của signIn (Record<string, string>)", () => {
    const params: Record<string, string> = buildIncrementalAuthorizationParams([GOOGLE_SCOPES.drive]);
    expect(Object.values(params).every((v) => typeof v === "string")).toBe(true);
  });
});

describe("encryptAdapterAccountTokens", () => {
  it("mã hoá access/refresh/id token sang dạng v2: gắn ngữ cảnh và giải mã về giá trị gốc", () => {
    const result = encryptAdapterAccountTokens(adapterAccount());

    for (const [field, plain] of [
      ["access_token", "access-plain"],
      ["refresh_token", "refresh-plain"],
      ["id_token", "id-plain"],
    ] as const) {
      const value = result[field];
      expect(typeof value).toBe("string");
      expect(value).toMatch(/^v2:/);
      expect(decrypt(value as string, ctx(field))).toBe(plain);
    }
  });

  it("ciphertext của cột này không giải được bằng ngữ cảnh của cột khác hoặc tài khoản khác (T086)", () => {
    const result = encryptAdapterAccountTokens(adapterAccount());
    expect(() => decrypt(result.access_token as string, ctx("refresh_token"))).toThrow();
    expect(() => decrypt(result.refresh_token as string, { ...ctx("refresh_token"), providerAccountId: "g-999" })).toThrow();
  });

  it("giữ nguyên các field khác", () => {
    const result = encryptAdapterAccountTokens(adapterAccount());
    expect(result).toMatchObject({
      userId: "user-1",
      type: "oidc",
      provider: "google",
      providerAccountId: "g-123",
      expires_at: 1_800_000_000,
      scope: "openid email profile",
      token_type: "bearer",
    });
  });

  it("token vắng thành undefined (không phải null)", () => {
    const result = encryptAdapterAccountTokens(
      adapterAccount({ access_token: undefined, refresh_token: undefined, id_token: undefined }),
    );
    expect(result.access_token).toBeUndefined();
    expect(result.refresh_token).toBeUndefined();
    expect(result.id_token).toBeUndefined();
  });

  it("không mutate input", () => {
    const input = adapterAccount();
    const snapshot = { ...input };
    const result = encryptAdapterAccountTokens(input);
    expect(input).toEqual(snapshot);
    expect(result).not.toBe(input);
  });
});

describe("buildReSignInTokenUpdate", () => {
  it("trả null khi account null", () => {
    expect(buildReSignInTokenUpdate(null, "user-1")).toBeNull();
  });

  it("trả null khi provider không phải google", () => {
    expect(buildReSignInTokenUpdate(account({ provider: "github" }), "user-1")).toBeNull();
  });

  it("trả null khi thiếu access_token", () => {
    expect(buildReSignInTokenUpdate(account({ access_token: undefined }), "user-1")).toBeNull();
  });

  it("mã hoá access/refresh/id token (khứ hồi được)", () => {
    const data = buildReSignInTokenUpdate(account(), "user-1");
    expect(data).not.toBeNull();
    expect(data?.access_token).toMatch(/^v2:/);
    expect(data?.refresh_token).toMatch(/^v2:/);
    expect(data?.id_token).toMatch(/^v2:/);
    expect(decrypt(data?.access_token as string, ctx("access_token"))).toBe("access-plain");
    expect(decrypt(data?.refresh_token as string, ctx("refresh_token"))).toBe("refresh-plain");
    expect(decrypt(data?.id_token as string, ctx("id_token"))).toBe("id-plain");
  });

  it("bỏ hẳn key refresh_token, id_token, expires_at, scope khi vắng", () => {
    const data = buildReSignInTokenUpdate(
      account({ refresh_token: undefined, id_token: undefined, expires_at: undefined, scope: undefined }),
      "user-1",
    );
    expect(data).not.toBeNull();
    expect(data).toHaveProperty("access_token");
    expect(data).not.toHaveProperty("refresh_token");
    expect(data).not.toHaveProperty("id_token");
    expect(data).not.toHaveProperty("expires_at");
    expect(data).not.toHaveProperty("scope");
  });

  it("chép nguyên expires_at và scope", () => {
    const data = buildReSignInTokenUpdate(account({ expires_at: 1_900_000_000, scope: "openid email" }), "user-1");
    expect(data?.expires_at).toBe(1_900_000_000);
    expect(data?.scope).toBe("openid email");
  });
});
