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

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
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

| Phần | Commit | Test thêm | typecheck | lint | test | build (chỉ phần cuối; phần trước ghi —) |
|---|---|---|---|---|---|---|
| P1 | | | | | | |

## 4. Review code

Reviewer đã chạy:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | | | | |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa / sai: bằng chứng / bỏ theo người dùng (ngày): lý do | |

Kết quả 4 lệnh sau khi sửa:

## 6. Review lại

Vòng 1:

## 7. Final

**Tóm tắt:**

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:**

**Pull Request:** <link PR vào develop> · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** dòng T<xx> sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo) · hoặc: không có dòng

**Còn việc dở:** không (luật `.claude/rules/no-deferred-work.md`; việc người dùng cho bỏ ghi "bỏ theo người dùng (ngày): lý do").
