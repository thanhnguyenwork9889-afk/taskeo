import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LoginErrorAlert } from "../../../components/login/login-error-alert";

describe("LoginErrorAlert", () => {
  it("chưa đăng nhập: chỉ có câu báo", () => {
    render(<LoginErrorAlert message="Câu báo" signedIn={false} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Câu báo");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("còn phiên (huỷ lúc kết nối thêm quyền): có đường quay lại Tổng quan", () => {
    render(<LoginErrorAlert message="Câu báo" signedIn />);

    expect(screen.getByRole("link", { name: "Quay lại Tổng quan" })).toHaveAttribute("href", "/");
  });
});
