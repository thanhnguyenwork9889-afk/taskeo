import fs from "node:fs";
import path from "node:path";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_SESSION_COOKIE_NAMES } from "@/core/auth-cookies";
import { getAuthMode, type AuthMode } from "@/core/env";
import {
  CROSS_ORIGIN_REJECTED_CODE,
  CROSS_ORIGIN_REJECTED_MESSAGE,
} from "@/shared/utils/request-guard";
import { config, proxy } from "./proxy";

vi.mock("@/core/env", () => ({ getAuthMode: vi.fn() }));

const ORIGIN = "https://app.example.test";
const ALL_MODES: readonly AuthMode[] = ["demo", "configured", "misconfigured"];
const BLOCKING_MODES: readonly AuthMode[] = ["configured", "misconfigured"];
// Gần giống /privacy nhưng không được mở: chỉ khớp chính xác.
const PROTECTED_PATHS = ["/", "/tasks", "/privacy-x", "/privacy/x", "/Privacy"];

function run(mode: AuthMode, urlPath: string, cookie?: string) {
  vi.mocked(getAuthMode).mockReturnValue(mode);
  const headers: Record<string, string> = cookie ? { cookie: `${cookie}=token` } : {};
  return proxy(new NextRequest(`${ORIGIN}${urlPath}`, { headers }));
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
    it.each(PROTECTED_PATHS)("chuyển %s về /login khi không có cookie", (urlPath) => {
      expectLoginRedirect(run(mode, urlPath));
    });
  });
});

