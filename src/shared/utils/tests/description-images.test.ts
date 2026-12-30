import { describe, expect, it } from "vitest";
import { descriptionImageSrc, detectImageType, isDescriptionImageSrc } from "../google/description-images";

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((part) => (typeof part === "string" ? [...part].map((char) => char.charCodeAt(0)) : part)));

describe("detectImageType", () => {
  it.each([
    ["image/png", bytes([0x89], "PNG\r\n", [0x1a], "\n")],
    ["image/jpeg", bytes([0xff, 0xd8, 0xff, 0xe0])],
    ["image/gif", bytes("GIF89a")],
    ["image/webp", bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 ")],
  ])("nhận %s theo chữ ký", (type, content) => {
    expect(detectImageType(content)).toBe(type);
  });

  it.each([
    ["SVG", bytes("<svg xmlns='http://www.w3.org/2000/svg'>")],
    ["HTML", bytes("<!doctype html>")],
    ["RIFF khác WebP", bytes("RIFF", [0, 0, 0, 0], "WAVE")],
    ["rỗng", bytes()],
  ])("từ chối %s", (_name, content) => {
    expect(detectImageType(content)).toBeNull();
  });
});

describe("isDescriptionImageSrc", () => {
  it("chỉ nhận đúng đường dẫn của route ảnh", () => {
    expect(isDescriptionImageSrc(descriptionImageSrc("1AbC_def-GHI"))).toBe(true);
    for (const src of ["https://evil.vn/api/files/images/a", "//evil.vn/x", "/api/files/images/../x", "/api/files/images/a?b", "data:image/png;base64,x"]) {
      expect(isDescriptionImageSrc(src), src).toBe(false);
    }
  });
});
