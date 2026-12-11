# T049 · Migration tự chạy khi deploy production + quy tắc thêm trước, xoá sau

| | |
|---|---|
| Nhánh | `chore/T049-migrate-deploy-build` |
| Tạo từ | `develop` @ `ecb6158` |
| Trạng thái | done |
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
- [x] Unit test kiểm migration: mỗi loại câu lệnh nguy hiểm ở trên bị chặn (kể cả viết thường, nhiều dòng); câu trong comment `--` / `/* */` (vd. `-- DropIndex`, khối `/* Warnings: … */` của Prisma) không bị tính; `DROP INDEX` / `DROP CONSTRAINT` / `ADD COLUMN … NOT NULL DEFAULT …` / `ADD COLUMN` cho phép null được phép; dòng đánh dấu có lý do → được phép, thiếu lý do → chặn.
- [x] Hai migration hiện có trong `prisma/migrations/` qua kiểm (test đọc file thật hoặc chạy `npm run db:check` ra mã 0).
- [x] Unit test quyết định build: `VERCEL_ENV=production` → các bước kiểm, migrate deploy, next build theo thứ tự; giá trị khác / không đặt → chỉ next build; production thiếu `DATABASE_URL` hoặc `DIRECT_URL` → lỗi trước khi chạy lệnh nào; một bước lỗi → không chạy bước sau, mã thoát khác 0.
- [x] `vercel.json` có `buildCommand` trỏ script; `package.json` `build` vẫn là `next build`.
- [x] Script không in giá trị biến môi trường (đọc code + test đầu ra).
- [x] Docs 03, 07, 08 và skill `/task` (release bước 4, lượt B ca "đã vào `main`") khớp luồng mới; 04 ghi script mới.
- [ ] **chờ PR** — Bản Vercel Preview của PR build xanh và log build không có bước migrate.
- [ ] **chờ release** — Lần release kế tiếp: log build Production có `prisma migrate deploy` áp `20261126162202_account_unique_user_provider` (Neon `main` chưa áp) sau khi người dùng chạy câu kiểm trùng ở 03 trên `main`.
- [x] 4 lệnh (typecheck, lint, test, build) xanh.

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

