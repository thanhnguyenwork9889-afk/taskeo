# 03 · Database

Postgres trên [Neon](https://neon.tech): một project `taskeo` (region `aws-ap-southeast-1`, Singapore), hai branch `main` (production) và `dev` (development, máy local). Hai môi trường **không dùng chung database**; mỗi branch có chuỗi kết nối riêng đặt vào biến của môi trường đó ([01-environment.md](01-environment.md#hai-môi-trường)).

## Thiết lập lần đầu (development)

1. Neon → project `taskeo` → branch `dev` → **Connect**. Lấy hai chuỗi:
   - `DATABASE_URL`: bật *Connection pooling* (host có `-pooler`). App dùng chuỗi này khi chạy.
   - `DIRECT_URL`: tắt *Connection pooling*. Prisma CLI dùng chuỗi này để migrate (migrate qua pooler dễ lỗi).
2. Dán cả hai vào `.env.local` (mẫu: `.env.example`).
3. Tạo bảng:

```powershell
npm run db:migrate
```

## Script

Prisma CLI chỉ tự đọc file `.env`, không đọc `.env.local`, nên ba script `db:migrate` / `db:status` / `db:studio` chạy CLI qua `node --env-file=.env.local`. Chúng **chỉ dành cho branch `dev`**:

- Cần có `.env.local`; thiếu file thì Node báo lỗi và dừng.
- Biến đã có sẵn trong shell **thắng** giá trị trong `.env.local`. Trước khi chạy, đảm bảo shell không còn `DATABASE_URL` / `DIRECT_URL` của production (`Get-ChildItem Env:*_URL` để kiểm tra).

| Script | Lệnh Prisma | Khi nào |
|---|---|---|
| `npm run db:migrate -- --name <tên>` | `migrate dev` | Sửa `schema.prisma` xong, tạo migration mới trên branch `dev` |
| `npm run db:status` | `migrate status` | Xem database có khớp migration trong repo không |
| `npm run db:studio` | `studio` | Xem / sửa dữ liệu trên trình duyệt |
| `npm run db:check` | (không gọi Prisma) | Kiểm mọi `migration.sql` theo quy tắc [thêm trước, xoá sau](#thêm-trước-xoá-sau); không cần `.env.local`, không chạm database. Chạy trước khi mở PR có migration |

`npm run db:deploy` (`prisma migrate deploy`) thì ngược lại: **không** đọc `.env.local`, chỉ lấy `DATABASE_URL` / `DIRECT_URL` từ biến của shell. Production đã tự chạy nó khi build (T049, mục dưới); chạy tay chỉ là đường dự phòng; thiếu biến thì Prisma báo lỗi và dừng.

`npm install` tự chạy `prisma generate` (script `postinstall`).

## Mỗi môi trường một database

| Môi trường | Neon branch | Tạo / áp migration |
|---|---|---|
| development (máy local) | `dev` | `npm run db:migrate` (tạo migration mới) |
| production | `main` | Tự động: build Production trên Vercel chạy `prisma migrate deploy` trước `next build` ([Migration khi deploy production](#migration-khi-deploy-production)). Chạy tay `npm run db:deploy` chỉ khi cần dự phòng |

`npm run db:deploy` không đọc `.env.local`: nó lấy `DATABASE_URL` / `DIRECT_URL` từ biến môi trường của shell (hoặc của Vercel khi build). Chạy tay thì đặt hai biến của đúng branch trong shell bằng `Read-Host` (để chuỗi không vào lịch sử PowerShell), chạy xong đóng shell. Từng bước: [08-deploy.md](08-deploy.md#5-áp-migration-lên-neon-main).

Không chạy `migrate dev` hay `migrate reset` trên production.

Backup (lịch sử 6 giờ trên gói Free) và cách khôi phục Neon `production` ra branch mới: [08 mục 9](08-deploy.md#9-backup-và-khôi-phục-database-t055). Khôi phục DB không lùi code và schema lùi theo thời điểm khôi phục.

## Migration khi deploy production

Từ T049, lệnh build của Vercel khai trong repo (`vercel.json` → `buildCommand`: `node scripts/vercel-build.mjs`) và chọn bước theo `VERCEL_ENV`:

| `VERCEL_ENV` | Các bước |
|---|---|
| `production` | bắt buộc build từ Git, nhánh `main` (`VERCEL_GIT_COMMIT_REF`) → kiểm migration (như `npm run db:check`) → `prisma migrate deploy` (Neon `production`, qua `DIRECT_URL`) → `next build` |
| `preview`, `development`, không đặt | chỉ `next build`, không chạm database |

- Bước nào lỗi thì build dừng: Vercel giữ bản production cũ, xem log build. Thiếu `DATABASE_URL` / `DIRECT_URL` ở Production → build lỗi ngay (không bỏ qua lặng lẽ).
- Build Production không từ nhánh `main` (`VERCEL_GIT_COMMIT_REF`, biến hệ thống của Vercel) → dừng trước mọi bước: migration chỉ lên Neon `production` qua PR đã merge vào `main`. *Instant Rollback* không build lại nên vẫn dùng được. Chưa kiểm trên Vercel (T049): *Promote to Production* một bản Preview cũ có build lại không (nếu có, nhánh không phải `main` → bị chặn), và `vercel --prod` từ máy có gửi tên nhánh không (nếu gửi `main` thì lớp này **không** chặn được cây chưa commit). Vì vậy: không deploy Production bằng CLI, không Promote bản Preview.
- **Migration lỗi giữa chừng** (vd. `CREATE UNIQUE INDEX` / `ADD CONSTRAINT` gặp dữ liệu trùng — bộ kiểm không bắt được loại này): Prisma ghi migration đó là *failed* trong bảng `_prisma_migrations`, và **mọi** build Production sau lỗi `P3009` cho tới khi xử lý tay — PR sửa tiếp không deploy được. Xử lý ở [08 mục 5](08-deploy.md#5-áp-migration-lên-neon-main) (*Migration lỗi*).
- Migration áp **trước** `next build`. `migrate deploy` xong mà `next build` lỗi thì database đã đi trước code đang chạy — an toàn chính nhờ quy tắc thêm trước, xoá sau (code cũ chạy được trên schema mới). Rollback code trên Vercel không lùi migration; sửa bằng migration mới (forward fix). Redeploy một commit cũ của `main` cũng chạy `migrate deploy`, với thư mục migration cũ: không có gì để áp, và không lùi schema.
- `npm run build` ở máy vẫn chỉ là `next build`.

## Thêm trước, xoá sau

Khi bản production mới đang deploy (và khi rollback), **code cũ chạy trên schema mới**. Vì vậy mỗi migration phải giữ được code đang chạy:

- **Thêm** bảng, cột cho phép null, cột `NOT NULL` có `DEFAULT`, index, giá trị enum: làm thoải mái.
- **Đổi tên / đổi kiểu cột**: không đổi tại chỗ. Bản 1: thêm cột mới, chép dữ liệu (trong migration), code đọc / ghi cột mới. Bản 2 (release sau, khi không còn code nào dùng cột cũ): xoá cột cũ.
- **Xoá** bảng / cột: code thôi dùng nó ở một release trước, rồi mới xoá ở release sau.
- **Cột bắt buộc mới** trên bảng đã có dữ liệu: thêm kèm `DEFAULT`, hoặc thêm cho phép null → điền dữ liệu → `SET NOT NULL` ở bản sau.

`npm run db:check` (và bước kiểm của build Production) chặn các câu lệnh sau, sau khi bỏ comment SQL:

| Nhóm | Câu lệnh |
|---|---|
| mất dữ liệu | `DROP TABLE`, `DROP COLUMN`, `DROP TYPE`, `DROP SCHEMA`, mọi `DROP` khác ngoài danh sách *Không chặn* dưới (vd. `DROP SEQUENCE`, `DOMAIN`, `EXTENSION`, `VIEW`, `FUNCTION`, `PROCEDURE`, `OWNED`, `COLLATION`, `DROP ATTRIBUTE`; kèm `CASCADE` là xoá cả cột phụ thuộc), `TRUNCATE`, `DELETE FROM`, `MERGE … DELETE` |
| phá code đang chạy | `RENAME` bảng, cột, kiểu, giá trị enum; `SET SCHEMA`; `ALTER COLUMN … TYPE` |
| hỏng trên bảng có dữ liệu | `ALTER COLUMN … SET NOT NULL`, `ADD COLUMN … NOT NULL` không có `DEFAULT` (cột `SERIAL` có default ngầm, được phép) |
| không kiểm được | SQL động: `EXECUTE` trong thân `$$ … $$` hoặc trong thân hàm / `DO` viết bằng chuỗi `'…'` / `E'…'` |

Không chặn: `DROP INDEX`, `DROP CONSTRAINT`, `DROP DEFAULT`, `DROP NOT NULL`, `DROP TRIGGER` / `POLICY` / `IDENTITY` / `EXPRESSION`, đổi tên index / ràng buộc mang tên kiểu Prisma (`ALTER INDEX "…_idx|_key|_pkey|_fkey" RENAME`, `RENAME CONSTRAINT` — Prisma sinh khi đổi `map:`), `UPDATE` (bước chép dữ liệu), các lệnh tạo mới. Câu trong thân `DO $$ … $$` và thân `CREATE FUNCTION / PROCEDURE … AS $$ … $$` cũng được kiểm; chuỗi `$$ … $$` dùng làm giá trị thì không.

Bộ kiểm **không** bắt được lệnh hỏng vì dữ liệu có sẵn: `CREATE UNIQUE INDEX`, `ADD CONSTRAINT … UNIQUE / CHECK / FOREIGN KEY`. Với chúng, viết câu SQL kiểm dữ liệu (như câu kiểm trùng của `Account` dưới) vào mục Schema của file này, và chạy nó trên Neon `production` trước khi Merge PR release.

Bước "xoá sau" là có chủ ý thì thêm vào `migration.sql` (lúc tạo migration, **trước** khi nó được áp ở đâu — sửa file đã áp làm lệch checksum của Prisma) một dòng:

```sql
-- taskeo:allow-destructive drop_column: Xoá cột Task.legacyNote, code thôi dùng từ T0xx (đã release)
```

Cú pháp: `<loại>[, <loại>…]: <lý do>`. **Loại** là tên trong ngoặc của bảng trên, đúng như bộ kiểm in ra khi chặn (`drop_table`, `drop_column`, `drop_type`, `drop_schema`, `drop_other`, `truncate`, `delete`, `rename`, `alter_column_type`, `set_not_null`, `add_column_not_null`, `set_schema`, `dynamic_sql`); `all` thay cho danh sách là cho qua mọi loại (hạn chế dùng). Dòng đánh dấu chỉ cho qua **đúng các loại nêu tên** (T126): đánh dấu `drop_column` không cho qua một `DROP TABLE` khác trong cùng file. Có thể viết nhiều dòng, mỗi dòng một lý do. Thiếu loại, thiếu lý do, loại không có trong danh sách, hoặc cú pháp cũ chỉ có lý do → vẫn bị chặn ("sai cú pháp"); nêu thiếu loại → bị chặn kèm đúng các câu chưa được phép. Dòng phải là comment `--` thật, đứng đầu dòng (nằm trong `/* */`, chuỗi hay thân `$$` thì không tính). Dù đã nêu loại, vẫn nên tách việc xoá ra một migration riêng, chỉ chứa thứ cần xoá. Trước khi Merge PR release có migration như vậy, đọc lại SQL và chắc chắn bản production đang chạy không còn dùng thứ bị xoá.

Branch `dev` dùng chung giữa mọi nhánh và worktree ở máy: migration phá dữ liệu hay `migrate reset` trên `dev` ảnh hưởng tất cả cùng lúc, và nhánh cũ có thể chạy với schema đã đổi.

## Schema

File: `prisma/schema.prisma`. Migration: `prisma/migrations/` (commit vào repo). Prisma client dùng chung ở `src/core/db.ts` (giữ một instance duy nhất khi hot reload).

Mô hình dữ liệu: **Không gian → Dự án → Công việc**. Enum trong `src/shared/types/index.ts` trùng với enum Prisma.

## Khác với bản kế hoạch

- Bỏ trạng thái "Quá hạn": quá hạn = `dueDate` < hôm nay và chưa xong.
- Thêm bảng `TaskFile` (gắn file Drive vào công việc) và `Activity.meta` (nhật ký từng thay đổi).
- `TaskFile` (dùng từ T028, không cần migration): khoá `(taskId, driveFileId)`, `onDelete: Cascade` theo `Task`. `driveFileId` luôn là id **file đích** (gắn qua lối tắt thì server quy về đích), `name` / `mimeType` lấy từ Drive lúc gắn và không tự cập nhật khi file đổi tên / bị xoá trên Drive. Tối đa 50 file mỗi công việc (`MAX_FILES_PER_TASK`, đếm rồi tạo, không atomic). Mọi đọc / xoá đi qua `Task.userId` (`src/modules/tasks/services/server/task-files.ts`).
- `Activity` (T008): server ghi `task_created`, `task_done`, `project_created` và (T040) `task_updated` trong cùng transaction với thay đổi — từ T044 cả khi bật / tắt lịch và gắn / bỏ gắn file vào công việc; `meta = { message }` (câu theo `ACTIVITY_MESSAGE` trong `shared/constants/labels.ts`, riêng `task_updated` theo `shared/utils/tasks/task-update-message.ts` — có thể chứa tên dự án hoặc tên file Drive; đọc ra cắt tối đa 200 ký tự), `createdAt` = cùng mốc với `completedAt`. `entityId` không có khoá ngoại: xoá công việc / dự án không xoá activity (`completionsByDay` bỏ công việc không còn `DONE`); xoá user thì cascade.
- `Task.calendarEventId` (dùng từ T030, không cần migration): id sự kiện Google Calendar trên lịch `primary` khi người dùng bật "Đẩy hạn chót lên Google Calendar"; client chỉ thấy `addToCalendar = calendarEventId !== null`. Chỉ `src/modules/tasks/services/server/task-calendar.ts` ghi cột này, luôn có điều kiện trên giá trị đã đọc. Xoá không gian cascade công việc và xoá luôn sự kiện (best-effort, T031, xem [02](02-google-cloud.md)); xoá dự án không xoá công việc (`SetNull`) nên sự kiện giữ nguyên.
- `Task.space` dùng `onDelete: Cascade`; `Task.project` dùng `SetNull` (công việc rơi về không gian).
- `Account` có `@@unique([userId, provider])` (T011, migration `20261126162202_account_unique_user_provider`): một user chỉ một tài khoản mỗi provider; thay cho `@@index([userId])` vì index mới có `userId` đứng đầu. Callback `signIn` chặn trước ở tầng app (xem [02-google-cloud.md](02-google-cloud.md)); ràng buộc là lớp chặn cuối ở DB.
  - Trước khi áp lên một DB đã có dữ liệu, kiểm không có dòng trùng (phải trả 0 dòng; có dòng thì dừng, xử lý tay):

    ```sql
    SELECT "userId", provider, COUNT(*) FROM "Account" GROUP BY "userId", provider HAVING COUNT(*) > 1;
    ```

  - Production (Neon `production`) **đã áp** (T056, 2026-12-15): câu kiểm trên trả 0 dòng, và log build Production của `main` @ `2b72780` báo `2 migrations found` rồi `No pending migrations to apply`. Với migration unique / check mới về sau, vẫn chạy câu kiểm tương ứng trên `main` (Neon → SQL Editor, branch `main`) trước khi Merge PR release; có dòng trùng thì `migrate deploy` lỗi, build dừng, production giữ bản cũ.
  - `migrate dev` từ chối chạy trong shell không tương tác khi migration thêm ràng buộc unique (Prisma cảnh báo và đòi xác nhận). Khi đó sinh SQL bằng `prisma migrate diff --from-url <DIRECT_URL dev> --to-schema-datamodel prisma/schema.prisma --script`, ghi vào `prisma/migrations/<timestamp>_<tên>/migration.sql`, đọc lại rồi áp bằng `npm run db:migrate`.
