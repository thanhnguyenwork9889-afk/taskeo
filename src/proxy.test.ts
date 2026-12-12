import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_SESSION_COOKIE_NAMES } from "@/config/auth-cookies";
import { getAuthMode, type AuthMode } from "@/config/env";
import { proxy } from "./proxy";

vi.mock("@/config/env", () => ({ getAuthMode: vi.fn() }));

const ORIGIN = "https://app.example.test";
const ALL_MODES: readonly AuthMode[] = ["demo", "configured", "misconfigured"];
const BLOCKING_MODES: readonly AuthMode[] = ["configured", "misconfigured"];
// Gần giống /privacy nhưng không được mở: chỉ khớp chính xác.
const PROTECTED_PATHS = ["/", "/tasks", "/privacy-x", "/privacy/x", "/Privacy"];

function run(mode: AuthMode, path: string, cookie?: string) {
  vi.mocked(getAuthMode).mockReturnValue(mode);
  const headers: Record<string, string> = cookie ? { cookie: `${cookie}=token` } : {};
  return proxy(new NextRequest(`${ORIGIN}${path}`, { headers }));
}

function expectPass(response: Response) {
  expect(response.headers.get("x-middleware-next")).toBe("1");
  expect(response.headers.get("location")).toBeNull();
}

function expectLoginRedirect(response: Response) {
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(`${ORIGIN}/login`);
}

beforeEach(() => {
  vi.mocked(getAuthMode).mockReset();
});

describe("proxy: đường dẫn công khai /privacy", () => {
  it.each(ALL_MODES)("cho qua /privacy không cookie ở chế độ %s", (mode) => {
    expectPass(run(mode, "/privacy"));
  });

  it("vẫn cho qua khi có query string", () => {
    expectPass(run("configured", "/privacy?lang=en"));
  });

  describe.each(BLOCKING_MODES)("chế độ %s", (mode) => {
    it.each(PROTECTED_PATHS)("chuyển %s về /login khi không có cookie", (path) => {
      expectLoginRedirect(run(mode, path));
    });
  });
});

describe("proxy: cookie phiên", () => {
  it.each(AUTH_SESSION_COOKIE_NAMES)("configured có cookie %s thì cho qua", (name) => {
    expectPass(run("configured", "/tasks", name));
  });

  it("misconfigured vẫn chặn dù có cookie", () => {
    expectLoginRedirect(run("misconfigured", "/tasks", AUTH_SESSION_COOKIE_NAMES[0]));
  });

  it("demo cho qua mọi đường dẫn", () => {
    expectPass(run("demo", "/tasks"));
  });
});
