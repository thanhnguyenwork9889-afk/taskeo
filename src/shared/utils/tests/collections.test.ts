import { describe, expect, it } from "vitest";
import { groupBy, indexById } from "../collections";

const ITEMS = [
  { id: "a", kind: "x" },
  { id: "b", kind: "y" },
  { id: "c", kind: "x" },
];

describe("indexById", () => {
  it("tra được từng phần tử, id lạ trả undefined", () => {
    const byId = indexById(ITEMS);
    expect(byId.get("b")).toBe(ITEMS[1]);
    expect(byId.get("z")).toBeUndefined();
  });
});

describe("groupBy", () => {
  it("giữ thứ tự gốc trong nhóm và không sửa danh sách vào", () => {
    const input = Object.freeze([...ITEMS]);
    const groups = groupBy(input, (item) => item.kind);
    expect(groups.get("x")).toEqual([ITEMS[0], ITEMS[2]]);
    expect(groups.get("y")).toEqual([ITEMS[1]]);
  });

  it("danh sách rỗng → không có nhóm nào", () => {
    expect(groupBy([], String).size).toBe(0);
  });
});
