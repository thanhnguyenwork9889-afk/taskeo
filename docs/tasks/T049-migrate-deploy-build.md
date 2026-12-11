# T049 · Migration tự chạy khi deploy production + quy tắc thêm trước, xoá sau

| | |
|---|---|
| Nhánh | `chore/T049-migrate-deploy-build` |
| Tạo từ | `develop` @ `ecb6158` |
| Trạng thái | 4-review |
| Ngày tạo | 2026-12-11 |

Nguồn: sheet nhiệm vụ, dòng **T67** "Quy trình migration khi deploy (prisma migrate deploy trong build) + quy tắc thêm trước, xoá sau".

## 1. Docs – yêu cầu

**Mục tiêu:** Bản deploy Production trên Vercel tự áp migration lên Neon `main` (`prisma migrate deploy`) trước `next build`, để release `develop` → `main` không còn bước chạy tay ([08 mục 5](../08-deploy.md)). Migration phá dữ liệu / phá code đang chạy bị chặn ở build trừ khi được đánh dấu có chủ ý kèm lý do; quy tắc "thêm trước, xoá sau" ghi vào docs.

Quyết định người dùng (2026-12-11):
- Chỉ build **Production** tự migrate. Preview (dùng chung Neon `dev`) giữ như cũ: PR có migration thì chạy `npm run db:migrate` ở máy. Không có migration của PR chưa merge lọt vào Neon `dev`.
- Có bước kiểm tự động, không chỉ docs: build Production dừng trước khi migrate nếu có câu lệnh nguy hiểm mà không có dòng đánh dấu.

**Phạm vi:**
- Lệnh build của Vercel khai trong repo (`vercel.json` → `buildCommand`), gọi một script Node (`scripts/`). Script quyết định theo `VERCEL_ENV`:
  - `production` → kiểm migration → `prisma migrate deploy` → `next build`. Bước nào lỗi thì dừng với mã khác 0 (Vercel giữ bản production cũ). Thiếu `DATABASE_URL` / `DIRECT_URL` → lỗi, không bỏ qua lặng lẽ.
  - mọi giá trị khác (`preview`, `development`, không đặt) → chỉ `next build`, không chạm DB.
- `npm run build` ở máy (và verifier) giữ nguyên `next build`, không migrate.
- Kiểm migration (logic thuần, có test): đọc mọi `prisma/migrations/*/migration.sql`, bỏ comment SQL (`--`, `/* */`) rồi tìm câu lệnh nguy hiểm:
  - mất dữ liệu: `DROP TABLE`, `DROP COLUMN`, `DROP TYPE`/`DROP SCHEMA`, `TRUNCATE`, `DELETE FROM`;
  - phá code đang chạy (code cũ còn dùng tên cũ / kiểu cũ): `RENAME` (bảng, cột, giá trị enum), `ALTER COLUMN … TYPE`;
  - hỏng trên bảng đã có dữ liệu: `ALTER COLUMN … SET NOT NULL`, `ADD COLUMN … NOT NULL` không có `DEFAULT`.
  - Không chặn: `DROP INDEX`, `DROP CONSTRAINT`, `DROP DEFAULT`, `DROP NOT NULL`, tạo mới.
  - Migration có dòng `-- taskeo:allow-destructive <lý do>` (lý do không rỗng) thì được phép; có dòng đánh dấu mà thiếu lý do → vẫn chặn.
  - Kết quả in tên thư mục migration + loại câu lệnh, không in chuỗi kết nối.
  - Hai migration hiện có phải qua kiểm mà không sửa file (sửa `migration.sql` đã áp làm lệch checksum của Prisma).
- Script chạy kiểm được ở máy (không cần DB), ví dụ `npm run db:check`, để kiểm trước khi mở PR.
- Docs: quy tắc thêm trước, xoá sau (đổi tên cột = thêm cột mới + chép dữ liệu ở bản này, code dùng cột mới; xoá cột cũ ở release sau, với dòng đánh dấu); khi nào dùng dòng đánh dấu; build Production tự migrate; mục 5 của 08 thành đường dự phòng / chạy tay; quy trình release (07, skill `/task release` bước 4) không còn bắt áp tay trước khi Merge mà nhắc kiểm SQL trước (ví dụ câu kiểm trùng của `Account` ở 03) và theo dõi log build.

**Ngoài phạm vi:**
- Migrate tự động cho Preview / Neon `dev`.
- CI GitHub Actions (dòng T52) — script kiểm có thể được CI gọi sau này.
- Rollback migration tự động (Prisma không có `down`; sự cố → forward fix như tab Release mục 29).
- Thực sự release lên production (người dùng tự làm).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [ ] Unit test kiểm migration: mỗi loại câu lệnh nguy hiểm ở trên bị chặn (kể cả viết thường, nhiều dòng); câu trong comment `--` / `/* */` (vd. `-- DropIndex`, khối `/* Warnings: … */` của Prisma) không bị tính; `DROP INDEX` / `DROP CONSTRAINT` / `ADD COLUMN … NOT NULL DEFAULT …` / `ADD COLUMN` cho phép null được phép; dòng đánh dấu có lý do → được phép, thiếu lý do → chặn.
- [ ] Hai migration hiện có trong `prisma/migrations/` qua kiểm (test đọc file thật hoặc chạy `npm run db:check` ra mã 0).
- [ ] Unit test quyết định build: `VERCEL_ENV=production` → các bước kiểm, migrate deploy, next build theo thứ tự; giá trị khác / không đặt → chỉ next build; production thiếu `DATABASE_URL` hoặc `DIRECT_URL` → lỗi trước khi chạy lệnh nào; một bước lỗi → không chạy bước sau, mã thoát khác 0.
- [ ] `vercel.json` có `buildCommand` trỏ script; `package.json` `build` vẫn là `next build`.
- [ ] Script không in giá trị biến môi trường (đọc code + test đầu ra).
- [ ] Docs 03, 07, 08 và skill `/task` (release bước 4, lượt B ca "đã vào `main`") khớp luồng mới; 04 ghi script mới.
- [ ] **chờ PR** — Bản Vercel Preview của PR build xanh và log build không có bước migrate.
- [ ] **chờ release** — Lần release kế tiếp: log build Production có `prisma migrate deploy` áp `20261126162202_account_unique_user_provider` (Neon `main` chưa áp) sau khi người dùng chạy câu kiểm trùng ở 03 trên `main`.
- [ ] 4 lệnh (typecheck, lint, test, build) xanh.

