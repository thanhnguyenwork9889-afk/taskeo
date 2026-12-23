import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

// Nạp lại module cho từng ca để kết quả không phụ thuộc thứ tự chạy.
async function loadAuthConfig() {
  await import("./auth");
  const { logAuthError } = await import("./auth-logger");
  return { config: mocks.nextAuth.mock.calls[0][0], logAuthError };
}

beforeEach(() => {
  vi.resetModules();
  mocks.nextAuth.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("cấu hình log của NextAuth", () => {
  // Khai `logger.debug` là Auth.js in cả khi debug tắt, mà tham số debug chứa token.
  it("chỉ thay logger.error và không bật debug", async () => {
    const { config, logAuthError } = await loadAuthConfig();

    expect(mocks.nextAuth).toHaveBeenCalledTimes(1);
    expect(config.logger).toStrictEqual({ error: logAuthError });
    expect(config).not.toHaveProperty("debug");
  });
});

describe("redirect proxy của Auth.js", () => {
  // Auth.js tự đọc AUTH_REDIRECT_PROXY_URL khi config để trống (`??=`), nên phải chốt "" để một biến
  // còn sót trên môi trường không đưa mã OAuth qua host khác.
  it("chốt redirectProxyUrl là chuỗi rỗng kể cả khi biến môi trường được đặt", async () => {
    vi.stubEnv("AUTH_REDIRECT_PROXY_URL", "https://other.example/api/auth");

    const { config } = await loadAuthConfig();

    expect(config.redirectProxyUrl).toBe("");
  });
});

describe("trang của Auth.js", () => {
  // Thiếu `error` thì lỗi như AccessDenied / Configuration hiện trang tiếng Anh mặc định của Auth.js (TC02).
  it("đăng nhập và mọi lỗi đăng nhập đều về /login", async () => {
    const { config } = await loadAuthConfig();

    expect(config.pages).toEqual({ signIn: "/login", error: "/login" });
  });
});

describe("cookie phiên của Auth.js", () => {
  // `proxy.ts` và `guardSignIn` đọc tên cookie từ `AUTH_SESSION_COOKIE_NAMES` (khoá với `defaultCookies` ở
  // auth-cookies.test.ts). Khai `cookies` / `useSecureCookies` ở đây sẽ đổi tên cookie mà hai nơi kia không biết:
  // proxy thấy "chưa đăng nhập", guard thấy "không có phiên" (cho qua). Nên cấm khai, hoặc phải sửa cả hai.
  it("không khai cookies / useSecureCookies tuỳ biến", async () => {
    const { config } = await loadAuthConfig();

    expect(config).not.toHaveProperty("cookies");
    expect(config).not.toHaveProperty("useSecureCookies");
  });
});
