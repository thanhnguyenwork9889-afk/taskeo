import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Rào cho T032. Khung chờ của `AppShell` chính là trang (để Next render được segment trang khi
// kiểm tra instant navigation), nên một trang trong `(app)` có nội dung client nằm **ngoài**
// `PageGate` sẽ chạy nội dung đó ngoài `UIContext` / workspace lúc SSR và lỗi. Kiểm bằng cách đọc
// mã nguồn: import trang thật vào node sẽ kéo cả cây feature (react-query, server action…) chỉ để
// xem JSX.

const APP_GROUP_DIR = path.resolve(import.meta.dirname);

const PAGE_GATE_IMPORT = /import\s*\{\s*PageGate\s*\}\s*from\s*["']@\/shared\/components\/layout\/page-gate["']/;
const FEATURE_IMPORT = /import\s*\{([^}]+)\}\s*from\s*["']@\/(?:features|modules)\/[^"']+["']/g;
/** Hook / context chỉ có khi shell đã sẵn sàng; file trong slot `children` mà không có `PageGate` không được dùng. */
const SHELL_CONTEXT_IMPORT = /from\s*["'](@\/shared\/components\/layout\/ui-context|@\/modules\/workspace[^"']*)["']/;

function pageFiles(): string[] {
  return readdirSync(APP_GROUP_DIR, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "page.tsx")
    .sort();
}

function source(file: string): string {
  return readFileSync(path.join(APP_GROUP_DIR, file), "utf8");
}

/** Thân component trang (từ `export default function`): chú thích phía trên có thể nhắc tên thẻ. */
function pageComponentSource(file: string): string {
  const code = source(file);
  const start = code.indexOf("export default function");
  expect(start).toBeGreaterThan(-1);
  return code.slice(start);
}

/** `generateMetadata` (nếu có) tới trước component trang. */
function metadataSource(file: string): string {
  const code = source(file);
  const start = code.indexOf("generateMetadata");
  return start === -1 ? "" : code.slice(start, code.indexOf("export default function"));
}

function readsSearchParamsInMetadata(file: string): boolean {
  return /searchParams/.test(metadataSource(file));
}

/** Tên component nhập từ `@/modules/...` — nội dung client của trang. */
function featureComponents(file: string): string[] {
  return [...source(file).matchAll(FEATURE_IMPORT)].flatMap((match) =>
    match[1]
      .split(",")
      .map((name) => name.trim())
      .filter((name) => /^[A-Z]/.test(name)),
  );
}

describe("các trang trong (app)", () => {
  it("tìm thấy đủ bảy trang (danh sách đổi thì xem lại rào này)", () => {
    expect(pageFiles()).toEqual([
      path.join("calendar", "page.tsx"),
      path.join("docs", "page.tsx"),
      "page.tsx",
      path.join("projects", "[id]", "page.tsx"),
      path.join("spaces", "[id]", "page.tsx"),
      path.join("spaces", "page.tsx"),
      path.join("tasks", "page.tsx"),
    ]);
  });

  it.each(pageFiles())("%s đặt mọi component feature bên trong <PageGate>", (file) => {
    expect(source(file)).toMatch(PAGE_GATE_IMPORT);
    const body = pageComponentSource(file);
    const open = body.indexOf("<PageGate>");
    const close = body.lastIndexOf("</PageGate>");
    expect(open).toBeGreaterThan(-1);
    expect(close).toBeGreaterThan(open);

    const features = featureComponents(file);
    expect(features.length).toBeGreaterThan(0);
    for (const name of features) {
      for (const usage of body.matchAll(new RegExp(String.raw`<${name}\b`, "g"))) {
        expect(usage.index, `<${name}> phải nằm trong <PageGate>`).toBeGreaterThan(open);
        expect(usage.index, `<${name}> phải nằm trong <PageGate>`).toBeLessThan(close);
      }
    }
  });

  it.each(pageFiles().filter(readsSearchParamsInMetadata))(
    "%s đọc searchParams trong generateMetadata → có <RequestTimeMarker /> đặt sau </PageGate>, không lồng bên trong",
    (file) => {
      const body = pageComponentSource(file);
      const markerAt = body.indexOf("<RequestTimeMarker />");
      expect(markerAt).toBeGreaterThan(-1);
      expect(markerAt).toBeGreaterThan(body.lastIndexOf("</PageGate>"));
    },
  );

  it.each(pageFiles())("%s khai tiêu đề tab (metadata hoặc generateMetadata)", (file) => {
    expect(source(file)).toMatch(/export (?:const metadata\b|async function generateMetadata\b)/);
  });

  it("/docs và /calendar là hai trang cần marker", () => {
    expect(pageFiles().filter(readsSearchParamsInMetadata)).toEqual([
      path.join("calendar", "page.tsx"),
      path.join("docs", "page.tsx"),
    ]);
  });

  it("layout của nhóm render AppShell và không còn marker connection() (đã dời về trang)", () => {
    const layout = source("layout.tsx");
    expect(layout).toContain("<AppShell");
    expect(layout).not.toContain('from "next/server"');
    expect(layout).not.toMatch(/await connection\(\)/);
  });

  it.each(["not-found.tsx", "error.tsx"])("%s (trong slot children, không có PageGate) không đọc context của shell", (file) => {
    expect(source(file)).not.toMatch(SHELL_CONTEXT_IMPORT);
  });
});