describe("proxy: đường dẫn công khai /terms", () => {
  it.each(ALL_MODES)("cho qua /terms không cookie ở chế độ %s", (mode) => {
    expectPass(run(mode, "/terms"));
  });

  it.each(ALL_MODES)("vẫn cho qua khi có query string ở chế độ %s", (mode) => {
    expectPass(run(mode, "/terms?lang=en"));
  });

  describe.each(BLOCKING_MODES)("chế độ %s", (mode) => {
    it.each(["/terms-x", "/terms/x", "/Terms"])("chuyển %s về /login khi không có cookie", (urlPath) => {
      expectLoginRedirect(run(mode, urlPath));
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
// T053: chống CSRF cho các route ghi /api/* (luật ở src/shared/utils/request-guard.ts).
// ---------------------------------------------------------------------------------------------

type GuardHeaders = { secFetchSite?: string; origin?: string; cookie?: string };

function runApi(mode: AuthMode, method: string, urlPath: string, h: GuardHeaders = {}) {
  vi.mocked(getAuthMode).mockReturnValue(mode);
  const headers: Record<string, string> = {};
  if (h.secFetchSite !== undefined) headers["sec-fetch-site"] = h.secFetchSite;
  if (h.origin !== undefined) headers.origin = h.origin;
  if (h.cookie !== undefined) headers.cookie = `${h.cookie}=token`;
  return proxy(new NextRequest(`${ORIGIN}${urlPath}`, { method, headers }));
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
  describe.each(MUTATING_CASES)("%s %s", (method, urlPath) => {
    it.each(["same-site", "cross-site", "none"])("Sec-Fetch-Site: %s → 403", async (site) => {
      await expectCrossOriginRejected(runApi("configured", method, urlPath, { secFetchSite: site }));
    });

    it("Sec-Fetch-Site: same-origin → cho qua", () => {
      expectPass(runApi("configured", method, urlPath, { secFetchSite: "same-origin" }));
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

  describe.each(MUTATING_CASES)("%s %s", (method, urlPath) => {
    it.each(BAD_ORIGINS)("Origin: %s → 403", async (origin) => {
      await expectCrossOriginRejected(runApi("configured", method, urlPath, { origin }));
    });

    it("Origin trùng app → cho qua", () => {
      expectPass(runApi("configured", method, urlPath, { origin: ORIGIN }));
    });

    it("vắng cả hai header → cho qua", () => {
      expectPass(runApi("configured", method, urlPath));
    });
  });
});

// Next 16 dựng `request.nextUrl` từ địa chỉ lắng nghe (`http://localhost:<port>`), không từ Host, khi
// không bật `trustHostHeader`. Các test dưới giả lập đúng tình huống đó: URL là localhost, còn Host /
// X-Forwarded-Host là địa chỉ trình duyệt thật sự gọi (IP LAN, reverse proxy).
describe("proxy: origin của app lấy từ Host / X-Forwarded-Host (nhánh Origin)", () => {
  const LISTEN_URL = "http://localhost:3000/api/tasks";

  function runWithHost(headers: Record<string, string>) {
    vi.mocked(getAuthMode).mockReturnValue("configured");
    const request = new NextRequest(LISTEN_URL, { method: "POST", headers });
    // Chắc rằng NextRequest giữ nguyên header (không tự đặt / bỏ Host) để test thật sự đi qua header.
    expect(request.headers.get("host")).toBe(headers.host ?? null);
    expect(request.headers.get("x-forwarded-host")).toBe(headers["x-forwarded-host"] ?? null);
    expect(request.headers.get("sec-fetch-site")).toBeNull();
    expect(request.nextUrl.origin).toBe("http://localhost:3000");
    return proxy(request);
  }

  it("Host IP LAN + Origin cùng IP LAN → cho qua", () => {
    expectPass(runWithHost({ host: "192.168.1.20:3000", origin: "http://192.168.1.20:3000" }));
  });

  it("Host IP LAN + Origin lạ → 403", async () => {
    await expectCrossOriginRejected(
      runWithHost({ host: "192.168.1.20:3000", origin: "http://evil.test" }),
    );
  });

  it("Host IP LAN + Origin là địa chỉ lắng nghe localhost → 403", async () => {
    await expectCrossOriginRejected(
      runWithHost({ host: "192.168.1.20:3000", origin: "http://localhost:3000" }),
    );
  });

  it("X-Forwarded-Host + Origin trùng host đó → cho qua", () => {
    expectPass(
      runWithHost({
        host: "192.168.1.20:3000",
        "x-forwarded-host": "taskeo.example",
        origin: "http://taskeo.example",
      }),
    );
  });

  it("X-Forwarded-Host + Origin là Host nội bộ → 403 (X-Forwarded-Host được ưu tiên)", async () => {
    await expectCrossOriginRejected(
      runWithHost({
        host: "192.168.1.20:3000",
        "x-forwarded-host": "taskeo.example",
        origin: "http://192.168.1.20:3000",
      }),
    );
  });

  it("không có Host → dùng origin của URL (Origin localhost cho qua, Origin khác 403)", async () => {
    expectPass(runWithHost({ origin: "http://localhost:3000" }));
    await expectCrossOriginRejected(runWithHost({ origin: "http://192.168.1.20:3000" }));
  });
});

describe("proxy: những request /api không bị kiểm nguồn gốc", () => {
  it.each(["GET", "HEAD", "OPTIONS"])("%s /api/tasks với cross-site → cho qua", (method) => {
    expectPass(runApi("configured", method, "/api/tasks", { secFetchSite: "cross-site" }));
  });

  it.each(["/api/auth/callback/google", "/api/auth/signout"])(
    "POST %s với cross-site → cho qua (Auth.js có CSRF token riêng)",
    (urlPath) => {
      expectPass(runApi("configured", "POST", urlPath, { secFetchSite: "cross-site" }));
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

  it.each(["/api", "/api/auth/session"])("GET %s không cookie ở configured → next()", (urlPath) => {
    expectPass(runApi("configured", "GET", urlPath));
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

function matches(urlPath: string): boolean {
  return unstable_doesMiddlewareMatch({ config, url: `${ORIGIN}${urlPath}` });
}

describe("proxy: matcher", () => {
  it.each(["/api/tasks", "/api/tasks/x", "/api/auth/session", "/", "/tasks", "/privacy"])(
    "%s khớp",
    (urlPath) => {
      expect(matches(urlPath)).toBe(true);
    },
  );

  it.each(["/_next/static/x", "/_next/image", "/favicon.ico", "/login"])("%s không khớp", (urlPath) => {
    expect(matches(urlPath)).toBe(false);
  });
});

// Test quét src/app/api: proxy chặn theo đường dẫn, nên 403 chỉ phụ thuộc vào urlPath (đúng với mọi
// `/api/*` ngoài `/api/auth`). Phần test này chứng minh hai điều: matcher của proxy khớp đường dẫn của
// MỌI file route ghi (route mới tự rơi vào danh sách), và phần loại trừ `/api/auth` có hiệu lực. Mỗi file
// route phải được xếp loại: có handler ghi (nhận ra được), hoặc nằm trong READ_ONLY_ROUTES khai rõ dưới
// đây; file chỉ đọc không được chứa chữ POST / PUT / PATCH / DELETE nào, để dạng export lạ không giấu
// được handler ghi.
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

// Mọi đuôi file route Next chấp nhận, không chỉ `route.ts`.
const ROUTE_FILE_NAME = /^route\.(ts|tsx|js|mjs|jsx|cjs)$/;

// Route chỉ có GET (đã đọc từng file). Thêm route chỉ đọc mới thì khai vào đây.
const READ_ONLY_ROUTES: readonly string[] = [
  "/api/activities",
  "/api/calendar/events",
  "/api/calendar/today",
  "/api/drive/picker-token",
  "/api/drive/storage",
  "/api/files/counts",
  "/api/projects",
];

const ROUTE_FILES = fs
  .readdirSync(API_DIR, { recursive: true, encoding: "utf8" })
  .filter((entry) => ROUTE_FILE_NAME.test(path.basename(entry)))
  .map((entry) => path.join(API_DIR, entry));

const SCANNED_ROUTES = ROUTE_FILES.map((file) => {
  const source = fs.readFileSync(file, "utf8");
  return {
    file: path.relative(API_DIR, file),
    urlPath: routeUrlPath(file),
    source,
    methods: exportedMutatingMethods(source),
  };
});

const MUTATING_ROUTES = SCANNED_ROUTES.filter((route) => route.methods.length > 0);

const GUARDED_ROUTES = MUTATING_ROUTES.filter(
  (route) => route.urlPath !== "/api/auth" && !route.urlPath.startsWith("/api/auth/"),
);

const GUARDED_CASES = GUARDED_ROUTES.flatMap((route) =>
  route.methods.map((method) => [method, route.urlPath, route.file] as const),
);

describe("proxy: quét src/app/api/**/route.{ts,tsx,js,mjs,jsx,cjs}", () => {
  it("mỗi file route hoặc có handler ghi nhận ra được, hoặc nằm trong READ_ONLY_ROUTES", () => {
    const unclassified = SCANNED_ROUTES.filter(
      (route) => route.methods.length === 0 && !READ_ONLY_ROUTES.includes(route.urlPath),
    ).map((route) => route.file);
    expect(unclassified).toEqual([]);
  });

  it("route trong READ_ONLY_ROUTES không có handler ghi và không chứa chữ POST / PUT / PATCH / DELETE", () => {
    const offenders = SCANNED_ROUTES.filter(
      (route) =>
        READ_ONLY_ROUTES.includes(route.urlPath) &&
        (route.methods.length > 0 || /\b(POST|PUT|PATCH|DELETE)\b/.test(route.source)),
    ).map((route) => route.file);
    expect(offenders).toEqual([]);
  });

  it("READ_ONLY_ROUTES không có mục cũ (mỗi mục là một file route quét được)", () => {
    const scanned = new Set(SCANNED_ROUTES.map((route) => route.urlPath));
    expect(READ_ONLY_ROUTES.filter((urlPath) => !scanned.has(urlPath))).toEqual([]);
  });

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

  // 403 ở đây chỉ phụ thuộc đường dẫn; bằng chứng riêng của từng route là `matches(urlPath)`.
  it.each(GUARDED_CASES)("%s %s (%s): matcher khớp và cross-site → 403", async (method, urlPath) => {
    expect(matches(urlPath)).toBe(true);
    await expectCrossOriginRejected(
      runApi("configured", method, urlPath, { secFetchSite: "cross-site" }),
    );
  });
});
