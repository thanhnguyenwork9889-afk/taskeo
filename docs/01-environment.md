# 01 · Môi trường

## Node

Cần **Node 20.9+** (Next.js); `package.json` khai báo `engines.node` = `24.x` để Vercel build bằng Node 24, khớp máy dev. Máy này đang mặc định Node 16 qua nvm-windows, chuyển bằng:

```powershell
nvm use 24.11.1
```

## Cài đặt và chạy

```powershell
npm install
npm run dev
```

Mở http://localhost:3000.

## Hai môi trường

Taskeo có hai môi trường, `development` và `production`, với **hai bộ database, OAuth client và secret riêng**, không dùng chung. Môi trường `development` chỉ chạy ở máy local; Vercel chỉ deploy nhánh `main` (`git.deploymentEnabled` trong `vercel.json`, T063). Không có staging (bỏ ở T003), không dùng Vercel Preview (bỏ ở T063).

| | development | production |
|---|---|---|
| Chạy ở | `npm run dev` trên máy local | Vercel **Production** |
| Nhánh git | bất kỳ | `main` |
| `NEXT_PUBLIC_APP_ENV` | `development` | `production` |
| Biến đặt ở | `.env.local` (mẫu: `.env.example`) | Vercel → Environment Variables → **Production** (mẫu: `.env.production.example`) |
| Database | Neon branch `dev` | Neon branch `main` |
| `AUTH_SECRET`, `TOKEN_ENCRYPTION_KEY`, OAuth client | bộ development (`Taskeo Dev`) | bộ production (`Taskeo`) |
| Đăng nhập Google | redirect URI `http://localhost:3000/api/auth/callback/google` | redirect URI `https://taskeo-zeta.vercel.app/api/auth/callback/google` |
| Chế độ demo | Được (khi không có biến auth nào) | **Không** — thiếu biến là bị chặn |
| Nhận biết | Tiêu đề `Taskeo · Dev`, nhãn "Dev" ở sidebar | Tiêu đề `Taskeo`, không nhãn |

Cách app xác định môi trường (`src/core/app.ts`, hàm `resolveAppEnv`):

1. `NEXT_PUBLIC_APP_ENV` nếu có. Giá trị khác `development` / `production` (kể cả `staging`) → app **dừng với lỗi** (fail fast). Chuỗi rỗng coi như không đặt.
2. Không có thì suy từ `NEXT_PUBLIC_VERCEL_ENV` do Vercel tự cấp: `production` và `preview` → production (`preview` chỉ gặp ở bản tạo tay bằng `vercel deploy`: dự phòng chặt nhất), `development` → development.
3. Không có nữa thì `NODE_ENV=production` → production, còn lại → development.

Lưu ý:

