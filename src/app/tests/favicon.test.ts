import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ICO = readFileSync(path.resolve(import.meta.dirname, "../favicon.ico"));
const HEADER_BYTES = 22;

describe("favicon.ico", () => {
  it("has a valid ICONDIR with exactly one icon", () => {
    expect(ICO.readUInt16LE(0)).toBe(0);
    expect(ICO.readUInt16LE(2)).toBe(1);
    expect(ICO.readUInt16LE(4)).toBe(1);
  });

  it("describes a 48px 32-bit image whose data fills the rest of the file", () => {
    expect([ICO.readUInt8(6), ICO.readUInt8(7)]).toEqual([48, 48]);
    expect(ICO.readUInt16LE(12)).toBe(32);
    expect(ICO.readUInt32LE(14)).toBe(ICO.length - HEADER_BYTES);
    expect(ICO.readUInt32LE(18)).toBe(HEADER_BYTES);
  });

  it("embeds a 48x48 RGBA PNG", () => {
    const png = ICO.subarray(HEADER_BYTES);
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([48, 48]);
    expect(png.readUInt8(25)).toBe(6);
  });
});
