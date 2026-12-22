# 09 · Tự host Taskeo

Taskeo là mã nguồn mở (giấy phép **MIT**, xem [LICENSE](../LICENSE)). Bản này hướng dẫn dựng một bản riêng cho bạn: một người dùng hoặc vài người quen. Chi tiết từng bước đã có ở các tài liệu khác, ở đây chỉ nối chúng thành một đường đi.

> **Đã kiểm thật chỉ trên Vercel + Neon** (cách tác giả đang chạy). Docker đã chạy thử ở máy local ([10-docker-vps.md](10-docker-vps.md)), chưa chạy trên VPS thật; chạy Node trực tiếp ở mục 6 **chưa được kiểm thử**: nếu gặp lỗi, hãy mở issue.

## 0. Thử trước ở chế độ demo (không cần gì cả)

```powershell
git clone https://github.com/thanhnguyenwork9889-afk/taskeo.git
cd taskeo
npm install
npm run dev
```

Cần Node 24 (`nvm use 24.11.1`). Chưa có `.env.local` thì app chạy **chế độ demo**: dữ liệu mẫu lưu trên trình duyệt, không đăng nhập, không có Google. Để dùng thật (đăng nhập Google, Drive, Calendar) làm tiếp các mục dưới.

## 1. Chuẩn bị

| Cần | Ghi chú |
|---|---|
| Node 24 | `engines` trong `package.json` |
| PostgreSQL | Dự án dùng [Neon](https://neon.tech) (gói miễn phí đủ). Postgres nào cũng được, nhưng chỉ Neon được kiểm thử |
| Tài khoản Google + một project Google Cloud | Để có OAuth client (đăng nhập, Drive, Calendar) |
| Nơi chạy | Vercel (đã kiểm), hoặc máy chủ Node (chưa kiểm, mục 6) |

## 2. Database

Tạo database Postgres, lấy hai chuỗi kết nối: `DATABASE_URL` (có pooling, ứng dụng dùng) và `DIRECT_URL` (không pooling, Prisma CLI dùng để migrate). Cách lấy trên Neon, và cách tách database dev / production: [03-database.md](03-database.md).

## 3. Google Cloud

Làm theo [02-google-cloud.md](02-google-cloud.md) và [08-deploy.md](08-deploy.md) mục 3. Tóm tắt:

1. Tạo project, bật **Google Drive API**, **Google Calendar API**, **Gmail API** (thẻ Gmail; bỏ qua nếu không cần) và **Google Picker API** nếu muốn nút "Gắn file từ Drive".
2. **OAuth consent screen**: loại External; thêm scope `drive.file`, `calendar.readonly`, `calendar.events`, `gmail.labels` (chỉ đọc số thư chưa đọc, non-sensitive). Để ở chế độ *Testing* thì chỉ các *test user* bạn thêm đăng nhập được và refresh token hết hạn sau 7 ngày; chuyển *In production* thì cần trang chính sách / điều khoản (app đã có `/privacy`, `/terms`) và có thể bị Google yêu cầu xác minh.
3. **Credentials → OAuth client ID** (Web application). Redirect URI: `http://localhost:3000/api/auth/callback/google` cho máy local, và `https://<domain của bạn>/api/auth/callback/google` cho production (đúng từng ký tự, không có `/` cuối).
4. (Tuỳ chọn) API key cho Picker, giới hạn theo HTTP referrer và theo Google Picker API.

## 4. Biến môi trường

Sao `.env.example` thành `.env.local` (máy local) hoặc đặt trong bảng biến của nơi chạy (mẫu: `.env.production.example`). Đủ **5 biến** thì app vào chế độ `configured`; có một phần thì bị chặn (`misconfigured`), không lặng lẽ rơi về demo.

| Biến | Lấy ở đâu |
|---|---|
| `DATABASE_URL`, `DIRECT_URL` | Mục 2 |
| `AUTH_SECRET` | `npx auth secret` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | OAuth client, mục 3 |
| `TOKEN_ENCRYPTION_KEY` | `openssl rand -base64 32` (đúng 44 ký tự base64). **Cất giữ cẩn thận**: mất khoá thì mọi người dùng phải đăng nhập / cấp quyền lại; cách đổi khoá: [08-deploy.md](08-deploy.md) mục 8 |
| `NEXT_PUBLIC_APP_ENV` | `development` hoặc `production` (đặt tường minh) |
| `GOOGLE_PICKER_API_KEY`, `GOOGLE_CLOUD_PROJECT_NUMBER` | Tuỳ chọn, cho Picker |
| `NEXT_PUBLIC_SENTRY_DSN` | Tuỳ chọn, theo dõi lỗi; để trống thì tắt |

Mô tả đầy đủ từng biến và ba chế độ chạy: [01-environment.md](01-environment.md).

## 5. Dựng database và chạy ở máy

```powershell
npm run db:deploy     # áp migration (prisma migrate deploy) lên database trong .env.local
npm run dev
```

Mở http://localhost:3000, đăng nhập bằng một tài khoản Google đã thêm làm test user. Lần đầu có thể phải bấm "Kết nối Google Drive" / "Kết nối Google Calendar" để cấp thêm quyền (app xin quyền theo từng bước, không xin hết ngay từ đầu).

## 6. Chạy production

### Vercel (đã kiểm)

Làm đúng [08-deploy.md](08-deploy.md): import repo, đặt biến, domain, redirect URI production. `vercel.json` đặt lệnh build là `node scripts/vercel-build.mjs`: ở production nó kiểm migration (`db:check`), áp migration rồi build; chỉ deploy từ nhánh `main`.

### Docker sau Traefik (khuyên dùng khi tự host)

Xem [10-docker-vps.md](10-docker-vps.md): `docker compose` gồm app, Postgres và bước migration.

### Máy chủ Node khác (chưa kiểm)

```powershell
npm ci
npm run db:check      # chặn migration phá dữ liệu chưa đánh dấu
npm run db:deploy     # áp migration
npm run build
npm start             # cổng 3000; đặt sau reverse proxy HTTPS (Caddy, nginx)
```

Lưu ý: đặt `NEXT_PUBLIC_APP_ENV=production` **trước** `npm run build` (giá trị được nhúng lúc build); app phải chạy sau HTTPS; và nếu Auth.js báo `UntrustedHost` sau reverse proxy thì đặt thêm `AUTH_TRUST_HOST=true` (trên Vercel không cần). Các script `vercel-build*.mjs` chỉ dành cho Vercel.

## 7. Giới hạn cần biết

- Mỗi người dùng tối đa 2000 công việc, 200 không gian (xem `src/shared/constants/limits.ts`); lớp workspace tải toàn bộ lúc vào app.
- App chỉ làm việc với file Drive mà nó tạo hoặc người dùng chọn (scope `drive.file`), chỉ đọc / ghi lịch `primary`.
- Chưa có thông báo ra ngoài app (email, push), chưa chạy ngoại tuyến.
- Quy trình phát triển (nhánh, Pull Request, test, CI): [07-workflow.md](07-workflow.md); cấu trúc mã: [04-architecture.md](04-architecture.md).

## Đóng góp

Pull Request vào nhánh `develop`, đã qua `npm run typecheck`, `npm run lint`, `npm test`. Báo lỗ hổng: [SECURITY.md](../SECURITY.md).
