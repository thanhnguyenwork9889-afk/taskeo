/**
 * Điều hướng **toàn trang** (tải lại tài liệu, mất mọi state phía client), thay cho router của Next.
 * Module riêng để test component thay được bằng `vi.mock` (jsdom không cho ghi đè `window.location`).
 */
export function hardNavigate(href: string): void {
  window.location.replace(href);
}
