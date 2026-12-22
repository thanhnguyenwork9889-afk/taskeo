# 10 · Docker, Traefik và deploy lên VPS

Chạy Taskeo bằng Docker sau Traefik (T098), tự deploy bằng GitHub Actions (T099). **Vercel vẫn là production** cho tới khi VPS chạy ổn; lúc chuyển xem mục 4.

| File | Việc |
|---|---|
| `Dockerfile` | Đích `runner` (app, Next `standalone`, user `node`) và `migrator` (`db:check` + `prisma migrate deploy`) |
| `docker-compose.yml` | `app`, `migrate`, `backup`, `db` (Postgres 17). Chỉ `app` vào network `traefik_proxy`; không mở cổng ra host |
| `docker-compose.prod.yml` | Ghi đè cho VPS: chứng chỉ thật qua `certresolver` |
| `.env.docker.example` | Mẫu biến; sao thành `.env.docker` |
| `.github/workflows/deploy.yml` | Build image; khi bật thì đẩy GHCR và deploy qua SSH |

## 1. Chạy ở máy

Cần Docker và một Traefik đang chạy với network `traefik_proxy`, entrypoint `https`.

```powershell
copy .env.docker.example .env.docker
docker compose --env-file .env.docker up -d --build
docker compose --env-file .env.docker ps
```

- Thêm `127.0.0.1 taskeo.local.dev` vào `C:\Windows\System32\drivers\etc\hosts`, mở https://taskeo.local.dev.
- Đăng nhập Google: thêm redirect URI `https://taskeo.local.dev/api/auth/callback/google` vào OAuth client. Google không nhận đuôi giả như `.test`.
- Database ở đây là Postgres trong compose, **tách hẳn** Neon: trống lúc đầu.
- Dừng: `docker compose --env-file .env.docker down` (thêm `-v` là **xoá** dữ liệu).

## 2. Chuẩn bị VPS (một lần)

1. Cài Docker + plugin compose. Tạo user riêng cho deploy, cho vào nhóm `docker` (nhóm này có quyền tương đương root trên máy).
2. Chạy Traefik với network `traefik_proxy`, entrypoint `http` chuyển sang `https`, và một `certResolver` Let's Encrypt tên `letsencrypt` (tên khác thì đặt `TRAEFIK_CERT_RESOLVER` trong `.env.docker`). Không mở dashboard Traefik không mật khẩu ra Internet.
3. Trỏ bản ghi DNS của domain về IP VPS; mở cổng 80, 443 (và SSH).
4. Tạo thư mục `~/taskeo`, đặt file `.env.docker` (quyền `600`): `APP_DOMAIN` là domain thật, mật khẩu DB và `AUTH_SECRET` mới.
5. Google Cloud: thêm redirect URI `https://<domain>/api/auth/callback/google`; cập nhật trang chủ / privacy ở consent screen nếu đổi domain.

## 3. Bật deploy tự động

GitHub → **Settings → Secrets and variables → Actions**:

| Loại | Tên | Giá trị |
|---|---|---|
| Secret | `VPS_HOST`, `VPS_USER` | Địa chỉ và user SSH |
| Secret | `VPS_SSH_KEY` | Private key riêng cho deploy (public key nằm ở `~/.ssh/authorized_keys` trên VPS) |
| Secret | `VPS_KNOWN_HOSTS` | Kết quả `ssh-keyscan -t ed25519 <host>`; đối chiếu fingerprint với VPS trước khi dán |
| Secret | `SENTRY_AUTH_TOKEN` | Tuỳ chọn |
| Variable | `NEXT_PUBLIC_SENTRY_DSN` | Tuỳ chọn |
| Variable | `VPS_PATH` | Tuỳ chọn, mặc định `taskeo` |
| Variable | `DEPLOY_ENABLED` | `true` để bật. Để trống thì push `main` chỉ build |

Sau đó mỗi lần merge vào `main`: build → đẩy `ghcr.io/<chủ repo>/taskeo:<sha>` và `taskeo-migrate:<sha>` → chép compose lên VPS → `migrate` chạy trước → `app` khởi động, chờ healthy. Nên tạo environment `production` (Settings → Environments) và bật *Required reviewers* nếu muốn bấm duyệt trước khi deploy.

