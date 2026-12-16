import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MisconfiguredAlert } from "./misconfigured-alert";

// Test jsdom cho thông báo chặn ở /login khi cấu hình đăng nhập chưa đủ.

describe("MisconfiguredAlert", () => {
  it("lists missing variable names in development", () => {
    render(<MisconfiguredAlert appEnv="development" missing={["AUTH_SECRET", "DATABASE_URL"]} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Thiếu biến: AUTH_SECRET, DATABASE_URL");
  });

  it("shows only the generic message in production, without variable names", () => {
    render(<MisconfiguredAlert appEnv="production" missing={["AUTH_SECRET"]} />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Cấu hình đăng nhập của môi trường này chưa đủ.");
    expect(alert).not.toHaveTextContent("AUTH_SECRET");
    expect(alert).not.toHaveTextContent("Thiếu biến");
  });
});
