import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Rào cho T032. Khung chờ của `AppShell` vẫn đặt trang vào cây (để Next render được segment trang
// khi kiểm tra instant navigation), nên một trang trong `(app)` **không** bọc `PageGate` sẽ chạy
// nội dung client của nó ngoài `UIContext` / workspace lúc SSR và lỗi. Kiểm bằng cách đọc mã nguồn:
// import trang thật vào node sẽ kéo cả cây feature (react-query, server action…) chỉ để xem JSX.

const APP_GROUP_DIR = path.resolve(import.meta.dirname);

function pageFiles(): string[] {
  return readdirSync(APP_GROUP_DIR, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "page.tsx")
    .sort();
}

function source(file: string): string {
  return readFileSync(path.join(APP_GROUP_DIR, file), "utf8");
}

function pageComponentSource(file: string): string {
  const code = source(file);
  const start = code.indexOf("export default function");
  expect(start).toBeGreaterThan(-1);
  return code.slice(start);
}

const READS_SEARCH_PARAMS_IN_METADATA = /generateMetadata\(\{\s*searchParams\s*\}/;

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

  it.each(pageFiles())("%s bọc nội dung trong <PageGate>", (file) => {
    const code = source(file);
    expect(code).toContain('import { PageGate } from "@/components/layout/page-gate";');
    expect(pageComponentSource(file)).toMatch(/<PageGate>[\s\S]*<\/PageGate>/);
  });

  it.each(pageFiles().filter((file) => READS_SEARCH_PARAMS_IN_METADATA.test(source(file))))(
    "%s đọc searchParams trong generateMetadata → có <RequestTimeMarker /> đặt sau </PageGate>, không lồng bên trong",
    (file) => {
      // Chỉ xét thân component trang: chú thích phía trên có nhắc tên marker.
      const body = pageComponentSource(file);
      const markerAt = body.indexOf("<RequestTimeMarker />");
      expect(markerAt).toBeGreaterThan(-1);
      expect(markerAt).toBeGreaterThan(body.lastIndexOf("</PageGate>"));
    },
  );

  it("/docs và /calendar là hai trang cần marker", () => {
    const needMarker = pageFiles().filter((file) => READS_SEARCH_PARAMS_IN_METADATA.test(source(file)));
    expect(needMarker).toEqual([path.join("calendar", "page.tsx"), path.join("docs", "page.tsx")]);
  });

  it("layout của nhóm không còn marker connection() (đã dời về trang)", () => {
    const layout = readFileSync(path.join(APP_GROUP_DIR, "layout.tsx"), "utf8");
    expect(layout).not.toContain('from "next/server"');
    expect(layout).not.toMatch(/await connection\(\)/);
  });
});
