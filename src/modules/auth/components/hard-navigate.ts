/** Điều hướng toàn trang (tải lại tài liệu, mất mọi state phía client), thay cho router của Next. */
export function hardNavigate(href: string): void {
  window.location.replace(href);
}
