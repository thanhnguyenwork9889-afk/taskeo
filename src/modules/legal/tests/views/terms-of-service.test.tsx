import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { APP_NAME } from "@/core/app";
import { TermsOfService } from "../../views/terms-of-service";

const EMAIL = "thanhnguyen.work9889@gmail.com";

function renderText(): string {
  const { container } = render(<TermsOfService />);
  return container.textContent ?? "";
}

function linkTargets(): (string | null)[] {
  return screen.getAllByRole("link").map((link) => link.getAttribute("href"));
}

describe("TermsOfService", () => {
  it("có tiêu đề, tên app và ngày hiệu lực", () => {
    const text = renderText();

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Điều khoản sử dụng");
    expect(text).toContain(APP_NAME);
    expect(text).toContain("Ngày hiệu lực: 21/12/2026");
    expect(document.querySelector("time")?.getAttribute("datetime")).toBe("2026-12-21");
  });

  it.each([
    "English summary",
    "1. Ứng dụng là gì",
    "2. Tài khoản Google",
    "3. Trách nhiệm của bạn và hành vi bị cấm",
    "4. Dữ liệu của bạn",
    "5. Dịch vụ của bên thứ ba",
    "6. Ngắt kết nối và yêu cầu xoá tài khoản",
    "7. Ngừng cung cấp và khoá tài khoản",
    "8. Không bảo đảm và giới hạn trách nhiệm",
    "9. Luật áp dụng",
    "10. Thay đổi điều khoản",
    "11. Liên hệ",
  ])("có mục bắt buộc: %s", (title) => {
    render(<TermsOfService />);

    expect(screen.getByRole("heading", { level: 2, name: title })).toBeTruthy();
  });

  it.each([
    "miễn phí",
    "nguyên trạng",
    "trong phạm vi pháp luật cho phép",
    "không loại trừ",
    "pháp luật Việt Nam",
    "Google",
    "Vercel",
    "Neon",
    "Sentry",
    "other people at risk",
    "terms may change",
  ])("nêu nội dung: %s", (phrase) => {
    expect(renderText().toLowerCase()).toContain(phrase.toLowerCase());
  });

  it("có email liên hệ bấm được", () => {
    render(<TermsOfService />);

    expect(linkTargets()).toContain(`mailto:${EMAIL}`);
  });

  it("dẫn sang chính sách bảo mật", () => {
    render(<TermsOfService />);

    expect(linkTargets()).toContain("/privacy");
  });
});
