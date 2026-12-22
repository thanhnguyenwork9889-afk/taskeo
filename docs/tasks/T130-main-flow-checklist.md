# T130 · Kiểm thử luồng chính (dòng T48)

| | |
|---|---|
| Nhánh | `docs/T130-main-flow-checklist` |
| Tạo từ | `develop` @ `e1f5c39` |
| Trạng thái | 3-build |
| Ngày tạo | 2026-12-23 |

Nguồn: sheet nhiệm vụ, dòng **T48** "Kiểm thử luồng chính (Playwright hoặc checklist test tay)".

## 1. Docs – yêu cầu

**Mục tiêu:** có một checklist test tay dùng lại được cho mỗi lần release, và chạy đủ nó một lần trên production.

**Phạm vi:**
- `docs/checklists/T48-kiem-thu-luong-chinh.md`: đăng nhập, không gian, dự án, công việc, đẩy hạn chót lên Calendar, tài liệu Drive, tổng quan, lịch, tìm kiếm, điện thoại 375px, dọn dữ liệu.
- Chạy trên production bằng trình duyệt trong app, chỉ với dữ liệu thử `KT48`.
- Lỗi tìm thấy: ghi cách tái hiện, sửa có test.

**Ngoài phạm vi:**
- Playwright (người dùng chọn checklist test tay).
- Gửi email, ngắt kết nối Google, đụng dữ liệu thật.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [ ] Mỗi mục trong checklist có bước làm và kết quả mong đợi.
- [ ] Mỗi mục có kết quả của lần chạy 1, thấy tận mắt; mục không kiểm được có lý do.
- [ ] Mọi lỗi tìm thấy đã sửa, có test; typecheck, lint, test, build xanh.
- [ ] Không còn dữ liệu `KT48` trong app, Drive, Calendar.

**Tài liệu bị ảnh hưởng:** không

## 2. Kế hoạch từng phần

Cỡ: nhỏ (chỉ tài liệu; tìm thấy lỗi code thì xếp lại cỡ theo chỗ sửa)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Viết checklist | `docs/checklists/T48-kiem-thu-luong-chinh.md` | tự làm | — |
| P2 | Chạy checklist trên production, ghi kết quả, dọn `KT48` | như trên | tự làm | — |
| P3 | Sửa lỗi tìm thấy (nếu có) | tuỳ lỗi | tuỳ vùng file | theo lỗi |

Rủi ro / phụ thuộc:
- Cần người dùng đăng nhập Taskeo và Google trong trình duyệt của app.

Duyệt kế hoạch: ☑ bỏ qua (`--yes`)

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
