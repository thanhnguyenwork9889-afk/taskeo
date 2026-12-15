import fs from "node:fs";
import path from "node:path";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_SESSION_COOKIE_NAMES } from "@/config/auth-cookies";
import { getAuthMode, type AuthMode } from "@/config/env";
import {
  CROSS_ORIGIN_REJECTED_CODE,
  CROSS_ORIGIN_REJECTED_MESSAGE,
} from "@/domain/request-guard";
import { config, proxy } from "./proxy";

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

// ---------------------------------------------------------------------------------------------
// T053: chống CSRF cho các route ghi /api/* (luật ở src/domain/request-guard.ts).
// ---------------------------------------------------------------------------------------------

type GuardHeaders = { secFetchSite?: string; origin?: string; cookie?: string };

function runApi(mode: AuthMode, method: string, path: string, h: GuardHeaders = {}) {
  vi.mocked(getAuthMode).mockReturnValue(mode);
  const headers: Record<string, string> = {};
  if (h.secFetchSite !== undefined) headers["sec-fetch-site"] = h.secFetchSite;
  if (h.origin !== undefined) headers.origin = h.origin;
  if (h.cookie !== undefined) headers.cookie = `${h.cookie}=token`;
  return proxy(new NextRequest(`${ORIGIN}${path}`, { method, headers }));
}

async function expectCrossOriginRejected(response: Response) {
  expect(response.status).toBe(403);
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("x-middleware-next")).toBeNull();
  expect(await response.json()).toEqual({
    data: null,
    error: { message: CROSS_ORIGIN_REJECTED_MESSAGE, code: CROSS_ORIGIN_REJECTED_CODE },
  });
}

const MUTATING_CASES: readonly (readonly [string, string])[] = [
  ["POST", "/api/tasks"],
  ["PATCH", "/api/tasks/x"],
  ["DELETE", "/api/tasks/x"],
  ["PUT", "/api/tasks/x/calendar"],
];

describe("proxy: chặn request ghi /api khác nguồn gốc (Sec-Fetch-Site)", () => {
  describe.each(MUTATING_CASES)("%s %s", (method, path) => {
    it.each(["same-site", "cross-site", "none"])("Sec-Fetch-Site: %s → 403", async (site) => {
      await expectCrossOriginRejected(runApi("configured", method, path, { secFetchSite: site }));
    });

    it("Sec-Fetch-Site: same-origin → cho qua", () => {
      expectPass(runApi("configured", method, path, { secFetchSite: "same-origin" }));
    });
  });
});

describe("proxy: chặn request ghi /api khác nguồn gốc (Origin, không có Sec-Fetch-Site)", () => {
  const BAD_ORIGINS = [
    "https://evil.example.test",
    "http://app.example.test",
    "https://app.example.test:8443",
    "null",
  ];

  describe.each(MUTATING_CASES)("%s %s", (method, path) => {
    it.each(BAD_ORIGINS)("Origin: %s → 403", async (origin) => {
      await expectCrossOriginRejected(runApi("configured", method, path, { origin }));
    });

    it("Origin trùng app → cho qua", () => {
      expectPass(runApi("configured", method, path, { origin: ORIGIN }));
    });

    it("vắng cả hai header → cho qua", () => {
      expectPass(runApi("configured", method, path));
    });
  });
});

describe("proxy: những request /api không bị kiểm nguồn gốc", () => {
  it.each(["GET", "HEAD", "OPTIONS"])("%s /api/tasks với cross-site → cho qua", (method) => {
    expectPass(runApi("configured", method, "/api/tasks", { secFetchSite: "cross-site" }));
  });

  it.each(["/api/auth/callback/google", "/api/auth/signout"])(
    "POST %s với cross-site → cho qua (Auth.js có CSRF token riêng)",
    (path) => {
      expectPass(runApi("configured", "POST", path, { secFetchSite: "cross-site" }));
    },
  );
});

describe("proxy: /api không bao giờ chuyển về /login", () => {
  it.each(ALL_MODES)("GET /api/tasks không cookie ở chế độ %s → next(), không 307", (mode) => {
    expectPass(runApi(mode, "GET", "/api/tasks"));
  });

  it.each(ALL_MODES)("POST /api/tasks same-origin không cookie ở chế độ %s → next()", (mode) => {
    expectPass(runApi(mode, "POST", "/api/tasks", { secFetchSite: "same-origin" }));
  });

  it.each(["/api", "/api/auth/session"])("GET %s không cookie ở configured → next()", (path) => {
    expectPass(runApi("configured", "GET", path));
  });

  it.each(ALL_MODES)("POST /api/tasks cross-site ở chế độ %s → 403", async (mode) => {
    await expectCrossOriginRejected(
      runApi(mode, "POST", "/api/tasks", { secFetchSite: "cross-site" }),
    );
  });

  it("có cookie phiên vẫn bị chặn khi cross-site", async () => {
    await expectCrossOriginRejected(
      runApi("configured", "DELETE", "/api/tasks/x", {
        secFetchSite: "cross-site",
        cookie: AUTH_SESSION_COOKIE_NAMES[0],
      }),
    );
  });
});

