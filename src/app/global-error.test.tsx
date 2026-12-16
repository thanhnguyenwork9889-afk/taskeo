import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { reportBoundaryError } from "@/core/monitoring/report-client-error";
import { ERROR_BOUNDARY_LABELS } from "@/shared/constants/labels";
import GlobalError from "./global-error";

// Test cho lưới lỗi cuối cùng (T026 · P5). Component tự vẽ `<html>` / `<body>` nên:
// - markup kiểm bằng `renderToStaticMarkup` (đúng thứ trình duyệt nhận);
// - bấm nút thì render vào chính `document` (`container: document`): gắn vào <div> mặc định của
//   Testing Library sẽ ra cảnh báo "<html> cannot be a child of <div>".

vi.mock("./globals.css", () => ({}));
vi.mock("@/core/monitoring/report-client-error", () => ({ reportBoundaryError: vi.fn() }));
// `next/font/google` chỉ chạy được qua compiler của Next; ở jsdom thay bằng object cùng dạng.
vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "font-inter-var", className: "font-inter", style: { fontFamily: "Inter" } }),
}));

const SECRET = "SECRET-xyz";

function makeError(): Error {
  return Object.assign(new Error(SECRET), { digest: "digest-123" });
}

function markup(): string {
  return renderToStaticMarkup(<GlobalError error={makeError()} retry={vi.fn()} />);
}

describe("GlobalError", () => {
  it('tự vẽ <html lang="vi"> và <body>', () => {
    const html = markup();

    expect(html).toMatch(/^<html lang="vi"[^>]*>/);
    expect(html).toContain("<body");
  });

  it("gắn CSS variable của font Inter lên <html> như root layout", () => {
    expect(markup()).toMatch(/^<html[^>]*class="[^"]*\bfont-inter-var\b[^"]*"/);
  });

  it("có tiêu đề và nút Thử lại", () => {
    const html = markup();

    expect(html).toContain(ERROR_BOUNDARY_LABELS.title);
    expect(html).toMatch(new RegExp(`<button type="button"[^>]*>.*${ERROR_BOUNDARY_LABELS.retry}</button>`));
  });

  it("không có error.message hay digest trong markup", () => {
    const html = markup();

    expect(html).not.toContain(SECRET);
    expect(html).not.toContain("digest-123");
  });

  it("bấm Thử lại gọi retry đúng một lần", async () => {
    const retry = vi.fn();
    render(<GlobalError error={makeError()} retry={retry} />, { container: document as unknown as HTMLElement });

    await userEvent.setup().click(screen.getByRole("button", { name: ERROR_BOUNDARY_LABELS.retry }));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("gửi lỗi đúng một lần và DOM không có message hay stack", () => {
    const error = makeError();
    const container = document as unknown as HTMLElement;
    const { rerender } = render(<GlobalError error={error} retry={vi.fn()} />, { container });

    rerender(<GlobalError error={error} retry={vi.fn()} />);

    expect(reportBoundaryError).toHaveBeenCalledTimes(1);
    expect(reportBoundaryError).toHaveBeenCalledWith(error, "global-error");
    expect(document.documentElement.innerHTML).not.toContain(SECRET);
    expect(document.documentElement.innerHTML).not.toContain("global-error.test.tsx");
  });
});
