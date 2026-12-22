import { describe, expect, it } from "vitest";
import type { DriveFileItem } from "@/shared/types/types";
import { mergeFilePages, nextFilesCursor } from "./use-drive-files";

function file(id: string, modifiedAt: string): DriveFileItem {
  return {
    id,
    name: id,
    kind: "doc",
    url: null,
    modifiedAt,
    spaceId: "s1",
    projectId: null,
    spaceName: "Không gian",
    projectName: null,
    shortcut: false,
  };
}

describe("nextFilesCursor (T084)", () => {
  it("trang đầy limit → con trỏ là modifiedAt của file cuối", () => {
    const page = [file("a", "2026-12-03T00:00:00.000Z"), file("b", "2026-12-02T00:00:00.000Z")];
    expect(nextFilesCursor(page, 2)).toBe("2026-12-02T00:00:00.000Z");
  });

  it("trang chưa đầy limit hoặc rỗng → hết trang", () => {
    expect(nextFilesCursor([file("a", "2026-12-03T00:00:00.000Z")], 2)).toBeUndefined();
    expect(nextFilesCursor([], 2)).toBeUndefined();
  });
});

describe("mergeFilePages (T084)", () => {
  it("nối các trang theo thứ tự và bỏ file trùng id ở ranh giới trang, giữ bản đầu", () => {
    const first = file("b", "2026-12-02T00:00:00.000Z");
    const merged = mergeFilePages([
      [file("a", "2026-12-03T00:00:00.000Z"), first],
      [{ ...first, name: "bản trùng" }, file("c", "2026-12-01T00:00:00.000Z")],
    ]);
    expect(merged.map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(merged[1]).toBe(first);
  });

  it("không có trang → mảng rỗng; không sửa input", () => {
    const pages = Object.freeze([Object.freeze([file("a", "2026-12-03T00:00:00.000Z")])]);
    expect(mergeFilePages([])).toEqual([]);
    expect(mergeFilePages(pages)).toHaveLength(1);
  });
});
