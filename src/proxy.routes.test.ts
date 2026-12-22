import fs from "node:fs";
import path from "node:path";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthMode } from "@/core/env";
import { CROSS_ORIGIN_REJECTED_CODE, CROSS_ORIGIN_REJECTED_MESSAGE } from "@/shared/utils/request-guard";
import { config, proxy } from "./proxy";

// Tách khỏi `proxy.test.ts` ở T081 (R8): file đó giữ luật của proxy (redirect trang, chặn CSRF theo
// header), file này quét `src/app/api/**/route.*` để chắc mọi route ghi đều rơi vào vùng được bảo vệ.

vi.mock("@/core/env", () => ({ getAuthMode: vi.fn() }));

const ORIGIN = "https://app.example.test";

beforeEach(() => {
  vi.mocked(getAuthMode).mockReset();
});

function matches(urlPath: string): boolean {
  return unstable_doesMiddlewareMatch({ config, url: `${ORIGIN}${urlPath}` });
}

async function expectCrossSiteRejected(method: string, urlPath: string) {
  vi.mocked(getAuthMode).mockReturnValue("configured");
  const response = proxy(
    new NextRequest(`${ORIGIN}${urlPath}`, { method, headers: { "sec-fetch-site": "cross-site" } }),
  );
  expect(response.status).toBe(403);
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("x-middleware-next")).toBeNull();
  expect(await response.json()).toEqual({
    data: null,
    error: { message: CROSS_ORIGIN_REJECTED_MESSAGE, code: CROSS_ORIGIN_REJECTED_CODE },
  });
}

// Test quét src/app/api: proxy chặn theo đường dẫn, nên 403 chỉ phụ thuộc vào urlPath (đúng với mọi
// `/api/*` ngoài `/api/auth`). Phần test này chứng minh hai điều: matcher của proxy khớp đường dẫn của
// MỌI file route ghi (route mới tự rơi vào danh sách), và phần loại trừ `/api/auth` có hiệu lực. Mỗi file
// route phải được xếp loại: có handler ghi (nhận ra được), hoặc nằm trong READ_ONLY_ROUTES khai rõ dưới
// đây; file chỉ đọc không được chứa chữ POST / PUT / PATCH / DELETE nào, để dạng export lạ không giấu
// được handler ghi.
const API_DIR = path.resolve(import.meta.dirname, "app/api");
/** Chữ tên method ghi xuất hiện ở bất kỳ đâu trong file route chỉ đọc. */
const MUTATING_WORD = /\b(POST|PUT|PATCH|DELETE)\b/;
/** `export * from …` có thể kéo handler ghi từ file khác mà bản quét không thấy (T081 RR4). */
const RE_EXPORT_ALL = /export\s*\*/;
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
  "/api/gmail/unread",
  "/api/projects",
  "/api/tasks/stats",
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
  it("RE_EXPORT_ALL bắt `export * from` kể cả khi viết sát hay xuống dòng, và không bắt export có tên", () => {
    expect(RE_EXPORT_ALL.test('export * from "./handlers";')).toBe(true);
    expect(RE_EXPORT_ALL.test('export*from "./handlers";')).toBe(true);
    expect(RE_EXPORT_ALL.test('export\n*\nfrom "./handlers";')).toBe(true);
    expect(RE_EXPORT_ALL.test('export { GET } from "./handlers";')).toBe(false);
    expect(RE_EXPORT_ALL.test("export async function GET() {}")).toBe(false);
  });

  it("route ghi dùng `export *` cũng không lọt khỏi bản quét (không route nào đang dùng)", () => {
    expect(SCANNED_ROUTES.filter((route) => RE_EXPORT_ALL.test(route.source)).map((route) => route.file)).toEqual([]);
  });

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
        (route.methods.length > 0 || MUTATING_WORD.test(route.source) || RE_EXPORT_ALL.test(route.source)),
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
    await expectCrossSiteRejected(method, urlPath);
  });
});