- `NEXT_PUBLIC_*` được nhúng vào bundle **lúc build**, và Vercel chỉ áp biến mới cho **lần deploy mới**. Đổi bất kỳ biến nào trên Vercel cũng phải deploy lại ([08-deploy.md](08-deploy.md#6-deploy-lại-và-kiểm-tra)).
- Đặt `NEXT_PUBLIC_APP_ENV=production` tường minh trên Vercel (Environment Production).
- `npm run build && npm start` chạy với `NODE_ENV=production`. Bản build production **không bao giờ** vào chế độ demo, kể cả khi `NEXT_PUBLIC_APP_ENV=development` (chống đặt nhầm biến trên bản deploy): thiếu biến auth là bị chặn. Muốn xem demo thì dùng `npm run dev`.
- Thiết lập Vercel (người dùng tự làm) theo checklist [08-deploy.md](08-deploy.md).

## Biến môi trường

Sao chép `.env.example` thành `.env.local` rồi điền giá trị. **Không commit `.env.local`.** File mẫu `.env.production.example` chỉ liệt kê biến; giá trị thật đặt trên Vercel, không ghi vào file này.

| Biến | Dùng cho | Hướng dẫn |
|---|---|---|
| `NEXT_PUBLIC_APP_ENV` | Môi trường: `development` / `production` | Mục *Hai môi trường* ở trên |
| `DATABASE_URL` | Postgres trên Neon, chuỗi có pooling (app dùng khi chạy) | [03-database.md](03-database.md) |
| `DIRECT_URL` | Postgres trên Neon, chuỗi trực tiếp (chỉ Prisma CLI: migrate, studio). Không tính vào 5 biến auth | [03-database.md](03-database.md) |
| `AUTH_SECRET` | Auth.js | `npx auth secret` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | OAuth Google | [02-google-cloud.md](02-google-cloud.md) |
| `TOKEN_ENCRYPTION_KEY` | Mã hoá token Google trong DB (32 byte, base64) | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `TOKEN_ENCRYPTION_KEY_PREVIOUS` | **Tuỳ chọn, chỉ trong lúc đổi khoá.** Khoá cũ: app thử nó khi khoá hiện tại không giải mã được, không bao giờ dùng để mã hoá. Không tính vào 5 biến auth; đặt mà sai dạng → lỗi cấu hình khi giải mã. Bỏ đi sau khi chạy `scripts/rotate-token-key.mjs` | [08-deploy.md mục 8](08-deploy.md#8-cất-giữ-và-đổi-token_encryption_key) |
| `TOKEN_REJECT_LEGACY_V1` | **Tuỳ chọn.** Đặt `1` khi script đổi khoá báo không còn giá trị token `v1` (xem [08](08-deploy.md) mục đổi khoá): app ngừng nhận token định dạng cũ `v1` (không gắn AAD). Không đặt = vẫn nhận `v1` để token cũ dùng được tới khi được nâng lên `v2`. |
| `GOOGLE_PICKER_API_KEY` | **Tuỳ chọn.** API key cho Google Picker (gắn file Drive có sẵn, T018). Gửi ra trình duyệt nên phải giới hạn API + referrer. Không tính vào 5 biến auth: thiếu thì chỉ nút Picker báo chưa cấu hình (503 `picker_not_configured`) | [02-google-cloud.md](02-google-cloud.md#gắn-file-có-sẵn-bằng-google-picker-t018) |
| `GOOGLE_CLOUD_PROJECT_NUMBER` | **Tuỳ chọn.** Project number (chỉ chữ số) của project chứa OAuth client: app ID của Picker, để quyền `drive.file` trên file được chọn gắn đúng app | [02-google-cloud.md](02-google-cloud.md#gắn-file-có-sẵn-bằng-google-picker-t018) |
| `NEXT_PUBLIC_SENTRY_DSN` | **Tuỳ chọn.** DSN của project Sentry (T062). Để trống hoặc không phải `https:` → Sentry tắt hẳn. Nhúng vào bundle trình duyệt lúc build. Không tính vào 5 biến auth | [08-deploy.md mục 10](08-deploy.md#10-theo-dõi-lỗi-bằng-sentry-t062) |
| `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` | Do Vercel tự cấp khi bật *Automatically expose System Environment Variables*; dùng làm phiên bản (`release`) của sự kiện Sentry. Không tự đặt | — |

Danh sách biến và cách đọc chúng nằm ở `src/core/env.ts`.

## Ba chế độ chạy

| Chế độ | Khi nào | Hành vi |
|---|---|---|
| `demo` | Môi trường development, chạy `npm run dev` (không phải bản build production) và không có biến auth nào | Dữ liệu mẫu, lưu trên trình duyệt (localStorage), không cần đăng nhập |
| `configured` | Đủ cả 5 biến auth | Bật đăng nhập Google |
| `misconfigured` | Có một phần, thiếu một phần; hoặc production mà thiếu biến | **Chặn truy cập** (không lặng lẽ rơi về demo). Ở development, trang `/login` nêu tên các biến còn thiếu; ở production chỉ hiện thông báo chung |

Chế độ tính bằng hàm thuần `resolveAuthMode` trong `src/core/env.ts`.

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Build production |
| `npm run typecheck` | Kiểm tra TypeScript |
| `npm run lint` | ESLint (gồm cả luật ranh giới giữa các lớp) |
| `npm test` | Unit test (Vitest) cho `src/**/*.test.ts` |
| `npm run db:*` | Prisma: migrate / status / studio (branch `dev`), deploy (production, build Production tự chạy từ T049), check (kiểm migration, không chạm DB) — xem [03-database.md](03-database.md#script) |
