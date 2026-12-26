# T133 · Chưa có không gian thì không hiện form tạo mới

| | |
|---|---|
| Nhánh | `fix/T133-create-needs-space` |
| Tạo từ | `develop` @ `912f9bd` |
| Trạng thái | done |
| Ngày tạo | 2026-12-26 |

Nguồn: không có dòng trong sheet (người dùng báo trong chat ngày 2026-12-26, kèm ảnh chụp).

## 1. Docs – yêu cầu

**Mục tiêu:** chưa có không gian nào thì nút "Tạo mới" nói rõ cần làm gì, không mở form không gửi được.

**Phạm vi:**
- Hộp tạo công việc, dự án và tài liệu (demo) hiện thông báo "Bạn chưa có không gian nào" thay cho form.
- Dùng chung một thông báo với hộp tạo tài liệu / gắn file Drive; có nút "Tạo không gian".

**Ngoài phạm vi:**
- Rút gọn ô Không gian / Dự án khi đã có không gian.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Chưa có không gian → hộp tạo công việc / dự án hiện thông báo, không có ô Tên và nút "Tạo mới".
- [x] Bấm "Tạo không gian" → mở form tạo không gian; Hủy thì focus về nút đã mở hộp thoại.
- [x] Đang gõ mà không gian cuối bị xoá ở nơi khác → form và tên đã gõ còn nguyên.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc

## 2. Kế hoạch từng phần

Cỡ: nhỏ (chỉ client). Một phần: `NoSpacesNotice` và `useKeepForm` ở `shared/`, dùng trong `create-dialog.tsx`, `create-doc-dialog.tsx`, `attach-doc-dialog.tsx`.

## 3. Thực hiện + kiểm thử

Test viết trước và đỏ (5 ca), sau khi sửa thì xanh. typecheck, lint, test (6467), build đều xanh.

Thử tay ở chế độ demo (trình duyệt), workspace rỗng: bấm "Tạo mới" ở trang Lịch → hiện thông báo; bấm "Tạo không gian" → mở form tạo không gian, con trỏ ở ô Tên. Lần thử này trước khi sửa R1; sau đó kiểm bằng test.

## 4. Review code

Reviewer đã chạy: `layer-reviewer`

| # | Mức | File | Vấn đề |
|---|---|---|---|
| R1 | MEDIUM | `create-dialog.tsx` | Không gian xuất hiện khi thông báo đang mở → `Modal` bị dựng lại, đóng hộp thì mất focus |

## 5. Fix bug

R1: đã sửa, thông báo và form dùng chung một `Modal`; trạng thái đang gửi chuyển lên `StoreCreateDialog`. Test viết trước và đỏ, sau khi sửa thì xanh.

## 6. Review lại

Claude tự đọc lại diff của R1 (không chạy lại reviewer): không có phát hiện mới. typecheck, lint, test (6468), build chạy lại đều xanh.

## 7. Final

**Tóm tắt:** chưa có không gian thì mọi hộp tạo mới hiện cùng một thông báo kèm nút "Tạo không gian", thay cho form không gửi được.

**Tiêu chí nghiệm thu:** đạt cả ba (mục 1).
