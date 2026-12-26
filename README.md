# Taskeo

**Taskeo** — web app cá nhân bọc Google Workspace: gom công việc, tài liệu và lịch về một màn Tổng quan, chia theo không gian (Không gian → Dự án → Công việc). Giao diện port từ prototype Figma Make (`../Workspace App Shell Design`).

## Bắt đầu nhanh

```powershell
nvm use 24.11.1
npm install
npm run dev
```

Mở http://localhost:3000. Chưa có `.env.local` thì `npm run dev` chạy **chế độ demo** (dữ liệu mẫu, không cần đăng nhập). Demo chỉ có ở môi trường development; production thiếu biến là bị chặn — xem [hai môi trường](docs/01-environment.md#hai-môi-trường).

## Tài liệu (đọc theo thứ tự)

| # | Tài liệu | Nội dung |
|---|---|---|
| 01 | [Môi trường](docs/01-environment.md) | Node, hai môi trường (dev / production), biến môi trường, ba chế độ chạy, các lệnh |
| 02 | [Google Cloud](docs/02-google-cloud.md) | OAuth client, scope theo giai đoạn, bảo mật token |
| 03 | [Database](docs/03-database.md) | Postgres, Prisma migrate, khác biệt so với kế hoạch |
| 04 | [Kiến trúc](docs/04-architecture.md) | Cấu trúc `src/`, quy tắc import giữa các lớp, đặt file mới ở đâu |
| 05 | [AI agents](docs/05-agents.md) | AGENTS.md, cách giao việc và kiểm tra code của agent |
| 06 | [API](docs/06-api.md) | Route hiện có, quy ước chung, hạn chờ |
| 07 | [Quy trình nhiệm vụ](docs/07-workflow.md) | Nhánh theo nhiệm vụ, 7 bước, `/task`, merge vào develop, release qua Pull Request |
| 08 | [Deploy](docs/08-deploy.md) | Checklist dựng production trên Vercel: domain, OAuth client, biến, migration, kiểm tra |
| 09 | [Tự host](docs/09-self-host.md) | Dựng bản riêng: Google Cloud, database, biến môi trường, chạy production, giới hạn |
| 10 | [Docker và VPS](docs/10-docker-vps.md) | Chạy bằng Docker sau Traefik, deploy bằng GitHub Actions, chuyển khỏi Vercel |

## Cấu trúc tóm tắt

```
src/
  app/         routing: trang, layout, API route
  modules/     một thư mục cho mỗi nghiệp vụ (tasks, spaces, projects, docs, calendar…), dùng qua index.ts / server.ts
  core/        hạ tầng: env, DB, auth, mã hoá, HTTP, client Google
  shared/      UI, kiểu, schema, hằng, hàm thuần dùng chung
docs/          tài liệu đánh số 01 → 06
prisma/        schema
```

## Giấy phép

[MIT](LICENSE). Báo lỗ hổng bảo mật: [SECURITY.md](SECURITY.md).
