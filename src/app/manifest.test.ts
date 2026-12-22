import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PWA_BACKGROUND_COLOR, PWA_ICON_PATHS, PWA_THEME_COLOR } from "@/shared/constants/pwa";
import manifest from "./manifest";

// Manifest PWA (T090): các trường trình duyệt đòi để cho phép cài đặt, icon thật sự có mặt đúng kích thước,
// và màu khớp với màu thương hiệu của giao diện.

const PUBLIC_DIR = path.resolve(import.meta.dirname, "..", "..", "public");
const GLOBALS_CSS = readFileSync(path.resolve(import.meta.dirname, "globals.css"), "utf8");

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Rộng × cao đọc từ khối IHDR của PNG (byte 16–23), không cần thư viện ảnh. */
function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe("manifest", () => {
  it("đủ các trường để cài đặt: tên, start_url, scope, display standalone, ngôn ngữ", () => {
    const m = manifest();
    expect(m).toMatchObject({ id: "/", start_url: "/", scope: "/", display: "standalone", lang: "vi" });
    expect(m.name).toBeTruthy();
    expect(m.short_name).toBe(m.name);
    expect(m.description).toBeTruthy();
  });

  it("tên theo môi trường: production là Taskeo, development có nhãn Dev (cài song song phân biệt được)", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    expect(manifest().name).toBe("Taskeo");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "development");
    expect(manifest().name).toBe("Taskeo · Dev");
  });

  it("màu chủ đạo và màu nền khớp --color-brand / --color-brand-faint của giao diện", () => {
    const m = manifest();
    expect(m.theme_color).toBe(PWA_THEME_COLOR);
    expect(m.background_color).toBe(PWA_BACKGROUND_COLOR);
    expect(GLOBALS_CSS).toMatch(new RegExp(`--color-brand:\\s*${PWA_THEME_COLOR}`, "i"));
    expect(GLOBALS_CSS).toMatch(new RegExp(`--color-brand-faint:\\s*${PWA_BACKGROUND_COLOR}`, "i"));
  });

  it("có icon 192 và 512 loại any và một icon 512 loại maskable (điều kiện Chrome cho phép cài)", () => {
    const icons = manifest().icons ?? [];
    const has = (sizes: string, purpose: string) => icons.some((icon) => icon.sizes === sizes && icon.type === "image/png" && icon.purpose === purpose);
    expect(has("192x192", "any")).toBe(true);
    expect(has("512x512", "any")).toBe(true);
    expect(has("512x512", "maskable")).toBe(true);
  });

  it("mọi icon PNG trong manifest là tệp thật trong public/ và đúng kích thước đã khai", () => {
    for (const icon of manifest().icons ?? []) {
      if (icon.type !== "image/png") continue;
      const [width, height] = (icon.sizes ?? "").split("x").map(Number);
      expect(icon.src.startsWith("/icons/")).toBe(true);
      expect(pngSize(path.join(PUBLIC_DIR, icon.src))).toEqual({ width, height });
    }
  });

  it("apple-touch-icon 180×180 và icon.svg có mặt", () => {
    expect(pngSize(path.join(PUBLIC_DIR, PWA_ICON_PATHS.appleTouch))).toEqual({ width: 180, height: 180 });
    expect(readFileSync(path.join(PUBLIC_DIR, PWA_ICON_PATHS.svg), "utf8")).toContain("<svg");
  });

  it("mọi đường dẫn icon của manifest nằm dưới /icons/ (đúng vùng proxy.ts không bắt đăng nhập)", () => {
    for (const icon of manifest().icons ?? []) expect(icon.src.startsWith("/icons/")).toBe(true);
  });
});
