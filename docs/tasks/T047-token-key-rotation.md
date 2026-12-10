# T047 · Cất giữ TOKEN_ENCRYPTION_KEY production + quy trình đổi khoá

| | |
|---|---|
| Nhánh | `feat/T047-token-key-rotation` |
| Tạo từ | `develop` @ `1f2b917` |
| Trạng thái | 1-docs |
| Ngày tạo | 2026-12-09 |

Đổi mã: trước là T046 (nhánh `feat/T046-token-key-rotation`), đổi ngày 2026-12-10 vì mã T044 trùng với một nhiệm vụ khác đã merge vào develop (`2f312a3`, dòng sheet T112), nên ba nhiệm vụ T044–T046 của đợt này lùi một số (T044→T045, T045→T046, T046→T047). Commit cũ vẫn mang mã T046.

Nguồn: sheet nhiệm vụ, dòng **T74**.

## 1. Docs – yêu cầu

**Mục tiêu:** Đổi khoá không bắt đăng nhập lại: decrypt thử khoá hiện tại rồi TOKEN_ENCRYPTION_KEY_PREVIOUS; script mã hoá lại mọi token trong DB bằng khoá mới; docs cất khoá ở trình quản lý mật khẩu + từng bước đổi khoá (quyết định người dùng 2026-12-09).

**Phạm vi:**
-

**Ngoài phạm vi:**
-

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [ ]

**Tài liệu bị ảnh hưởng:** (01 môi trường · 02 Google · 03 DB · 04 kiến trúc · 06 API · không)

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | | | | |

Rủi ro / phụ thuộc:
-

Duyệt kế hoạch: ☐ chờ · ☐ người dùng đã duyệt (ngày) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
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
| R1 | đã sửa / bỏ qua: lý do | |

Kết quả 4 lệnh sau khi sửa:

## 6. Review lại

Vòng 1:

## 7. Final

**Tóm tắt:**

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:**

**Merge vào develop:** commit `<hash>`, ngày

**Sheet nhiệm vụ:** dòng T<xx> sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo) · hoặc: không có dòng

**Việc để sau:**
-
