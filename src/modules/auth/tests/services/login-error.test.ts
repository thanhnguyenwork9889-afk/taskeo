import { describe, expect, it } from "vitest";
import { LOGIN_ERROR_LABEL } from "@/shared/constants/labels";
import { loginErrorMessage } from "../../services/login-error";

describe("loginErrorMessage", () => {
  it("không có lỗi → null", () => {
    expect(loginErrorMessage(undefined)).toBeNull();
    expect(loginErrorMessage("")).toBeNull();
  });

  it.each([
    ["OAuthCallbackError", LOGIN_ERROR_LABEL.cancelled],
    ["AccessDenied", LOGIN_ERROR_LABEL.denied],
    ["OAuthAccountNotLinked", LOGIN_ERROR_LABEL.notLinked],
    ["Configuration", LOGIN_ERROR_LABEL.generic],
  ])("mã %s có câu riêng", (code, message) => {
    expect(loginErrorMessage(code)).toBe(message);
  });

  it("mã lạ, tên thuộc tính của Object, tham số lặp → câu chung, không hiện lại giá trị từ URL", () => {
    for (const value of ["<script>", "toString", "__proto__", ["OAuthCallbackError", "x"]]) {
      expect(loginErrorMessage(value)).toBe(LOGIN_ERROR_LABEL.generic);
    }
  });
});
