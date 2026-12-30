import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});

// Đừng thêm stub "cho chắc": matchMedia / ResizeObserver / IntersectionObserver không chỗ nào dùng.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function scrollIntoView() {};
}

// ProseMirror (ô mô tả) đo chữ để cuộn tới con trỏ; jsdom không có bố cục nên trả vùng rỗng.
if (!Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
}
if (!document.elementFromPoint) document.elementFromPoint = () => null;
