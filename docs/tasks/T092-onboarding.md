# T092 · Hướng dẫn bắt đầu nhanh cho người dùng mới (dòng T75)

| | |
|---|---|
| Nhánh | `feat/T092-onboarding` |
| Tạo từ | `develop` @ `a43cf45` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T75** "Hướng dẫn sử dụng ngắn / onboarding cho người dùng mới".

## 1. Docs – yêu cầu

**Mục tiêu:** Người dùng mới thấy ngay mình nên làm gì đầu tiên và biết các thao tác chính của app.

**Phạm vi:**
- Thẻ "Bắt đầu nhanh" ở trang Tổng quan: hai bước tự đánh dấu xong theo dữ liệu, nút mở hộp thoại tạo, ba mẹo.
- Nút "Ẩn hướng dẫn" nhớ ở localStorage của trình duyệt.

**Ngoài phạm vi:**
- Tour có tô sáng từng phần tử, lưu trạng thái ẩn theo tài khoản trên server (cần cột DB / API), hướng dẫn riêng cho trang khác.

**Tiêu chí nghiệm thu:**
- [x] Workspace trống: thẻ hiện 0/2 và hai nút mở đúng hộp thoại tạo không gian / công việc.
- [x] Bước tự xong khi có không gian / công việc; đủ cả hai thì tiêu đề "Bạn đã sẵn sàng".
- [x] Ẩn thẻ thì không hiện lại sau khi tải lại; localStorage hỏng không ném lỗi.
- [x] Không nháy thẻ ở lượt render server (hydrate không lệch).
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 04

## 2. Kế hoạch từng phần

Cỡ: chuẩn (một thẻ giao diện ở một trang, không API / DB)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Thẻ + hook ẩn + hàm thuần | `onboarding-card.tsx`, `use-onboarding-dismissed.ts`, `onboarding-state.ts` + test, `dashboard-view.tsx`, docs 04 | Claude tự làm | 15 test mới |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `feat(T092): P1` | 15 test mới | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `use-onboarding-dismissed.ts` | Trạng thái ẩn theo trình duyệt, không theo tài khoản: đổi máy / xoá dữ liệu trình duyệt thì thẻ hiện lại | tự review |
| R2 | LOW | `onboarding-card.tsx` | Ở chế độ demo workspace mẫu đã có đủ dữ liệu nên thẻ hiện 2/2 | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | chấp nhận: đây chỉ là tuỳ chọn giao diện, thẻ ẩn được trong một cú bấm | cùng commit |
| R2 | chấp nhận: vẫn có ba mẹo hữu ích, ẩn được | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Tổng quan có thẻ Bắt đầu nhanh cho người dùng mới (hai bước tự đánh dấu, ba mẹo, ẩn được và nhớ theo trình duyệt). Đã kiểm trên bản dev.

**Pull Request:** điền khi mở PR.
