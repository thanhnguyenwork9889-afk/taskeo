import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { APP_NAME } from "@/core/app";
import { PrivacyPolicy } from "../../views/privacy-policy";

const EMAIL = "thanhnguyen.work9889@gmail.com";
const PERMISSIONS_URL = "https://myaccount.google.com/permissions";
const USER_DATA_POLICY_URL = "https://developers.google.com/terms/api-services-user-data-policy";

function renderText(): string {
  const { container } = render(<PrivacyPolicy />);
  return container.textContent ?? "";
}

function linkTargets(): (string | null)[] {
  return screen.getAllByRole("link").map((link) => link.getAttribute("href"));
}

describe("PrivacyPolicy", () => {
  it("có tiêu đề, tên app và ngày hiệu lực", () => {
    const text = renderText();

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Chính sách bảo mật");
    expect(text).toContain(APP_NAME);
    expect(text).toContain("Ngày hiệu lực: 16/12/2026");
    expect(document.querySelector("time")?.getAttribute("datetime")).toBe("2026-12-16");
  });

  it.each(["drive.file", "calendar.readonly", "calendar.events"])("nêu scope %s", (scope) => {
    expect(renderText()).toContain(scope);
  });

  it.each([
    "tên, địa chỉ email",
    "ảnh đại diện",
    "cookie phiên",
    "AES-256-GCM",
    "Neon",
    "Vercel",
    "Google Picker",
    "access token",
    "nhật ký",
    "Ngắt kết nối không xoá",
    "xoá dữ liệu",
    "Limited Use",
    "English summary",
    "4. Quyền Gmail",
    "số thư chưa đọc",
    "không đọc tiêu đề, người gửi hay nội dung",
  ])("có mục bắt buộc: %s", (phrase) => {
    expect(renderText()).toContain(phrase);
  });

  it("mục log: chỉ tên / mã lỗi và vị trí trong code, nêu ngoại lệ lỗi do nền tảng tự in", () => {
    const text = renderText();

    expect(text).toContain("không ghi câu thông báo lỗi");
    expect(text).toContain("Next.js");
    expect(text).not.toContain("Error logs may include content you entered and account details");
  });

  it("mục 6: nêu Sentry, bên thứ ba, nhận gì và không nhận gì", () => {
    render(<PrivacyPolicy />);
    const section = screen.getByRole("heading", { name: "6. Log máy chủ và theo dõi lỗi" }).parentElement;
    const text = section?.textContent ?? "";

    expect(text).toContain("Sentry, dịch vụ theo dõi lỗi của bên thứ ba");
    expect(text).toContain("máy chủ hoặc trình duyệt");
    expect(text).toContain("tên lỗi, mã lỗi, vị trí trong code");
    expect(text).toContain("/api/tasks/[id]");
    expect(text).toContain("môi trường, phiên bản app, tên và phiên bản bộ công cụ Sentry");
    expect(text).toContain("không có câu thông báo lỗi, email, tên của bạn, token, header, cookie");
    expect(text).toContain("nội dung bạn nhập");
  });

  it("nói rõ trình duyệt gửi thẳng tới Sentry và đường dẫn trang có thể đi kèm", () => {
    const text = renderText();

    expect(text).toContain("gửi thẳng từ trình duyệt tới Sentry");
    expect(text).toContain("địa chỉ IP và thông tin trình duyệt");
    expect(text).toContain("đường dẫn của trang đang mở");
  });

  it("mục 1, mục 9 và tóm tắt tiếng Anh có nhắc theo dõi lỗi", () => {
    const text = renderText();

    expect(text).toContain("dùng Sentry để theo dõi lỗi");
    expect(text).toContain("nhà cung cấp hạ tầng và theo dõi lỗi");
    expect(text).toContain("sends an error report to Sentry");
    expect(text).toContain("the name and version of the Sentry SDK");
    expect(text).toContain("no analytics tools");
  });

  it("có email liên hệ bấm được", () => {
    render(<PrivacyPolicy />);

    expect(linkTargets()).toContain(`mailto:${EMAIL}`);
  });

  it("dẫn sang điều khoản sử dụng", () => {
    render(<PrivacyPolicy />);

    expect(screen.getByRole("link", { name: "Điều khoản sử dụng" }).getAttribute("href")).toBe("/terms");
  });

  it("có liên kết thu hồi quyền và Google API Services User Data Policy", () => {
    render(<PrivacyPolicy />);

    expect(linkTargets()).toContain(PERMISSIONS_URL);
    expect(linkTargets()).toContain(USER_DATA_POLICY_URL);
  });
});
