import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MisconfiguredAlert } from "./misconfigured-alert";

// Test jsdom cho thông báo chặn ở /login khi cấu hình đăng nhập sai (T045 · P3).
// Không có ca "not_allowed_in_production" ở development: resolveRedirectProxyIssue chỉ trả mã đó
// khi appEnv === "production", nên tổ hợp này không xảy ra trong thực tế.

describe("MisconfiguredAlert", () => {
  it("lists missing variable names in development", () => {
    render(<MisconfiguredAlert appEnv="development" missing={["AUTH_SECRET", "DATABASE_URL"]} redirectProxyIssue={null} />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Thiếu biến: AUTH_SECRET, DATABASE_URL");
    expect(alert).not.toHaveTextContent("AUTH_REDIRECT_PROXY_URL");
  });

  it("explains invalid AUTH_REDIRECT_PROXY_URL in development without an empty 'Thiếu biến' line", () => {
    render(<MisconfiguredAlert appEnv="development" missing={[]} redirectProxyIssue="invalid" />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("AUTH_REDIRECT_PROXY_URL sai dạng");
    expect(alert).toHaveTextContent("https://<host>/api/auth");
    expect(screen.queryByText(/Thiếu biến/)).toBeNull();
  });

  it("shows both missing vars and the redirect proxy problem", () => {
    render(<MisconfiguredAlert appEnv="development" missing={["TOKEN_ENCRYPTION_KEY"]} redirectProxyIssue="invalid" />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Thiếu biến: TOKEN_ENCRYPTION_KEY");
    expect(alert).toHaveTextContent("AUTH_REDIRECT_PROXY_URL sai dạng");
  });

  it("shows only the generic message in production, without variable names or AUTH_REDIRECT_PROXY_URL", () => {
    render(
      <MisconfiguredAlert appEnv="production" missing={["AUTH_SECRET"]} redirectProxyIssue="not_allowed_in_production" />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Cấu hình đăng nhập của môi trường này chưa đủ.");
    expect(alert).not.toHaveTextContent("AUTH_SECRET");
    expect(alert).not.toHaveTextContent("AUTH_REDIRECT_PROXY_URL");
    expect(alert).not.toHaveTextContent("Thiếu biến");
  });
});
