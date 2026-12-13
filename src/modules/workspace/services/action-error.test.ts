import { describe, expect, it } from "vitest";
import { DUPLICATE_STATUS } from "@/modules/workspace/store/workspace-context";
import { actionErrorPlacement } from "./action-error";

describe("actionErrorPlacement", () => {
  it("409 trùng tên → ô Tên", () => {
    expect(actionErrorPlacement({ status: DUPLICATE_STATUS })).toBe("name");
  });

  it("lỗi trước khi gửi (không có status) → dòng lỗi của form", () => {
    expect(actionErrorPlacement({})).toBe("form");
  });

  it("lỗi API khác (400, 401, 403, 404) → không hiện tại chỗ, đã có toast", () => {
    for (const status of [400, 401, 403, 404]) expect(actionErrorPlacement({ status })).toBeNull();
  });
});
