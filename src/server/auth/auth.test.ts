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
vi.mock("@/config/env", () => ({ effectiveRedirectProxyUrl: () => "" }));
vi.mock("@/server/db", () => ({ prisma: {} }));
vi.mock("@/server/auth/account-link-data", () => ({ guardSignIn: vi.fn() }));
vi.mock("@/server/auth/google-tokens", () => ({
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