**Tài liệu bị ảnh hưởng:** 03 DB · 04 kiến trúc · 07 quy trình (+ skill `/task`) · 08 deploy

## 2. Kế hoạch từng phần

Thiết kế (repo không có agent `planner`; tự lập):
- Logic thuần ở `src/server/migration-safety.mts` (như `token-key-rotation.mts` của T047: chỉ `node:` hoặc không import, không `server-only`, không `@/`, Node 24 chạy thẳng file `.mts`): `stripSqlComments(sql)`, `findUnsafeStatements(sql)` → danh sách `{ kind, excerpt }`, `parseAllowMarker(sql)` → `{ present, reason }`, `checkMigrations([{ name, sql }])` → `{ ok, problems }`, `formatProblems`.
- Quyết định build ở `src/server/vercel-build-plan.mts`: `planBuild(env)` → danh sách bước (`check-migrations`, `migrate-deploy`, `next-build`) hoặc ném lỗi thiếu biến; `runPlan(steps, runStep)` dừng ở bước lỗi (runner truyền vào → test bằng fake).
- Script I/O mỏng: `scripts/vercel-build.mjs` (đọc env, đọc thư mục migration, `spawnSync` `prisma migrate deploy` / `next build` với `stdio: "inherit"`, không in env); `scripts/check-migrations.mjs` (chỉ kiểm, cho `npm run db:check`).
- `vercel.json`: `{ "buildCommand": "node scripts/vercel-build.mjs" }`. Không đổi Install Command.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Logic kiểm migration thuần | `src/server/migration-safety.mts` | api-builder | `migration-safety.test.ts`: từng loại nguy hiểm, comment bị bỏ, ca được phép, dòng đánh dấu có / thiếu lý do, hai migration thật trong repo qua kiểm |
| P2 | Logic quyết định build thuần | `src/server/vercel-build-plan.mts` | api-builder | `vercel-build-plan.test.ts`: production → 3 bước đúng thứ tự; preview / không đặt → chỉ next build; thiếu `DATABASE_URL` / `DIRECT_URL` ở production → lỗi không chứa giá trị; bước lỗi → dừng, mã khác 0 |
| P3 | Script I/O + `vercel.json` + `npm run db:check` | `scripts/vercel-build.mjs`, `scripts/check-migrations.mjs`, `vercel.json`, `package.json` | api-builder | Không unit test (logic ở P1–P2); chạy tay `npm run db:check` (mã 0) và `VERCEL_ENV=preview node scripts/vercel-build.mjs` (chỉ next build) |
| P4 | Docs 03 / 04 / 07 / 08 + skill `/task` (release bước 4, lượt B "đã vào `main`") + README backlog | `docs/`, `.claude/skills/task/SKILL.md` | tự làm | Không; grep skill không có dấu đô-la liền chữ số |

Rủi ro / phụ thuộc:
- `buildCommand` trong `vercel.json` ghi đè *Build Command* của dashboard (theo tài liệu Vercel; đối chiếu lại khi viết 08). Cách chắc chắn: log build Preview của PR phải có dòng do script in ra (tiêu chí "chờ PR").
- `prisma` là devDependency: Vercel cài devDependencies lúc build nên CLI có sẵn; `migrate deploy` dùng `DIRECT_URL` (đã có ở Environment Production).
- Migrate xong mà `next build` lỗi → DB đi trước code đang chạy; chấp nhận được chính vì quy tắc thêm trước, xoá sau (code cũ chạy được trên schema mới).
- Neon `main` **chưa áp** `20261126162202_account_unique_user_provider`: release đầu tiên sau T049 sẽ tự áp nó; người dùng phải chạy câu kiểm trùng của 03 trên `main` trước khi Merge PR release (ghi vào 08 và skill).
- Hai build Production chạy gần nhau: Prisma giữ advisory lock khi `migrate deploy`, bản sau chờ.

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-11) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `e2b551c` | `migration-safety.test.ts` (69) | ✅ | ✅ | ✅ 4698 | ✅ |
| P2 | `9f77142` | `vercel-build-plan.test.ts` (25) | ✅ | ✅ | ✅ 4698 | ✅ |
| P3 | `a9915a0` | — (chạy tay: `db:check` mã 0; `--dir` với `DROP TABLE` → 1, có dòng đánh dấu + lý do → 0, thiếu lý do → 1; `VERCEL_ENV` không đặt / `preview` → chỉ next build, mã 0; production thiếu biến → 1, không chạy lệnh nào) | ✅ | ✅ | ✅ 4698 | ✅ |
| P4 | `f0005e1` | — (docs 01/03/04/07/08 + skill; grep skill không có dấu đô-la liền chữ số) | | | | |

P1 và P2 giao song song (khác file). Chưa chạy build với `VERCEL_ENV=production` và biến DB thật (sẽ migrate thật) — kiểm ở release đầu tiên.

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

**Pull Request:** <link PR vào develop> · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** dòng T67 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo)

**Việc để sau:**
-
