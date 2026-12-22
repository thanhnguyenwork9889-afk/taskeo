# T100 · Backup Postgres định kỳ trong Docker (dòng T53)

| | |
|---|---|
| Nhánh | `chore/T100-db-backup` |
| Tạo từ | `develop` @ `b7b4566` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T53** "Backup DB định kỳ".

## 1. Docs – yêu cầu

**Mục tiêu:** Database trên VPS được sao lưu hằng ngày, khôi phục được, và chép được ra ngoài máy.

**Phạm vi:**
- `docker/backup.sh` + đích `backup` trong Dockerfile + service `backup`.
- pg_dump hằng ngày, kiểm đọc lại, giữ N ngày, healthcheck, rclone tuỳ chọn.
- Deploy: build image backup, backup trước khi migration chạy.
- docs 10 mục Backup và khôi phục.

**Ngoài phạm vi:**
- Neon (production hiện tại) đã có PITR (T69). Cấu hình kho ngoài thật (cần tài khoản của người dùng).

**Tiêu chí nghiệm thu:**
- [x] Backup tạo file đọc lại được; lỗi trả mã khác 0 và không để file dở.
- [x] Khôi phục vào database trống và đè lên database thật trả đúng dữ liệu.
- [x] Bản cũ hơn số ngày giữ bị xoá; remote lỗi báo lỗi, bản ở máy còn.
- [x] Cổng DB không mở; file dump quyền 600.

**Tài liệu bị ảnh hưởng:** 10

## 2. Kế hoạch từng phần

Cỡ: chuẩn (đụng dữ liệu người dùng (dump); không đổi code app)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Script + service + diễn tập | `docker/backup.sh`, `Dockerfile`, `docker-compose.yml`, `.env.docker.example`, `deploy.yml`, docs 10 | Claude tự làm | chạy thật: backup, khôi phục, sai mật khẩu, remote lỗi, dọn bản cũ |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `chore(T100): P1` | chạy thật: backup, khôi phục, sai mật khẩu, remote lỗi, dọn bản cũ | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `backup.sh` | Chưa chép ra kho ngoài thật (mới thử remote kiểu thư mục và remote sai) | tự review |
| R2 | LOW | `docker-compose.yml` | Bản dump không tự mã hoá | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | người dùng cấu hình rclone theo docs 10 mục 5 khi có VPS | cùng commit |
| R2 | docs yêu cầu remote crypt khi chép ra ngoài; trên máy quyền 600 | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Thêm service backup chạy pg_dump hằng ngày, đã diễn tập khôi phục ở máy; chép ra ngoài cần người dùng cấu hình rclone.

**Pull Request:** điền khi mở PR.
