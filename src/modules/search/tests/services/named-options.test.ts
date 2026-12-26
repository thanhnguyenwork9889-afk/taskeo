import { describe, expect, it } from "vitest";
import { namedOptionsFromBody } from "../../services/named-options";

describe("namedOptionsFromBody", () => {
  it("trả {id,name,description} từ data: Space[]", () => {
    const body = { data: [{ id: "s1", name: "Marketing", description: "Nhóm marketing", color: "#000" }], error: null };
    expect(namedOptionsFromBody(body)).toEqual([{ id: "s1", name: "Marketing", description: "Nhóm marketing" }]);
  });

  it("description thiếu / null / sai kiểu → chuỗi rỗng, phản hồi vẫn hợp lệ", () => {
    const data = [
      { id: "s1", name: "A" },
      { id: "s2", name: "B", description: null },
      { id: "s3", name: "C", description: 7 },
    ];
    expect(namedOptionsFromBody({ data })).toEqual([
      { id: "s1", name: "A", description: "" },
      { id: "s2", name: "B", description: "" },
      { id: "s3", name: "C", description: "" },
    ]);
  });

  it("sai hình dạng → null", () => {
    expect(namedOptionsFromBody({ data: [{ id: 1, name: "x" }] })).toBeNull();
    expect(namedOptionsFromBody({ data: [null] })).toBeNull();
    expect(namedOptionsFromBody({ data: { spaces: [] } })).toBeNull();
    expect(namedOptionsFromBody(null)).toBeNull();
  });
});
