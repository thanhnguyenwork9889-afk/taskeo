# T134 · Dọn code: thư mục route, comment, export thừa, hiệu năng

| | |
|---|---|
| Nhánh | `refactor/T134-project-cleanup` |
| Tạo từ | `develop` @ `ed54145` |
| Trạng thái | 4-review |
| Ngày tạo | 2026-12-26 |

Nguồn: không có dòng trong sheet (người dùng giao trong chat).

## 1. Docs – yêu cầu

**Mục tiêu:** code và test dễ đọc hơn, thư mục hợp lý hơn, bỏ thứ không dùng, sửa chỗ chậm. Hành vi app giữ nguyên.

**Phạm vi:**
- Thư mục: `app/(app)` → `app/(workspace)`, `app/(auth)/login` → `app/login`; `shared/types/types.ts` và `shared/schemas/validation.ts` thành `index.ts`.
- Comment: chỉ giữ phần "vì sao", bỏ mã nhiệm vụ / mã review.
- Bỏ export, type và script không ai dùng (`scripts/dev-create-doc.mjs`).
- Hiệu năng: danh sách công việc, biểu đồ, nạp thư viện Google, truy vấn khi tạo.
- Tách `task-drawer.hook.test.tsx` theo chức năng.

**Ngoài phạm vi:** URL, API, schema DB, giao diện; lịch sử trong `docs/tasks/`.

**Tiêu chí nghiệm thu:**
- [x] Không ca test nào bị bỏ; typecheck, lint, test xanh
- [ ] Build xanh; recharts không nằm trong JS đầu của trang Tổng quan

**Tài liệu bị ảnh hưởng:** 02, 04, 07

## 2. Kế hoạch từng phần

Cỡ: chuẩn (vùng nhạy cảm chỉ đổi comment / export, trừ `core/google/client.ts` đổi import sang cùng class ở `google-auth-library`; không migration).

| Phần | Việc |
|---|---|
| P1 | Đổi thư mục, rút gọn comment bằng codemod (so chuỗi token trước / sau), bỏ export thừa |
| P2 | Hiệu năng |
| P3 | Tách test, dọn mã nhiệm vụ còn sót |

Duyệt kế hoạch: ☑ không cần duyệt (cỡ chuẩn)