Reviewer đã chạy (2026-12-11, trên `git diff develop...HEAD` @ `46b9730`): `layer-reviewer`; TypeScript và bảo mật do agent chung đóng vai (repo không có agent `typescript-reviewer` / `security-reviewer`), chỉ đọc. Không có CRITICAL / HIGH. Các phát hiện đã được đối chiếu với code (`parseAllowMarker` so dòng thô, luật `\bRENAME\b`, danh sách luật `ANYWHERE_RULES`).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/server/vercel-build-plan.mts:34` | "Production" chỉ dựa vào `VERCEL_ENV`: `vercel --prod` từ máy (cây chưa commit) hay *Promote to Production* một bản Preview của PR (build lại với biến Production) sẽ migrate Neon `main` bằng migration chưa merge. Nên đòi thêm `VERCEL_GIT_COMMIT_REF === "main"`, khác thì dừng build | bảo mật |
| R2 | MEDIUM | `src/server/migration-safety.mts:329` | Dòng đánh dấu so trên dòng thô: nằm trong `/* */`, chuỗi hay thân `$$` vẫn được tính (đã thử: đánh dấu trong block comment cho qua `DROP TABLE`). Chỉ nhận token comment `--` thật đứng đầu dòng | bảo mật, TypeScript |
| R3 | MEDIUM | `src/server/migration-safety.mts:229`, `docs/03-database.md` | Danh sách chặn thiếu: `DROP SEQUENCE / DOMAIN / EXTENSION / VIEW / MATERIALIZED VIEW / FUNCTION` (có `CASCADE` là xoá cả cột phụ thuộc), `SET SCHEMA` (như đổi tên), SQL động `EXECUTE` trong `DO $$` | bảo mật |
| R4 | MEDIUM | `docs/08-deploy.md:69`, `docs/03-database.md` | Docs nói `migrate deploy` lỗi thì "sửa bằng PR mới", nhưng Prisma ghi migration lỗi vào `_prisma_migrations` → mọi build sau lỗi P3009 tới khi chạy `prisma migrate resolve` trên production. Thiếu quy trình khôi phục; thiếu cảnh báo `CREATE UNIQUE INDEX` / `ADD CONSTRAINT` có thể hỏng trên dữ liệu có sẵn | bảo mật |
| R5 | MEDIUM | `src/server/migration-safety.mts:236` | `\bRENAME\b` chặn cả `ALTER INDEX … RENAME TO` và `RENAME CONSTRAINT` (Prisma sinh khi đổi `map:` / đổi tên model), vô hại với Prisma Client → buộc đánh dấu không cần thiết, tập thói quen đánh dấu bừa | TypeScript |
| R6 | LOW | `src/server/migration-safety.mts:244` | `ADD COLUMN … SERIAL NOT NULL` (thêm `@default(autoincrement())`) có default ngầm nhưng bị chặn | TypeScript |
| R7 | LOW | `src/server/migration-safety.mts:14` | Comment đầu file nói câu nguy hiểm trong `DO $$` vẫn bị bắt, nhưng luật theo mệnh đề `ALTER TABLE` không chạy trong thân `$$` (`ALTER "x" TYPE`, `ADD … NOT NULL` lọt). Chỉ ảnh hưởng SQL viết tay | TypeScript |
| R8 | LOW | `src/server/migration-safety.mts:274` | Trích đoạn chỉ che chuỗi `'…'` ở ngoài; chuỗi trong thân `$$` in nguyên ra log build | TypeScript |
| R9 | LOW | `src/server/migration-safety.mts:329` | Một dòng đánh dấu cho qua mọi câu nguy hiểm trong file (đánh dấu cho một `DROP COLUMN` cũng cho qua `DROP TABLE` khác) | bảo mật |
| R10 | LOW | `src/server/migration-safety.mts:83` | `scan` ~78 dòng, lồng 4 cấp (quá chuẩn 50 dòng) | TypeScript |
| R11 | LOW | `src/server/migration-safety.test.ts`, `scripts/*.mjs` | Thiếu fixture đúng dạng Prisma (tạo lại enum, String→Int, RenameIndex, SERIAL); chưa test `runMigrationCheck(dir)` và ánh xạ bước của `vercel-build.mjs` | TypeScript |
| R12 | LOW | `docs/08-deploy.md:164` | Cách rollback "Redeploy một commit cũ" nay chạy `migrate deploy` với thư mục migration cũ: vô hại (không có gì để áp) nhưng docs chưa nói, và không lùi schema | bảo mật |
| R13 | LOW | `scripts/vercel-build.mjs:46` | Prisma in host Neon + tên DB ra log build Production (không có mật khẩu) | bảo mật |
| R14 | LOW | `docs/08-deploy.md:71` | Câu "Bản Preview in `VERCEL_ENV=preview → …`" khó đọc | layer |

## 5. Fix bug

Commit trước bước 5: `b2ecccc`.

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: `planBuild` đòi `VERCEL_GIT_COMMIT_REF === "main"` (hằng `PRODUCTION_BRANCH`) ở production, kiểm trước biến DB; message không in tên nhánh. Docs 03/08 ghi `vercel --prod` và *Promote to Production* bị chặn, *Instant Rollback* vẫn dùng được | `2eda4fb` |
| R2 | đã sửa: `parseAllowMarker` dùng bộ quét, chỉ nhận comment `--` thật đứng đầu dòng (bỏ qua trong `/* */`, chuỗi, định danh, thân `$$`) | `2eda4fb` |
| R3 | đã sửa: thêm loại `drop_other` (SEQUENCE / DOMAIN / EXTENSION / VIEW / MATERIALIZED VIEW / FUNCTION / PROCEDURE / ROUTINE / AGGREGATE), `set_schema`, `dynamic_sql` (`EXECUTE` trong thân `$$`); bảng ở docs 03 | `2eda4fb` |
| R4 | đã sửa (docs): 08 mục 5 thêm *Migration lỗi* (`migrate status` → dọn → `migrate resolve --rolled-back/--applied` → Redeploy); 03 cảnh báo P3009 và lệnh hỏng vì dữ liệu có sẵn (`CREATE UNIQUE INDEX`, `ADD CONSTRAINT`) không bị bộ kiểm bắt | `2eda4fb` |
| R5 | đã sửa: không chặn `ALTER INDEX … RENAME` và `RENAME CONSTRAINT`; test theo đúng dạng Prisma RenameIndex / RenamePrimaryKey / RenameForeignKey | `2eda4fb` |
| R6 | đã sửa: cột `SERIAL` / `BIGSERIAL` / `SMALLSERIAL` coi như có default | `2eda4fb` |
| R7 | đã sửa: thân `$$` được quét lại như SQL với mọi luật (kể cả luật theo mệnh đề `ALTER TABLE`); comment đầu file mô tả đúng | `2eda4fb` |
| R8 | đã sửa: trích đoạn che chuỗi `'…'` và cả thân `$…$`; phát hiện trong thân có trích đoạn riêng, cũng che chuỗi | `2eda4fb` |
| R9 | để sau: docs 03 dặn tách việc xoá ra migration riêng (một dòng đánh dấu cho qua cả file) | `2eda4fb` |
| R10 | để sau: `scan` giữ nguyên (các hàm mới đều dưới 30 dòng) | — |
| R11 | đã sửa phần fixture Prisma (tạo lại enum, String→Int, RenameIndex / PK / FK, SERIAL); để sau: test `runMigrationCheck(dir)` và ánh xạ bước của `vercel-build.mjs` (vitest chỉ chạy `src/**`) | `2eda4fb` |
| R12 | đã sửa (docs 03): Redeploy commit cũ của `main` chạy `migrate deploy` không có gì để áp, không lùi schema | `2eda4fb` |
| R13 | đã sửa (docs 08): Prisma in host Neon ra log build; giữ *Build Logs and Source Protection* bật | `2eda4fb` |
| R14 | đã sửa (docs 08): viết lại câu về log Preview | `2eda4fb` |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 4742 · build ✅ · `npm run db:check` mã 0.

## 6. Review lại

Vòng 1 (2026-12-11, `git diff b2ecccc..2749905`; `layer-reviewer` + agent chung đóng vai TypeScript / bảo mật, thử ~80 mẫu SQL): R1–R3, R6, R7, R12–R14 đã đóng; **không có CRITICAL / HIGH**. Còn:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R15 | MEDIUM | `docs/08-deploy.md:80` | Câu "Không thấy dòng `[taskeo build]` …" (sót từ R14) dính vào bước 4 của *Migration lỗi* | layer, bảo mật |
| R16 | MEDIUM | `docs/08-deploy.md:79-80` | *Migration lỗi* chỉ có đường "thêm migration mới": khi chính SQL của migration lỗi sai, `--rolled-back` làm build sau chạy lại nó, lỗi lại, P3009 mãi. Thiếu hai đường của Prisma: áp tay SQL đã sửa rồi `--applied`, hoặc sửa file migration chưa áp (lưu ý checksum lệch ở Neon `dev`) rồi `--rolled-back` | bảo mật |
| R17 | MEDIUM | `src/server/migration-safety.mts:113` | Comment `--` chỉ kết thúc ở `\n`, Postgres kết thúc cả ở `\r`: `-- x\rDROP TABLE "Task";` lọt (đã thử) | bảo mật |
| R18 | LOW | `docs/08-deploy.md:78` | Ví dụ "áp một phần" sai: `CREATE INDEX CONCURRENTLY` làm cả file lỗi, `ALTER TYPE … ADD VALUE` chạy được trong transaction (PG ≥ 12); ca thật là file tự `BEGIN` / `COMMIT` | bảo mật |
| R19 | LOW | `docs/03-database.md` | Bảng chặn thiếu `PROCEDURE` / `ROUTINE` / `AGGREGATE` (code có) | layer |
| R20 | LOW | `docs/04-architecture.md:18` | Mô tả `vercel-build-plan.mts` chưa nhắc điều kiện nhánh `main` | layer |
| R21 | LOW | `docs/03-database.md:56` | Khẳng định *Promote to Production* build lại và `vercel --prod` không có ref chưa được kiểm chứng (Vercel CLI mới có thể gửi metadata Git) | layer, bảo mật |
| R22 | LOW | `src/server/migration-safety.mts:264` | Ngoại lệ `ALTER INDEX … RENAME` cho qua cả đổi tên bảng (Postgres nhận `ALTER INDEX "Task" RENAME TO …`); và chặn nhầm `ALTER INDEX` đứng sau `BEGIN` trong thân `$$` | bảo mật, layer |
| R23 | LOW | `src/server/migration-safety.mts:258` | Danh sách `DROP` vẫn là danh sách đen: `DROP OWNED`, `DROP COLLATION … CASCADE`, `ALTER TYPE … DROP ATTRIBUTE`, `DROP SERVER`, `DROP FOREIGN TABLE`, `MERGE … DELETE` lọt | bảo mật |
| R24 | LOW | `src/server/migration-safety.mts:378` | Chuỗi `$$…$$` dùng làm giá trị bị quét như SQL: trích đoạn in nguyên nội dung ra log (R8 chưa đóng hẳn) và chặn nhầm khi chuỗi có chữ `rename` / `execute` | bảo mật |
| R25 | LOW | `src/server/migration-safety.mts:365` | `dollarBodies` lọc mọi token cho mỗi câu: O(token × câu) (840 KB: 8,7 s) | bảo mật |
| R26 | LOW | `src/server/migration-safety.mts:307`, `:283` | Định danh có nháy dính liền từ khoá (`ALTER TABLE "T"DROP "a"`) lọt luật theo mệnh đề (Prisma luôn có dấu cách) | bảo mật |

R10 (`scan` dài) vẫn để sau. Vòng 1 không còn CRITICAL / HIGH, nhưng R15–R17 là MEDIUM nhỏ, trong phạm vi: sửa cùng các LOW rẻ (vòng sửa 2), rồi review lại vòng 2.

Vòng sửa 2 (commit trước: `809afb7`):

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R15 | đã sửa: câu về `vercel.json` về lại đoạn log Preview | `b6e1190` |
| R16 | đã sửa: *Migration lỗi* có ba đường (dữ liệu sai → `--rolled-back`; SQL sai sửa tay → áp tay + `--applied`; SQL sai sửa trong repo → sửa file chưa áp + `--rolled-back`, lưu ý checksum ở `dev`) và cảnh báo `--rolled-back` mà không sửa gì | `b6e1190` |
| R17 | đã sửa: comment `--` kết thúc ở `\n` hoặc `\r`, cả ở bộ quét lẫn `parseAllowMarker` | `b6e1190` |
| R18 | đã sửa: ca áp một phần là file tự chia transaction | `b6e1190` |
| R19 | đã sửa: bảng 03 theo danh sách trắng mới (R23) | `b6e1190` |
| R20 | đã sửa: 04 nêu điều kiện nhánh `main` | `b6e1190` |
| R21 | đã sửa: 03 nói rõ hai điều chưa kiểm trên Vercel (Promote có build lại không, `vercel --prod` có gửi tên nhánh không) và dặn không deploy Production bằng CLI / Promote | `b6e1190` |
| R22 | đã sửa: miễn trừ `ALTER INDEX … RENAME` chỉ khi tên index kiểu Prisma (`_idx`, `_key`, `_pkey`, `_fkey`), ở bất kỳ vị trí nào trong câu | `b6e1190` |
| R23 | đã sửa: `DROP` theo danh sách trắng (INDEX, CONSTRAINT, DEFAULT, NOT NULL, TRIGGER, POLICY, IDENTITY, EXPRESSION); thêm `MERGE … DELETE` | `b6e1190` |
| R24 | đã sửa: chỉ quét thân `$$` của `DO` / `CREATE FUNCTION/PROCEDURE … AS`; chuỗi `$$` khác coi là chuỗi, không in | `b6e1190` |
| R25 | đã sửa: gán thân `$$` cho câu trong một lượt; ~900 KB kiểm trong ~0,24 s (trước 14,8 s), có test | `b6e1190` |
| R26 | đã sửa: định danh có nháy dính liền từ khoá vẫn bị bắt | `b6e1190` |

Kết quả sau vòng sửa 2: typecheck ✅ · lint ✅ · test ✅ 4774 · build ✅ · `npm run db:check` mã 0.

Vòng 2 (2026-12-11, `git diff 809afb7..9ce99ba`; `layer-reviewer` + agent chung TypeScript / bảo mật): R15–R26 đã đóng; không có phát hiện sai dương mới trên SQL Prisma 6 (CREATE TABLE / INDEX / TYPE, FK `ON DELETE CASCADE`, DROP INDEX / CONSTRAINT / DEFAULT / NOT NULL, RenameIndex kiểu Prisma, RENAME CONSTRAINT, enum ADD VALUE, SERIAL); không lộ chuỗi ở trích đoạn. **Không có CRITICAL / HIGH → `7-final`.** Còn lại (để sau, không chặn PR):

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R27 | MEDIUM | `docs/08-deploy.md:81` | Đường "SQL sai, sửa tay" (áp tay + `--applied`) dặn "PR thêm migration mới nếu cần": migration mới lặp lại DDL đã áp tay sẽ lỗi "already exists" ở build sau → P3009 lần nữa. Phải sửa file lỗi cho khớp cái đã áp (lưu ý checksum `dev`) hoặc viết migration mới idempotent (`IF NOT EXISTS`) | bảo mật |
| R28 | MEDIUM | `src/server/migration-safety.mts:368` | Thân hàm / `DO` viết bằng chuỗi `'…'` / `E'…'` (không phải `$$`) không được quét: `CREATE FUNCTION f() … AS 'DROP TABLE "X"'` lọt; docs 03 chưa ghi giới hạn này. Prisma không sinh dạng này | layer, bảo mật |
| R29 | LOW | `src/server/migration-safety.mts:371`, `:288` | Đầu vào cố ý chế tạo làm chậm bậc hai: `isCodeBody` chuẩn hoá cả tiền tố cho mỗi `$tag$` sau `AS` (450 KB → 128 s); regex `MERGE INTO.*DELETE` backtrack (550 KB → 33 s) | bảo mật |
| R30 | LOW | `src/server/migration-safety.mts:91` | Định danh / tag `$…$` chỉ nhận ASCII, Postgres nhận cả ký tự ngoài ASCII: `SELECT 1 AS é$$; DROP TABLE "Task"; …` lọt (hồi quy do R24; chỉ SQL cố ý chế tạo) | bảo mật |
| R31 | LOW | `src/server/migration-safety.mts:342` | `ONLY"T"` / `IF EXISTS"T"` không dấu cách làm luật theo mệnh đề bỏ sót `ALTER … TYPE`, `ADD … NOT NULL` | bảo mật |
| R32 | LOW | `src/server/migration-safety.mts:370` | `isCodeBody` cắt 120 ký tự cuối nên `^DO` có thể khớp giữa từ (chỉ quét thừa) | layer |

R27 sửa sau vòng 2 (chỉ docs 08, theo đúng cách reviewer nêu): đường "sửa tay + `--applied`" giờ dặn sửa file lỗi cho khớp hoặc chỉ thêm migration chạy lại được (`IF NOT EXISTS`), cấm lặp DDL đã áp tay. Các mục R28–R32 để sau.

Rủi ro chấp nhận: bảng có tên kiểu index (`"x_idx"`, `_key`, `_pkey`, `_fkey`) đổi tên qua `ALTER INDEX` không bị chặn (Prisma không sinh, schema hiện không có tên như vậy); đổi tên index có `map:` tuỳ ý bị chặn nhầm (có dòng đánh dấu). R10 (`scan` dài) vẫn để sau.

## 7. Final

**Tóm tắt:** Build Production trên Vercel tự áp migration lên Neon `main`. `vercel.json` → `node scripts/vercel-build.mjs`: `VERCEL_ENV=production` **và** nhánh `main` (`VERCEL_GIT_COMMIT_REF`) → kiểm migration → `prisma migrate deploy` → `next build`; production từ nhánh khác hoặc thiếu `DATABASE_URL` / `DIRECT_URL` → dừng trước mọi bước; Preview / không đặt → chỉ `next build`, không chạm DB. Bộ kiểm `src/server/migration-safety.mts` (thuần, `npm run db:check`) chặn `DROP` ngoài danh sách trắng (index, constraint, default, not null, trigger, policy, identity, expression), `TRUNCATE`, `DELETE FROM` / `MERGE … DELETE`, `RENAME` (trừ index kiểu Prisma, ràng buộc), `SET SCHEMA`, `ALTER COLUMN … TYPE`, `SET NOT NULL`, `ADD COLUMN … NOT NULL` không default, SQL động trong thân `$$`; bỏ comment (kể cả kết thúc bằng `\r`), chuỗi, chuỗi `$$`; quét thân `DO` / `CREATE FUNCTION … AS $$`; trích đoạn không lộ chuỗi. Cho qua khi có dòng comment `-- taskeo:allow-destructive <lý do>` thật. Docs: quy tắc thêm trước, xoá sau; release không còn áp migration tay; quy trình xử lý migration lỗi (P3009, `migrate resolve`). Test: 4774 (thêm ~170 cho hai module mới). Review 1 vòng + 2 vòng lại (R1–R32): hết CRITICAL / HIGH; R27 sửa sau vòng 2; R9, R10, R28–R32 và một phần R11 để sau.

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1) — 7/9 đạt; 2 "chờ PR" / "chờ release".

**Tài liệu đã cập nhật:** 01 (script `db:check`), 03 (Migration khi deploy production, Thêm trước, xoá sau, bảng chặn / không chặn, Account chưa áp ở `main`), 04 (hai module `.mts`, hai script), 07 (Release có migration), 08 (mục 1 Build Command, mục 5 tự động + Migration lỗi + chạy tay dự phòng), skill `/task` (Release bước 4, lượt B "đã vào `main`").

**Pull Request:** điền khi mở PR · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** dòng T67 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo)

**Việc để sau:**
- Người dùng, trước release đầu tiên sau T049: chạy câu kiểm trùng `Account` (03) trên Neon `main` (migration `20261126162202_account_unique_user_provider` sẽ tự áp); xem log build Production.
- Kiểm trên Vercel: *Promote to Production* có build lại không; `vercel --prod` có gửi `VERCEL_GIT_COMMIT_REF` không (03 dặn không dùng hai đường này tới khi rõ).
- R9: một dòng đánh dấu cho qua cả file (có thể đổi sang đánh dấu theo câu / theo tên đối tượng).
- R10: tách `scan` (~78 dòng).
- R11 phần còn lại: test `runMigrationCheck(dir)` và ánh xạ bước của `vercel-build.mjs` (vitest chỉ chạy `src/**`).
- R28: thân hàm / `DO` viết bằng chuỗi `'…'` không được quét (hoặc coi là `dynamic_sql`), ghi giới hạn vào 03.
- R29–R32: SQL cố ý chế tạo (chậm bậc hai, ký tự ngoài ASCII, `ONLY"T"` không dấu cách, `isCodeBody` cắt giữa từ).
- CI (dòng T52) gọi `npm run db:check`.
