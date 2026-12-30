/**
 * Các hộp thoại đang thật sự hiện. Trang bị `<Activity>` ẩn vẫn giữ DOM (kèm hộp thoại chưa đóng) dưới một phần
 * tử `display: none` nội tuyến, nên phải loại ra.
 */
export function openDialogs(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter((node) => !node.closest('[style*="display: none"]'));
}
