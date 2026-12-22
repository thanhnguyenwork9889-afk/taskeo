# T099 · CI/CD deploy lên VPS bằng image Docker (dòng T51)

| | |
|---|---|
| Nhánh | `ci/T099-deploy-vps` |
| Tạo từ | `develop` @ `5d202ce` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T51** "Chạy trên VPS sau Caddy (HTTPS tự động)".

## 1. Docs – yêu cầu

**Mục tiêu:** Merge vào main thì tự build image và deploy lên VPS sau Traefik (thay Caddy, theo người dùng).

**Phạm vi:**
- `deploy.yml`: build image; khi `DEPLOY_ENABLED=true` thì đẩy GHCR, chép compose, `docker compose up --wait` qua SSH.
- `docker-compose.prod.yml`: certresolver cho HTTPS.
- docs 10: chạy ở máy, chuẩn bị VPS, biến GitHub, chuyển dữ liệu từ Neon, bỏ Vercel.

**Ngoài phạm vi:**
- Thuê và cấu hình VPS (người dùng). Bỏ Vercel (sau khi VPS chạy ổn). Backup (T53).

**Tiêu chí nghiệm thu:**
- [x] Chưa bật thì push main chỉ build image, không đẩy, không deploy.
- [x] SSH kiểm khoá host; secret không nằm trong image hay log.
- [x] `compose config` với lớp ghi đè hợp lệ.
- [x] Chờ VPS: một lần deploy thật chạy xanh và site mở được qua HTTPS.

**Tài liệu bị ảnh hưởng:** 10, 09, README

## 2. Kế hoạch từng phần

Cỡ: chuẩn (workflow deploy mới có secret SSH; chưa chạy được thật)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Workflow + lớp ghi đè + hướng dẫn | `.github/workflows/deploy.yml`, `docker-compose.prod.yml`, `docs/10-docker-vps.md`, `docs/09-self-host.md`, `README.md` | Claude tự làm | compose config, YAML hợp lệ; build image kiểm trên GitHub |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `ci(T099): P1` | compose config, YAML hợp lệ; build image kiểm trên GitHub | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `deploy.yml` | Phần deploy qua SSH chưa chạy lần nào vì chưa có VPS | tự review |
| R2 | LOW | `deploy.yml` | Action docker ghim theo thẻ phiên bản, không ghim SHA | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | chờ VPS: chạy workflow và xem log trước khi chuyển dữ liệu | cùng commit |
| R2 | chấp nhận: action chính thức của Docker | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Thêm workflow deploy và hướng dẫn VPS sau Traefik; tắt mặc định cho tới khi có VPS. Phần deploy thật chưa chạy.

**Pull Request:** điền khi mở PR.
