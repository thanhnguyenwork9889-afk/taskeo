import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { reportBoundaryError } from "@/core/monitoring/report-client-error";
import { ERROR_BOUNDARY_LABELS } from "@/shared/constants/labels";
import AppError from "./error";

// Test jsdom cho error boundary của nhóm (app) (T026 · P5).

vi.mock("@/core/monitoring/report-client-error", () => ({ reportBoundaryError: vi.fn() }));

const SECRET = "SECRET-xyz";

function renderError(retry = vi.fn()) {
  const error = Object.assign(new Error(SECRET), { digest: "digest-123" });
  render(<AppError error={error} retry={retry} />);
  return retry;
}

describe("AppError", () => {
  it("hiện tiêu đề, mô tả và nút Thử lại trong vùng role=alert", () => {
    renderError();

    const alert = screen.getByRole("alert");
    expect(alert).toContainElement(screen.getByRole("heading", { name: ERROR_BOUNDARY_LABELS.title }));
    expect(alert).toHaveTextContent(ERROR_BOUNDARY_LABELS.description);
    expect(screen.getByRole("button", { name: ERROR_BOUNDARY_LABELS.retry })).toBeInTheDocument();
  });

  it("bấm Thử lại gọi retry đúng một lần", async () => {
    const retry = renderError();

    await userEvent.setup().click(screen.getByRole("button", { name: "Thử lại" }));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("gửi lỗi đúng một lần, render lại cùng lỗi không gửi thêm", () => {
    const error = new Error(SECRET);
    const { rerender } = render(<AppError error={error} retry={vi.fn()} />);

    rerender(<AppError error={error} retry={vi.fn()} />);

    expect(reportBoundaryError).toHaveBeenCalledTimes(1);
    expect(reportBoundaryError).toHaveBeenCalledWith(error, "app-error");
  });

  it("gửi tiếp khi boundary nhận lỗi khác", () => {
    const { rerender } = render(<AppError error={new Error("first")} retry={vi.fn()} />);
    const second = new Error("second");

    rerender(<AppError error={second} retry={vi.fn()} />);

    expect(reportBoundaryError).toHaveBeenCalledTimes(2);
    expect(reportBoundaryError).toHaveBeenLastCalledWith(second, "app-error");
  });

  it("không hiện error.message, stack hay digest ra DOM", () => {
    renderError();

    expect(document.body.textContent).not.toContain(SECRET);
    expect(document.body.innerHTML).not.toContain("error.test.tsx");
    expect(document.body.innerHTML).not.toContain(SECRET);
    expect(document.body.innerHTML).not.toContain("digest-123");
  });
});
