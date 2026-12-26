import { describe, expect, it } from "vitest";
import { API_TIMEOUT_CODE } from "@/shared/constants/timeouts";
import { DUPLICATE_STATUS } from "@/modules/workspace/store/workspace-context";
import { actionErrorPlacement } from "../../services/action-error";

describe("actionErrorPlacement", () => {
  it("409 trùng tên → ô Tên", () => {
    expect(actionErrorPlacement({ status: DUPLICATE_STATUS })).toBe("name");
  });

  it("lỗi trước khi gửi (không có status) → dòng lỗi của form", () => {
    expect(actionErrorPlacement({})).toBe("form");
  });

  it("ghi quá hạn phía client → giữ câu 'có thể đã được lưu' trong hộp thoại (toast tự tắt)", () => {
    expect(actionErrorPlacement({ status: 0, code: API_TIMEOUT_CODE })).toBe("form");
  });

  it("server trả mã 'timeout' kèm status thật → như lỗi API khác", () => {
    expect(actionErrorPlacement({ status: 504, code: API_TIMEOUT_CODE })).toBeNull();
  });

  it("lỗi API khác (400, 401, 403, 404) → không hiện tại chỗ, đã có toast", () => {
    for (const status of [400, 401, 403, 404]) expect(actionErrorPlacement({ status })).toBeNull();
  });
});
