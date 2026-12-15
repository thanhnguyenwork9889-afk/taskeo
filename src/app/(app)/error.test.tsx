import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ERROR_BOUNDARY_LABELS } from "@/shared/constants/labels";
import AppError from "./error";

// Test jsdom cho error boundary của nhóm (app) (T026 · P5).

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

  it("không hiện error.message, stack hay digest ra DOM", () => {
    renderError();

    expect(document.body.textContent).not.toContain(SECRET);
    expect(document.body.innerHTML).not.toContain(SECRET);
    expect(document.body.innerHTML).not.toContain("digest-123");
  });
});
