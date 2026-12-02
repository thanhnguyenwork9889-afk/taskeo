// Setup dùng chung cho vitest project "jsdom" (xem vitest.config.mts).
// Chỉ chạy trước các file `*.test.tsx`; test logic thuần `*.test.ts` không nạp file này.
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Tháo DOM sau mỗi test: store và component giữ state cấp module, để lại cây cũ là rò rỉ sang test sau.
afterEach(() => {
  cleanup();
});

// jsdom không cài đặt scrollIntoView (không có layout). Chỉ stub đúng API mà code đang dùng:
// hiện là `search-dialog.tsx` cuộn dòng đang chọn vào tầm nhìn.
// Đừng thêm stub "cho chắc": matchMedia / ResizeObserver / IntersectionObserver không chỗ nào dùng.
// Có điều kiện: jsdom 31 chưa cài đặt hàm này, nhưng nếu bản sau có thì đừng âm thầm ghi đè mất
// hành vi thật của nó (test sẽ kiểm một stub rỗng thay vì thứ trình duyệt giả thật sự làm).
// ⚠️ Mặt khác của điều kiện này: jsdom có thói quen **định nghĩa** một API chưa làm xong rồi gọi
// `notImplemented()` lúc chạy (đúng cách `window.open` đang hoạt động — xem luật 3 ở đầu
// `search-dialog.test.tsx`). Nếu bản jsdom sau thêm `scrollIntoView` kiểu đó thì `if` dưới đây
// thành truthy, stub bị bỏ qua, và test nào cuộn dòng đang chọn sẽ kêu "Not implemented". Khi gặp
// lỗi đó: đừng bỏ hẳn điều kiện, hãy kiểm hàm thật có làm gì không rồi quyết định ghi đè.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function scrollIntoView() {};
}
