# T000 · Tên nhiệm vụ

| | |
|---|---|
| Nhánh | `loai/T000-slug` |
| Tạo từ | `develop` @ `<commit>` |
| Trạng thái | 1-docs · 2-plan · 3-build · 4-review · 5-fix · 6-rereview · 7-final · done |
| Ngày tạo | YYYY-MM-DD |

Nguồn: sheet nhiệm vụ, dòng **T<xx>** "<tên dòng>" · hoặc: không có dòng trong sheet (<lý do / người dùng đề nghị>).

## 1. Docs – yêu cầu

**Mục tiêu:**

**Phạm vi:**
-

**Ngoài phạm vi:**
-

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được trước khi merge):
- [ ]

**Tài liệu bị ảnh hưởng:** (01 môi trường · 02 Google · 03 DB · 04 kiến trúc · 06 API · không)

## 2. Kế hoạch từng phần

Cỡ: nhỏ · chuẩn · lớn (lý do một dòng; xem `docs/07-workflow.md`, mục *Cỡ nhiệm vụ*)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | | | | |

Rủi ro / phụ thuộc:
-

Duyệt kế hoạch: ☐ chờ · ☐ người dùng đã duyệt (ngày) · ☐ bỏ qua (`--yes`) · ☐ không cần duyệt (cỡ nhỏ / chuẩn)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | Bộ kiểm (nhanh: typecheck, lint, db:check, test · đủ: thêm build) |
|---|---|---|---|
| P1 | | | |

## 4. Review code

Reviewer đã chạy:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | | | | |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa / sai: bằng chứng / bỏ theo người dùng (ngày): lý do | |

Bộ kiểm sau khi sửa:

## 6. Review lại

Vòng 1:

## 7. Final

**Tóm tắt:**

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:**

**Bộ kiểm đủ trước khi merge:**

**Sheet nhiệm vụ:** dòng T<xx> chuyển `Xong` sau khi merge · hoặc: không có dòng

**Còn việc dở:** không (luật `.claude/rules/no-deferred-work.md`; việc người dùng cho bỏ ghi "bỏ theo người dùng (ngày): lý do").