function matches(path: string): boolean {
  return unstable_doesMiddlewareMatch({ config, url: `${ORIGIN}${path}` });
}

describe("proxy: matcher", () => {
  it.each(["/api/tasks", "/api/tasks/x", "/api/auth/session", "/", "/tasks", "/privacy"])(
    "%s khớp",
    (path) => {
      expect(matches(path)).toBe(true);
    },
  );

  it.each(["/_next/static/x", "/_next/image", "/favicon.ico", "/login"])("%s không khớp", (path) => {
    expect(matches(path)).toBe(false);
  });
});

// Test quét: mọi route ghi trong src/app/api đều đi qua proxy và bị chặn khi cross-site.
// Route ghi mới tự rơi vào danh sách này, nên một matcher hay luật làm sót nó sẽ làm test đỏ.
const API_DIR = path.resolve(import.meta.dirname, "app/api");
const MUTATING_METHOD_NAMES = ["POST", "PUT", "PATCH", "DELETE"] as const;

function routeUrlPath(file: string): string {
  const relative = path.relative(path.resolve(import.meta.dirname, "app"), path.dirname(file));
  const segments = relative
    .split(path.sep)
    .filter((segment) => !/^\(.*\)$/.test(segment)) // nhóm route (group) không vào URL
    .map((segment) => (/^\[.*\]$/.test(segment) ? "x" : segment));
  return `/${segments.join("/")}`;
}

function exportedMutatingMethods(source: string): string[] {
  const found = new Set<string>();
  for (const m of source.matchAll(/export\s+(?:async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/g)) {
    found.add(m[1]!);
  }
  for (const m of source.matchAll(/export\s+const\s+(POST|PUT|PATCH|DELETE)\b/g)) found.add(m[1]!);
  // `export const { GET, POST } = handlers` và `export { POST } from ...`
  for (const m of source.matchAll(/export\s+(?:const\s+)?\{([^}]*)\}/g)) {
    for (const name of m[1]!.split(",")) {
      const exported = name.split(/\s+as\s+/).pop()!.trim();
      if ((MUTATING_METHOD_NAMES as readonly string[]).includes(exported)) found.add(exported);
    }
  }
  return [...found].sort();
}

const ROUTE_FILES = fs
  .readdirSync(API_DIR, { recursive: true, encoding: "utf8" })
  .filter((entry) => path.basename(entry) === "route.ts")
  .map((entry) => path.join(API_DIR, entry));

const MUTATING_ROUTES = ROUTE_FILES.map((file) => ({
  file: path.relative(API_DIR, file),
  urlPath: routeUrlPath(file),
  methods: exportedMutatingMethods(fs.readFileSync(file, "utf8")),
})).filter((route) => route.methods.length > 0);

const GUARDED_ROUTES = MUTATING_ROUTES.filter(
  (route) => route.urlPath !== "/api/auth" && !route.urlPath.startsWith("/api/auth/"),
);

const GUARDED_CASES = GUARDED_ROUTES.flatMap((route) =>
  route.methods.map((method) => [method, route.urlPath, route.file] as const),
);

describe("proxy: quét src/app/api/**/route.ts", () => {
  it("tìm thấy ít nhất 12 file route ghi ngoài /api/auth", () => {
    expect(GUARDED_ROUTES.length).toBeGreaterThanOrEqual(12);
    expect(GUARDED_ROUTES.map((route) => route.urlPath)).toEqual(
      expect.arrayContaining([
        "/api/spaces",
        "/api/spaces/x",
        "/api/spaces/x/projects",
        "/api/projects/x",
        "/api/tasks",
        "/api/tasks/x",
        "/api/tasks/x/calendar",
        "/api/tasks/x/files",
        "/api/tasks/x/files/x",
        "/api/files",
        "/api/files/attach",
        "/api/files/x",
      ]),
    );
  });

  it("nhận ra handler ghi của Auth.js (để chắc phần loại trừ /api/auth có hiệu lực)", () => {
    expect(MUTATING_ROUTES.some((route) => route.urlPath === "/api/auth/x")).toBe(true);
  });

  it.each(GUARDED_CASES)("%s %s (%s): matcher khớp và cross-site → 403", async (method, urlPath) => {
    expect(matches(urlPath)).toBe(true);
    await expectCrossOriginRejected(
      runApi("configured", method, urlPath, { secFetchSite: "cross-site" }),
    );
  });
});
