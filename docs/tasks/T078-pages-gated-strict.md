# T078 · Làm chặt pages-gated.test.ts bằng cây cú pháp (dòng T106)

| | |
|---|---|
| Nhánh | `test/T078-pages-gated-strict` |
| Tạo từ | `feat/T073-page-metadata` (xếp chồng trên develop @ `4ca08cb`) |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T106** "Làm chặt pages-gated.test.ts (test chặn trang (app) thiếu PageGate)".

## 1. Docs – yêu cầu

**Mục tiêu:** Rào PageGate không còn lọt các ca regex bỏ sót.

**Phạm vi:**
- Đọc file bằng `typescript` (AST) thay cho regex / chỉ số chuỗi.
- Bắt: import `as`, import không dùng, JSX trong component phụ, hai khối `<PageGate>` rời nhau, `generateMetadata` khai sau component, not-found / error kéo context của shell qua import gián tiếp.
- Nhánh xếp chồng trên `feat/T073-page-metadata` (cùng file test).

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] Mỗi lỗ hổng ở T106 có một ca mã mẫu chứng minh bị bắt.
- [x] Bảy trang và not-found / error hiện tại vẫn đạt.
- [x] typecheck, lint, test xanh.

**Tài liệu bị ảnh hưởng:** không

## 2. Kế hoạch từng phần

Cỡ: nhỏ (code ≤ 3 file, không migration)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Viết lại test bằng AST + ca tự kiểm | `src/app/(app)/pages-gated.test.ts` | Claude tự làm | 37 test (11 ca tự kiểm mới) |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `test(T078): P1` | 37 test (11 ca tự kiểm mới) | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| — | — | — | không có phát hiện | — |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| — | Không có phát hiện cần sửa | — |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Rào PageGate dùng AST và có ca mã mẫu cho từng lỗ hổng; not-found / error được quét theo cả import gián tiếp.

**Pull Request:** điền khi mở PR.
