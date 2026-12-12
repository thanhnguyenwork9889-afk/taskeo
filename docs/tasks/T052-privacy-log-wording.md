# T052 · Trang /privacy: mục log khớp với cách ghi log mới (T051)

| | |
|---|---|
| Nhánh | `fix/T052-privacy-log-wording` |
| Tạo từ | `develop` @ `2df7183` |
| Trạng thái | done |
| Ngày tạo | 2026-12-12 |

Nguồn: không có dòng trong sheet (việc để sau của T050 / T051; người dùng yêu cầu "sửa và release").

## 1. Docs – yêu cầu

**Mục tiêu:** mục log và tóm tắt tiếng Anh của `/privacy` mô tả đúng hành vi sau T051, trước khi release T051 lên production.

**Tiêu chí nghiệm thu:**
- [x] Trang nói log của lỗi app xử lý chỉ có tên / mã lỗi, mã nội bộ, vị trí trong code; nêu ngoại lệ lỗi do Next.js tự in.
- [x] typecheck / lint / test / build xanh.

Ngày hiệu lực giữ 12/12/2026 (sửa trong cùng ngày).

## 2. Kế hoạch

Một phần, làm trực tiếp (sửa chữ + một test): `privacy-policy.tsx`, `privacy-policy.test.tsx`. Người dùng yêu cầu làm ngay.

## 3–7. Thực hiện, review, final

Xem commit và Pull Request của nhánh.
