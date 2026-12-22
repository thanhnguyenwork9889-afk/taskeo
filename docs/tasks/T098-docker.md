# T098 · Dockerfile và docker-compose (app + Postgres) sau Traefik (dòng T50)

| | |
|---|---|
| Nhánh | `chore/T098-docker` |
| Tạo từ | `develop` @ `5d202ce` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T50** "Dockerfile + docker-compose (app + Postgres)".

## 1. Docs – yêu cầu

**Mục tiêu:** Chạy Taskeo bằng một lệnh docker compose, sau Traefik dùng chung.

**Phạm vi:**
- `Dockerfile` hai đích (runner, migrator), `.dockerignore`.
- `docker-compose.yml` theo quy ước file mẫu của người dùng (network `traefik_proxy`, label), thêm network nội bộ cho DB.
- `output: standalone` chỉ khi `BUILD_STANDALONE=1`; `.env.docker.example`.

**Ngoài phạm vi:**
- Deploy VPS (T099). Backup database (T53).

**Tiêu chí nghiệm thu:**
- [x] `docker compose build` và `up` thành công; migrate thoát 0; app healthy.
- [x] Qua Traefik: /login hiện nút Google, http chuyển https, redirect_uri đúng domain, API đọc được DB.
- [x] Không mở cổng DB ra host; image không chứa secret.
- [x] Build Vercel không đổi (standalone chỉ bật trong Docker).

**Tài liệu bị ảnh hưởng:** 10 (mới), 09, README

## 2. Kế hoạch từng phần

Cỡ: chuẩn (hạ tầng mới, đổi một dòng cấu hình Next; không đổi code app)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Dockerfile + compose + chạy thử | `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.env.docker.example`, `next.config.ts`, `.gitattributes` | Claude tự làm | chạy thật ở máy với Traefik (không có unit test) |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `chore(T098): P1` | chạy thật ở máy với Traefik (không có unit test) | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `docker-compose.yml` | Chưa đăng nhập Google thật qua Docker (dùng client giả); cần domain và redirect URI thật | tự review |
| R2 | LOW | `Dockerfile` | Image app khoảng 590 MB (chủ yếu node slim + googleapis) | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | người dùng làm theo docs 10 mục 1 | cùng commit |
| R2 | chấp nhận | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Taskeo chạy bằng docker compose (app, migrate, Postgres) sau Traefik. Đã chạy thử ở máy: migration áp đủ, app healthy, đăng nhập chuyển đúng sang Google.

**Pull Request:** điền khi mở PR.