**Quay lại bản cũ:** trên VPS, đặt `APP_IMAGE` và `MIGRATE_IMAGE` sang sha cũ rồi `up -d --no-build` (cần `docker login ghcr.io` vì package mặc định riêng tư). Migration chỉ đi tới, nên giữ luật "thêm trước, xoá sau" ([03-database.md](03-database.md)).

## 4. Chuyển production từ Vercel + Neon sang VPS

Làm theo thứ tự, trong một khung giờ ít dùng:

1. **Sao lưu Neon** (`pg_dump -Fc "<DIRECT_URL của Neon>" -f taskeo.dump`).
2. Trên VPS, đặt `TOKEN_ENCRYPTION_KEY` **giống hệt** khoá đang dùng trên Vercel. Khoá khác thì mọi token Google trong database không giải mã được.
3. Chỉ khởi động database (`docker compose --env-file .env.docker up -d db`), rồi nạp: `docker compose --env-file .env.docker exec -T db pg_restore -U <DB_USER> -d <DB_NAME> --no-owner < taskeo.dump`.
4. Deploy, đăng nhập thử, kiểm dữ liệu và kết nối Drive / Lịch / Gmail.
5. Ổn rồi mới bỏ Vercel: xoá project trên Vercel, `vercel.json`, `scripts/vercel-build*.mjs` (và test của chúng), cập nhật docs 08. Giữ Neon thêm vài tuần phòng cần quay lại.

Trước khi chuyển dữ liệu thật: cấu hình chép backup ra ngoài máy (mục 5) và thử khôi phục một lần.

## 5. Backup và khôi phục (T100)

Service `backup` (`docker/backup.sh`) chạy `pg_dump -Fc` mỗi ngày lúc `BACKUP_HOUR` (UTC, mặc định 20 = 03:00 giờ Việt Nam), giữ `BACKUP_KEEP_DAYS` ngày (mặc định 14) trong volume `db-backups`; có thêm một bản ngay khi khởi động (nếu 24 giờ qua chưa có) và một bản trước mỗi lần deploy. `docker compose ps` báo `unhealthy` khi 26 giờ không có bản mới; xem lý do bằng `logs backup`.

Các lệnh dưới đây thêm `--env-file .env.docker` (và `-f docker-compose.yml -f docker-compose.prod.yml` trên VPS):

```bash
docker compose exec backup backup.sh once          # backup ngay
docker compose exec backup ls -l /backups          # xem các bản
docker compose cp backup:/backups ./backups-copy   # lấy ra khỏi volume
```

**Khôi phục** (ghi đè database hiện tại, trong một transaction: lỗi thì không đổi gì):

```bash
docker compose stop app
docker compose exec backup pg_restore --clean --if-exists --no-owner --exit-on-error --single-transaction -d taskeo /backups/taskeo-<thời điểm>.dump
docker compose start app
```

(`-d` là tên database, đúng bằng `DB_NAME`.)

**Chép ra ngoài máy.** Backup nằm cùng VPS thì mất VPS là mất cả hai; `docker compose down -v` cũng **xoá** volume backup. Đặt `BACKUP_REMOTE` và cấu hình rclone:

1. `docker compose run --rm --no-deps --entrypoint rclone backup config` (tạo remote, ví dụ Google Drive / S3 / B2; thêm một remote kiểu **crypt** bọc ngoài để mã hoá, vì bản dump chứa dữ liệu người dùng).
2. Thư mục `./rclone` phải cho uid 70 ghi: `sudo chown -R 70:70 rclone && sudo chmod 700 rclone`.
3. Đặt `BACKUP_REMOTE="<remote>:taskeo"` trong `.env.docker`, `up -d backup`, chạy `backup.sh once` và kiểm thấy file ở kho ngoài.

rclone chỉ chép thêm, **không** xoá bản cũ ở kho ngoài: đặt quy tắc hết hạn ở phía kho.

**Database không đủ để khôi phục một mình:** giữ riêng (trình quản lý mật khẩu) file `.env.docker`, nhất là `TOKEN_ENCRYPTION_KEY`; mất khoá thì mọi token Google trong bản backup không giải mã được. Diễn tập khôi phục ít nhất vài tháng một lần.
