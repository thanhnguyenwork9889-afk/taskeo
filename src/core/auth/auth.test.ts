import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  nextAuth: vi.fn((config: Record<string, unknown>) => {
    void config;
    return { handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() };
  }),
}));

vi.mock("next-auth", () => ({ default: mocks.nextAuth }));
vi.mock("next-auth/providers/google", () => ({ default: vi.fn() }));
vi.mock("@auth/prisma-adapter", () => ({ PrismaAdapter: vi.fn(() => ({})) }));
vi.mock("@/core/db", () => ({ prisma: {} }));
vi.mock("@/core/auth/account-link-data", () => ({ guardSignIn: vi.fn() }));
vi.mock("@/core/auth/google-tokens", () => ({
  GOOGLE_AUTHORIZATION_PARAMS: {},
  buildReSignInTokenUpdate: vi.fn(),
  encryptAdapterAccountTokens: vi.fn(),
}));

import { logAuthError } from "./auth-logger";
import "./auth";

describe("cấu hình log của NextAuth", () => {
  // Khai `logger.debug` là Auth.js in cả khi debug tắt, mà tham số debug chứa token.
  it("chỉ thay logger.error và không bật debug", () => {
    expect(mocks.nextAuth).toHaveBeenCalledTimes(1);
    const [config] = mocks.nextAuth.mock.calls[0];

    expect(config.logger).toStrictEqual({ error: logAuthError });
    expect(config).not.toHaveProperty("debug");
  });
});

describe("redirect proxy của Auth.js", () => {
  // Auth.js tự đọc AUTH_REDIRECT_PROXY_URL khi config để trống (`??=`), nên phải chốt "" để một biến
  // còn sót trên môi trường không đưa mã OAuth qua host khác.
  it("chốt redirectProxyUrl là chuỗi rỗng kể cả khi biến môi trường được đặt", async () => {
    vi.stubEnv("AUTH_REDIRECT_PROXY_URL", "https://other.example/api/auth");
    vi.resetModules();
    mocks.nextAuth.mockClear();

    await import("./auth");

    expect(mocks.nextAuth.mock.calls[0][0].redirectProxyUrl).toBe("");
    vi.unstubAllEnvs();
  });
});
