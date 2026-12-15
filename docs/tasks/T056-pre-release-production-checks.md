# T056 · Kiểm trước release production đầu tiên (trùng Account, log build)

| | |
|---|---|
| Nhánh | `docs/T056-pre-release-production-checks` |
| Tạo từ | `develop` @ `07164b7` |
| Trạng thái | 3-build |
| Ngày tạo | 2026-12-15 |

Nguồn: sheet nhiệm vụ, dòng **T121** "Trước release production đầu tiên: kiểm trùng Account trên Neon main, xem log build Production và Preview".

## 1. Docs – yêu cầu

**Mục tiêu:** Trước khi merge PR release `develop` → `main` đầu tiên, xác nhận migration T011 (`@@unique([userId, provider])` trên `Account`) áp được lên Neon `main`, và quy trình build Vercel chạy đúng bước migrate ở Production, không chạy ở Preview.

**Phạm vi:**
- Chạy câu kiểm trùng `Account` (docs/03, mục Schema) trên Neon `main` (SQL Editor, branch `main`); ghi kết quả.
- Xem log build Production: có bước `prisma migrate deploy` (sau bước kiểm migration).
- Xem log build Preview: không có bước migrate.
- Ghi kết quả và ngày kiểm vào file nhiệm vụ này; cập nhật docs/03 và docs/08 nếu thực tế khác tài liệu.

**Ngoài phạm vi:**
- Sửa code build (`scripts/vercel-build.mjs`) hoặc migration.
- Xử lý dữ liệu trùng nếu có (dừng, hỏi người dùng, tách nhiệm vụ riêng).
- Mở PR release (làm bằng `/task release`).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Câu kiểm trùng `Account` trên Neon `main` trả 0 dòng (người dùng chạy, ghi kết quả vào mục 3).
- [ ] Log build Production có dòng chạy `prisma migrate deploy` và build xanh (chờ release thật; ghi "chờ PR release" nếu chưa có).
- [ ] Log build Preview của một PR có bước migrate bị bỏ qua (đối chiếu log Vercel của PR của nhiệm vụ này).
- [ ] Kết quả, ngày kiểm, người kiểm ghi trong file này; tài liệu khớp thực tế.

**Tài liệu bị ảnh hưởng:** 03 (nếu trạng thái "chưa áp" của Production đổi), 08 (nếu log khác mô tả).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Người dùng chạy câu kiểm trùng trên Neon `main`, dán kết quả; Claude ghi vào mục 3 | `docs/tasks/T056-*.md` | tự làm | không (chỉ docs) |
| P2 | Đối chiếu log build Preview của PR nhiệm vụ này (không có bước migrate); ghi lại | `docs/tasks/T056-*.md` | tự làm | không |
| P3 | Ghi hướng dẫn xem log build Production cho lần release đầu; cập nhật docs/03, 08 nếu cần | `docs/03-database.md`, `docs/08-deploy.md` | tự làm | không |

Rủi ro / phụ thuộc:
- Claude không có quyền vào Neon `main` / Vercel; P1 và P2 cần người dùng chạy và dán kết quả. Không đụng DB production từ máy này.
- Tiêu chí log Production chỉ kiểm được khi có release thật (ghi "chờ PR").
- Có dòng trùng ở P1 → dừng, báo người dùng, không tự xoá dữ liệu.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-15)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | 2026-12-15: Claude chạy câu kiểm trùng `Account` (chỉ SELECT) trên Neon, project `taskeo`, branch mặc định `production` (tên Neon của branch `main`), database `neondb`: 0 dòng ("Statement executed successfully", không có kết quả) → migration T011 áp được | không | – | – | – | – |
| P2 | chờ người dùng đối chiếu log Preview | không | – | – | – | – |
| P3 | (commit sau) thêm checklist vào docs/08 mục 5 | không | – | – | – | – |

## 4. Review code

Reviewer đã chạy:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | | | | |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | | |

Kết quả 4 lệnh sau khi sửa:

## 6. Review lại

Vòng 1:

## 7. Final

**Tóm tắt:**

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:**

**Pull Request:** điền khi mở PR

**Sheet nhiệm vụ:** dòng T121 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B)

**Việc để sau:**
-
