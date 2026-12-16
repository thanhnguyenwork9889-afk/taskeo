# 08 · Deploy lên Vercel

Checklist dựng production lần đầu (nhiệm vụ T003) và dựng Preview (T045, mục 7). Hai môi trường và biến của từng môi trường: [01-environment.md](01-environment.md#hai-môi-trường).

| | production | Preview (development) |
|---|---|---|
| Vercel | Production, nhánh `main` | Preview, nhánh `develop` và mọi nhánh / PR khác `main` |
| Domain | `taskeo-zeta.vercel.app` | alias cố định `taskeo-git-develop-<scope>.vercel.app` + URL ngẫu nhiên theo từng deploy |
| Neon | branch `main` | branch `dev` (chung với máy local) |
| OAuth client | `Taskeo` | `Taskeo Dev` (chung với máy local) |
| Mẫu biến | `.env.production.example` | `.env.example` (giá trị như `.env.local`) + `AUTH_REDIRECT_PROXY_URL` |

Trong tài liệu này "Neon `main`" là branch production của Neon; tên thật trên console là `production` (xem [mục 9](#9-backup-và-khôi-phục-database-t055)).

Production dùng **secret riêng**: không chép `AUTH_SECRET`, `TOKEN_ENCRYPTION_KEY`, OAuth client hay chuỗi database từ `.env.local` (development) sang.

Không có staging. Bản **Preview** của Vercel chạy môi trường `development` với bộ biến development (mục 7). Mỗi biến trên Vercel chỉ tick **đúng một** Environment: giá trị production chỉ tick Production, giá trị development chỉ tick Preview.

## 1. Tạo project trên Vercel

1. Vercel → **Add New → Project** → Import repo GitHub của Taskeo. Framework: Next.js (tự nhận). Root Directory, Build / Install Command: để mặc định (`npm install` tự chạy `prisma generate` qua `postinstall`). Build Command thật nằm trong `vercel.json` (`node scripts/vercel-build.mjs`, T049) và ghi đè ô Build Command của dashboard.
2. Bấm Deploy luôn, chưa cần biến. Bản đầu build từ `main` và sẽ **chặn truy cập** (chế độ `misconfigured`) — đúng như mong đợi.
3. **Settings → Git → Production Branch** = `main`.
4. **Settings → Build and Deployment → Node.js Version** = `24.x` (khớp `engines` trong `package.json`).
5. **Settings → Deployment Protection → Vercel Authentication**: giữ **bật** (mặc định của gói Hobby). Nó chỉ chặn bản Preview, không chặn domain production. Preview đọc ghi Neon `dev` thật, nên tắt nó là mở dữ liệu đó ra internet. Vì cùng lý do, **không** tạo *Protection Bypass for Automation* hay *Shareable Link* cho project này: mỗi cái là một đường vào Preview không cần đăng nhập Vercel.

## 2. Domain

**Settings → Domains**: domain production là domain `*.vercel.app` Vercel cấp, đổi tên được nếu còn trống. Hiện tại: `taskeo-zeta.vercel.app`.

Đổi domain thì phải sửa redirect URI ở bước 3, Redeploy, và cập nhật domain trong docs này, `docs/01`, `docs/02`, `.env.production.example`.

URL ngẫu nhiên theo từng commit (`taskeo-abc123-….vercel.app`) không đăng ký redirect URI được (phải khớp chính xác, không wildcard). Bản Preview đăng nhập qua redirect proxy là alias develop (mục 7).

## 3. Tạo OAuth client trên Google Cloud

Google Cloud Console → **APIs & Services → Credentials → Create Credentials → OAuth client ID**, loại *Web application*, tên `Taskeo`.

- **Authorized redirect URIs**: `https://taskeo-zeta.vercel.app/api/auth/callback/google` (đúng từng ký tự, không có `/` cuối).
- Không cần *Authorized JavaScript origins*.

Consent screen đang ở chế độ Testing: chỉ test user đăng nhập được, refresh token hết hạn sau 7 ngày (hết khi làm T71).

Để chuyển sang In production (**Google Auth Platform → Audience → Publish app**), Google đòi điền trang Branding trước: App name `Taskeo`, support email, Application home page `https://taskeo-zeta.vercel.app`, Privacy policy `https://taskeo-zeta.vercel.app/privacy` (trang có sẵn trong app, T050), Terms of service `https://taskeo-zeta.vercel.app/terms` (T061; chỉ mở được sau khi release lên production), Authorized domains `taskeo-zeta.vercel.app`. Publish mà không gửi xác minh: người dùng thấy cảnh báo app chưa xác minh, tối đa 100 người dùng mới, và ai có tài khoản Google cũng đăng nhập được vào app.

## 4. Đặt biến môi trường trên Vercel

**Settings → Environment Variables**, mỗi biến chỉ tick Environment = **Production**, **không** tick Preview / Development. Tick Preview là đưa secret và database production lên mọi nhánh, mọi PR. Preview có bộ biến riêng ở mục 7. Tạo hai secret mới (chạy hai lần, mỗi lần một giá trị khác):

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Không dùng `npx auth secret` ở đây: lệnh đó ghi vào `.env.local` của máy dev.

| Biến | Giá trị |
|---|---|
| `NEXT_PUBLIC_APP_ENV` | `production` |
| `DATABASE_URL` | Neon `main` → Connect, bật *Connection pooling* (host có `-pooler`) |
| `DIRECT_URL` | Neon `main` → Connect, tắt *Connection pooling* |
| `AUTH_SECRET` | secret mới thứ nhất |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | client `Taskeo` |
| `TOKEN_ENCRYPTION_KEY` | secret mới thứ hai |

- Đánh dấu *Sensitive* cho mọi biến trừ `NEXT_PUBLIC_APP_ENV`.
- Không cần `AUTH_URL` / `AUTH_TRUST_HOST`: Auth.js tự tin host khi chạy trên Vercel.
- `TOKEN_ENCRYPTION_KEY` mất là không giải mã được token đã lưu: cất thêm một bản ở trình quản lý mật khẩu ([mục 8](#8-cất-giữ-và-đổi-token_encryption_key)).
- **Không** đặt `AUTH_REDIRECT_PROXY_URL` cho Production: app sẽ chặn truy cập (`misconfigured`).
- Không dán giá trị thật vào `.env.production.example` (file được commit).

## 5. Áp migration lên Neon `main`

**Tự động từ T049:** build Production chạy `prisma migrate deploy` trước `next build` ([03-database.md](03-database.md#migration-khi-deploy-production)). Log build có dòng `[taskeo build] VERCEL_ENV=production → …`, rồi phần của Prisma (`… migrations found`, `All migrations have been successfully applied` hoặc `No pending migrations to apply`). Migration bị chặn (quy tắc [thêm trước, xoá sau](03-database.md#thêm-trước-xoá-sau)) hoặc build không từ nhánh `main` → build đỏ trước khi chạm database, production giữ bản cũ: đọc log, sửa bằng PR mới. `migrate deploy` lỗi **giữa chừng** thì khác: xem *Migration lỗi* dưới.

Log build của bản Preview có dòng `[taskeo build] VERCEL_ENV=preview → chỉ next build, không migrate`; Preview không chạm database. Không thấy dòng `[taskeo build]` trong log → Vercel không dùng `vercel.json` (kiểm Settings → Build and Deployment không có override khác, file ở gốc repo).

**Kiểm trước mỗi release production (làm lần đầu ở T056, 2026-12-15):** làm theo thứ tự; bước 1 chỉ bắt buộc khi PR release có migration unique / check mới (khớp [03-database.md](03-database.md#migration-khi-deploy-production)).

1. Neon → SQL Editor, branch `main`: chạy câu kiểm dữ liệu đi kèm migration (với unique của `Account`: câu ở [03-database.md](03-database.md#khác-với-bản-kế-hoạch), dòng `Account`); phải trả 0 dòng, có dòng thì dừng, xử lý tay, chưa Merge PR release.
2. Mỗi lần Merge PR release: Vercel → Deployments → bản Production → Build Logs. Phải có `[taskeo build] VERCEL_ENV=production → …`, rồi `migrate deploy` báo `All migrations have been successfully applied` hoặc `No pending migrations to apply`, rồi `next build` xanh.
3. Mở log build Preview của một PR: phải có `[taskeo build] VERCEL_ENV=preview → chỉ next build, không migrate` và không có phần Prisma.

Phần Prisma trong log build Production in host Neon và tên database (không có mật khẩu): giữ log build ở chế độ riêng tư (Vercel → Settings → Security, *Build Logs and Source Protection* bật).

**Migration lỗi** (log có `migrate deploy` báo lỗi, các build sau báo `P3009` / *migrate found failed migrations*): Prisma đã ghi migration đó là *failed* và không áp gì thêm cho tới khi xử lý. Trong cửa sổ PowerShell như dưới (biến của Neon `main`):

1. `npx prisma migrate status`: xem tên migration lỗi.
2. Đọc lỗi trong log build, kiểm trên Neon `main` (SQL Editor) migration đã làm được tới đâu. File migration không tự `BEGIN` / `COMMIT` thì thường chưa đổi gì (lỗi giữa file làm cả file không có hiệu lực); file tự chia transaction (`BEGIN` … `COMMIT`, như khối tạo lại enum của Prisma) thì phần trước chỗ lỗi có thể đã áp — dọn tay phần đó hoặc áp nốt phần còn lại.
3. Chọn một đường, tuỳ chỗ hỏng:
   - **Dữ liệu sai, SQL đúng** (vd. dòng trùng chặn unique index): sửa dữ liệu trên `main`, rồi `npx prisma migrate resolve --rolled-back <tên migration>`. Build sau áp lại đúng file đó.
   - **SQL sai, sửa tay được ngay:** áp SQL đã sửa trên `main` bằng tay (SQL Editor), rồi `npx prisma migrate resolve --applied <tên migration>`. Sau đó đưa repo về khớp với cái đã áp, theo một trong hai cách:
     - PR sửa chính file migration lỗi cho đúng SQL đã áp (cùng lưu ý checksum ở `dev` như đường dưới). Production không chạy lại file này vì nó đã được ghi là *applied*.
     - Hoặc giữ file, và PR thêm migration **mới** chỉ khi nó chạy lại được không lỗi trên `main` đã áp tay (`CREATE INDEX IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`…). **Không** lặp lại DDL đã áp tay ở dạng thường: build sau lỗi "already exists", lại thành migration lỗi và P3009.
   - **SQL sai, sửa trong repo:** PR sửa chính file migration lỗi (được, vì nó chưa áp thành công ở production), rồi `--rolled-back` và Redeploy. Lưu ý: nếu file đó đã áp ở Neon `dev`, checksum ở `dev` lệch và `npm run db:migrate` sẽ báo migration bị sửa — xử lý ở `dev` (sửa tay schema / dữ liệu thử) trước khi tiếp tục.
   - Chỉ `--rolled-back` mà không sửa gì → build sau chạy lại đúng SQL cũ, lỗi lại, P3009 lần nữa.
4. Redeploy Production (mục 6), xem log: migration áp xong, `next build` chạy.

**Chạy tay** (dự phòng: build lỗi vì mạng / Neon ngủ, hoặc cần áp trước khi Merge) trên máy, trong **một cửa sổ PowerShell mới** (dấu nhắc `PS C:\...>`), mọi lệnh trong cùng cửa sổ đó, xong thì đóng để chuỗi kết nối không sót lại trong shell:

```powershell
$env:DATABASE_URL = Read-Host "DATABASE_URL (chuỗi có pooling của branch main)"
$env:DIRECT_URL = Read-Host "DIRECT_URL (chuỗi trực tiếp của branch main)"
npm run db:deploy
npx prisma migrate status
```

Mỗi dòng `Read-Host` hỏi một chuỗi: dán vào rồi Enter. Dán qua `Read-Host` thì lịch sử PowerShell (PSReadLine) chỉ lưu câu lệnh, không lưu chuỗi kết nối có mật khẩu; đừng gõ thẳng `$env:DATABASE_URL = "postgresql://..."`.

`migrate status` phải báo *Database schema is up to date*. Lỗi `Environment variable not found: DIRECT_URL` nghĩa là cửa sổ đó chưa có biến (đặt ở cửa sổ khác, hoặc đang dùng `cmd` / Git Bash). `db:deploy` (`prisma migrate deploy`) chỉ áp migration đã có trong repo, không tạo migration mới, không xoá dữ liệu. Chi tiết: [03-database.md](03-database.md#mỗi-môi-trường-một-database).

## 6. Deploy lại và kiểm tra

Đổi **bất kỳ** biến nào cũng phải build lại, không riêng `NEXT_PUBLIC_*`: Vercel chỉ áp biến cho lần deploy mới, và `NEXT_PUBLIC_*` được nhúng vào bundle lúc build.

**Deployments** → bản Production mới nhất → **⋯ → Redeploy**, bỏ tick *Use existing Build Cache*, chờ **Ready**.

Kiểm tra:

1. Mở `https://taskeo-zeta.vercel.app`: tiêu đề tab là `Taskeo`, không nhãn.
2. `/login` hiện nút "Đăng nhập bằng Google", không phải thông báo chặn truy cập. Nếu bị chặn: thiếu biến ở Environment Production, hoặc chưa build lại.
3. Bấm đăng nhập: trình duyệt sang `accounts.google.com`, tham số `redirect_uri` là `https://taskeo-zeta.vercel.app/api/auth/callback/google`, Google không báo `redirect_uri_mismatch`.

## 7. Dựng Preview

Bản Preview dùng **bộ giá trị development** (như `.env.local`): Neon `dev`, `AUTH_SECRET` và `TOKEN_ENCRYPTION_KEY` của dev, OAuth client `Taskeo Dev`. Lý do và cơ chế đăng nhập: [01-environment.md](01-environment.md#đăng-nhập-trên-preview-redirect-proxy). Người dùng tự bấm các bước dưới; Claude không nhập secret, chỉ kiểm URL đã deploy.

1. **Tìm alias develop.** Vercel → **Deployments**, lọc nhánh `develop` → mở bản mới nhất → mục *Domains*: alias dạng `taskeo-git-develop-<scope>.vercel.app`, không đổi giữa các lần deploy. Chưa có thì push nhánh `develop` một lần (cần người dùng cho phép push).
2. **Redirect URI.** Google Cloud Console → OAuth client `Taskeo Dev` → thêm `https://<alias develop>/api/auth/callback/google` ([02-google-cloud.md](02-google-cloud.md)). Không thêm URL ngẫu nhiên nào.
3. **Biến.** Trước khi chép, đối chiếu `.env.local` đúng là bộ development: `AUTH_GOOGLE_ID` là client `Taskeo Dev` (Cloud Console → Credentials), `DATABASE_URL` / `DIRECT_URL` trỏ branch `dev` (Neon → branch `dev` → Connect, so phần host `ep-…`). Rồi vào **Settings → Environment Variables**, mỗi biến chỉ tick Environment = **Preview** (để trống *Branch*: áp cho mọi nhánh), **không** tick Production:

   | Biến | Giá trị |
   |---|---|
   | `NEXT_PUBLIC_APP_ENV` | `development` |
   | `DATABASE_URL`, `DIRECT_URL` | Neon `dev`, như trong `.env.local` |
   | `AUTH_SECRET` | như trong `.env.local` |
   | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | client `Taskeo Dev`, như trong `.env.local` |
   | `TOKEN_ENCRYPTION_KEY` | **đúng** khoá trong `.env.local`: chung database thì phải chung khoá, khác khoá là token đã lưu không giải mã được |
   | `AUTH_REDIRECT_PROXY_URL` | `https://<alias develop>/api/auth` (không `/` cuối) |

   - Đánh dấu *Sensitive* cho mọi biến trừ `NEXT_PUBLIC_APP_ENV`.
   - **Không** đặt `AUTH_URL` / `NEXTAUTH_URL` cho Preview: next-auth thay origin của mọi request bằng giá trị đó, nên mọi bản Preview khai cùng một origin với redirect proxy và đăng nhập quay về sai chỗ.
   - Để trống `GOOGLE_PICKER_API_KEY`, `GOOGLE_CLOUD_PROJECT_NUMBER`: Picker trên Preview báo "chưa cấu hình" (ngoài phạm vi T045).
   - Đổi một giá trị ở `.env.local` (vd. đổi khoá, mục 8) thì sửa luôn biến Preview tương ứng.
4. **Deploy lại develop.** **Deployments** → bản `develop` mới nhất → **⋯ → Redeploy**, bỏ tick *Use existing Build Cache*. Alias develop phải chạy bản có đủ biến **trước** khi các Preview khác đăng nhập được. Các Preview build trước khi đặt biến thì vẫn bị chặn; deploy lại nếu cần.
5. **Kiểm tra** (cần đăng nhập Vercel vì Deployment Protection):
   1. Mở `https://<alias develop>/login`: tiêu đề tab `Taskeo · Dev`, có nút "Đăng nhập bằng Google". Bị chặn → `/login` nêu lý do (thiếu biến, `AUTH_REDIRECT_PROXY_URL` sai).
   2. Bấm đăng nhập: tham số `redirect_uri` gửi Google là `https://<alias develop>/api/auth/callback/google`.
   3. Trên một bản Preview khác alias (URL ngẫu nhiên của một PR): đăng nhập xong phải quay về đúng URL đó, đã đăng nhập.

Lưu ý:

- **Vòng tin cậy của Preview.** Redirect proxy chuyển mã OAuth về bất kỳ địa chỉ nào ghi trong `state`, miễn `state` giải mã được bằng `AUTH_SECRET` (`@auth/core/lib/actions/callback/index.js`: "We rely on the state being encrypted using a shared secret"); không có danh sách địa chỉ cho phép. Vì vậy mọi bản Preview và máy local cùng một vòng tin cậy, và **ai push được một nhánh lên repo là đọc được biến Preview** (secret dev, chuỗi kết nối Neon `dev`, `TOKEN_ENCRYPTION_KEY` dev) qua code chạy lúc build. Chấp nhận được với điều kiện:
  - chỉ người tin cậy có quyền push vào repo (GitHub → Settings → Collaborators);
  - Neon `dev` chỉ chứa dữ liệu thử và tài khoản Google thử, không có dữ liệu thật;
  - nếu repo public: PR từ fork phải được thành viên project cho phép trước khi Vercel deploy — kiểm ở cài đặt Git của project Vercel (tên mục chưa xác minh trong T045, đối chiếu tài liệu Vercel hiện hành);
  - *Sensitive* chỉ ẩn giá trị trên giao diện Vercel; code chạy lúc build vẫn đọc được.
  - nghi lộ biến Preview thì đổi `AUTH_SECRET`, secret OAuth client `Taskeo Dev`, `TOKEN_ENCRYPTION_KEY` (quy trình đổi khoá: [mục 8](#8-cất-giữ-và-đổi-token_encryption_key)) và reset mật khẩu role của Neon branch `dev` (Neon → Roles), rồi cập nhật các biến tương ứng (`DATABASE_URL`, `DIRECT_URL`…) ở cả Environment Preview lẫn `.env.local`.
- Consent screen ở Testing: người đăng nhập Preview phải là test user của project.
- Neon `dev` dùng chung: PR có migration mới thì áp migration lên `dev` (`npm run db:migrate` ở máy) trước khi mở Preview của PR đó; migration phá dữ liệu ảnh hưởng cả máy local lẫn mọi Preview ([03-database.md](03-database.md#mỗi-môi-trường-một-database)).
- Đổi `AUTH_SECRET` của Preview thì các Preview cũ chưa deploy lại sẽ không đăng nhập qua proxy được (lỗi check `state`).

## 8. Cất giữ và đổi `TOKEN_ENCRYPTION_KEY`

Token Google trong bảng `Account` (`access_token`, `refresh_token`, `id_token`) được mã hoá bằng `TOKEN_ENCRYPTION_KEY` (`src/core/crypto.ts`). Mất khoá là mất mọi token: người dùng phải kết nối Google lại. Biến trên Vercel đánh dấu *Sensitive* không đọc lại được, nên bản dự phòng duy nhất là trình quản lý mật khẩu.

### Cất khoá

- Mỗi khoá một mục riêng trong trình quản lý mật khẩu (Bitwarden, 1Password…), ví dụ `Taskeo · TOKEN_ENCRYPTION_KEY · production` và `Taskeo · TOKEN_ENCRYPTION_KEY · dev` (khoá dev dùng chung cho `.env.local` và Environment Preview).
- Ghi kèm ngày tạo. Khi đổi khoá, **giữ mục khoá cũ** (đổi tên thêm `· cũ, thay ngày …`): cần nó trong lúc đổi khoá và để đọc backup cũ (bước 6).
- Không dán khoá vào chat, issue, commit hay file `.env*.example`.

### Đổi khoá (không bắt người dùng đăng nhập lại)

App giải mã bằng khoá hiện tại, không được thì thử `TOKEN_ENCRYPTION_KEY_PREVIOUS`; luôn mã hoá bằng khoá hiện tại. Script `scripts/rotate-token-key.mjs` mã hoá lại token còn dùng khoá cũ (mặc định chỉ đếm, `--apply` mới ghi; chỉ ghi khi giá trị trong DB vẫn đúng là bản cũ, nên chạy được khi app đang hoạt động).

Production (người dùng tự làm; Claude không nhập secret). Khoá luôn **dán từ trình quản lý mật khẩu** (copy / paste), không gõ tay: nhập nhầm một khoá hợp lệ khác thì script vẫn chạy và mã hoá lại bằng khoá app không biết.

1. **Sinh khoá mới** thẳng vào clipboard (không in ra màn hình), dán ngay vào một mục mới trong trình quản lý mật khẩu trước khi đụng Vercel, rồi xoá clipboard:
   ```powershell
   node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))" | Set-Clipboard
   ```
   ```powershell
   Set-Clipboard -Value $null
   ```
2. **Trước khi sửa Vercel**, mở mục khoá **cũ** trong trình quản lý mật khẩu và chắc chắn nó là khoá đang chạy (ví dụ: `.env.local` / bản ghi lúc dựng production, đối chiếu vài ký tự cuối). Biến *Sensitive* không đọc lại được: ghi đè khi mục đó sai là mất khoá cũ vĩnh viễn.

   **Vercel → Settings → Environment Variables, Environment Production:** thêm `TOKEN_ENCRYPTION_KEY_PREVIOUS` = khoá **cũ**, sửa `TOKEN_ENCRYPTION_KEY` = khoá **mới**. Cả hai *Sensitive*. Dán thừa / thiếu ký tự ở `TOKEN_ENCRYPTION_KEY_PREVIOUS` (không ra 32 byte) thì mọi route Google lỗi ngay sau Redeploy (app kiểm khoá cũ ở mỗi lần giải mã, cố ý để sai cấu hình lộ sớm): sửa hoặc xoá biến đó rồi Redeploy lại.
3. **Redeploy** Production như mục 6, chờ **Ready**. Mở app, dùng thử Drive / Calendar: phải chạy bình thường. Từ đây token mới ghi bằng khoá mới, token cũ vẫn đọc được.
   - **Không rollback** (Instant Rollback, Redeploy bản cũ) về deployment build **trước bước 2** kể từ lúc này: bản đó chỉ biết khoá cũ, không đọc được token đã ghi bằng khoá mới và còn ghi thêm token bằng khoá cũ. Cần rollback code thì Redeploy một commit cũ **với biến hiện tại** (bỏ tick *Use existing Build Cache*), không chọn lại deployment cũ.
4. **Chạy script** trong một cửa sổ PowerShell mới (như mục 5), từ thư mục repo. `Read-Host -AsSecureString` không hiện chuỗi lên màn hình khi dán:
   ```powershell
   function Read-Secret($p) { [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host -AsSecureString $p))) }
   $env:DATABASE_URL = Read-Secret "DATABASE_URL (Neon main)"
   $env:TOKEN_ENCRYPTION_KEY = Read-Secret "Khoá MỚI"
   $env:TOKEN_ENCRYPTION_KEY_PREVIOUS = Read-Secret "Khoá CŨ"
   Set-Clipboard -Value $null
   node scripts/rotate-token-key.mjs
   ```
   Chuỗi kết nối dán nguyên như Neon đưa (mật khẩu đã mã hoá %); script từ chối chuỗi mà nó không đọc chắc được host. Bật *Clipboard history* của Windows (Win+V) thì xoá các mục khoá trong đó sau khi dán.
   Dry-run in `Database: <host>` và số giá trị theo từng loại. Đối chiếu host là Neon `main` (host Neon có dạng `ep-…-pooler.<vùng>.aws.neon.tech`). Có giá trị "không giải mã được" → nhiều khả năng dán nhầm một trong hai khoá: dừng, kiểm lại khoá, đừng `--apply`. Rồi ghi, với host vừa đối chiếu (script dừng nếu host khác):
   ```powershell
   node scripts/rotate-token-key.mjs --apply --expect-host=<host ở dòng Database>
   ```
   Dry-run còn giá trị khoá cũ cũng thoát mã 2, đó là bình thường. Sau `--apply`, script thoát mã 2 và in lý do khi còn việc (còn giá trị khoá cũ: dòng đổi giữa chừng do app vừa refresh token, dòng ghi lỗi): chạy lại lệnh `--apply`. Mã 1 là lỗi cấu hình / kết nối.
5. **Kiểm**, trước khi bỏ khoá cũ:
   - chạy lại `node scripts/rotate-token-key.mjs` (dry-run): số giá trị dùng khoá cũ và số "không giải mã được" đều phải là 0; script in "có thể bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS" và thoát mã 0;
   - còn giá trị "không giải mã được": **chỉ** coi là token hỏng từ trước khi dry-run đầu tiên ở bước 4 đã đếm được giá trị "khoá cũ" (khác 0) **và** số "không giải mã được" nhỏ, không tăng so với bước 4. Dán nhầm khoá CŨ thì mọi token khoá cũ thật đều rơi vào "không giải mã được" ở cả hai lần chạy (số bằng nhau, "khoá cũ" = 0): khi đó **dừng**, giữ nguyên `TOKEN_ENCRYPTION_KEY_PREVIOUS`, lấy lại đúng khoá cũ từ trình quản lý mật khẩu rồi chạy lại từ bước 4. Token hỏng thật: người dùng đó ngắt kết nối và kết nối Google lại; bỏ khoá cũ khi đã hiểu nguồn gốc từng giá trị;
   - mở app, dùng thử Drive / Calendar lần nữa: token đã mã hoá lại phải đọc được bằng khoá mới trên Vercel (lỗi ở đây = khoá nhập vào script khác khoá trên Vercel; khoá cũ vẫn còn nên chưa mất gì — xem *Ca sự cố*).
   Rồi xoá biến khỏi cửa sổ và đóng nó:
   ```powershell
   Remove-Item Env:DATABASE_URL, Env:TOKEN_ENCRYPTION_KEY, Env:TOKEN_ENCRYPTION_KEY_PREVIOUS
   ```
6. **Bỏ khoá cũ:** xoá `TOKEN_ENCRYPTION_KEY_PREVIOUS` ở Environment Production, Redeploy. Dùng thử Drive / Calendar: chạy bình thường, không phải kết nối Google lại. Từ đây cũng không rollback về deployment của bước 3. **Giữ** mục khoá cũ trong trình quản lý mật khẩu (đổi tên `· cũ, chỉ để đọc backup`) cho tới khi mọi backup / điểm PITR / branch Neon tạo trước bước 4 hết hạn: khôi phục chúng cần khoá cũ. Đổi khoá vì nghi lộ thì xem thêm *Ca sự cố*.

Dev (khoá dùng chung `.env.local` và Environment Preview, chung Neon `dev`):

- Bước 2 làm ở **cả hai** nơi: `.env.local` (thêm dòng `TOKEN_ENCRYPTION_KEY_PREVIOUS`, sửa `TOKEN_ENCRYPTION_KEY`) và Environment Preview trên Vercel; Redeploy `develop` (mục 7, bước 4).
- Bước 4–5: `node --env-file=.env.local scripts/rotate-token-key.mjs`, rồi thêm `--apply --expect-host=<host>` (host Neon `dev`, ở dòng `Database:`).
- Bản Preview build trước khi đổi biến chỉ biết khoá cũ: nó không đọc được token đã mã hoá lại và có thể ghi thêm token bằng khoá cũ. Deploy lại các Preview đang dùng, rồi chạy dry-run lần nữa trước khi bỏ khoá cũ ở bước 6 (xoá ở cả `.env.local` lẫn Environment Preview).

### Ca sự cố

- **Đổi nhầm khoá / quên giữ khoá cũ**, log có `kind: "decrypt_failed"` (hint "kiểm tra TOKEN_ENCRYPTION_KEY", xem [02-google-cloud.md](02-google-cloud.md)): đặt lại `TOKEN_ENCRYPTION_KEY` = khoá cũ (hoặc `TOKEN_ENCRYPTION_KEY_PREVIOUS` = khoá cũ nếu đã có token ghi bằng khoá mới), Redeploy. Route không xoá token khi giải mã lỗi, nên khôi phục khoá là đủ.
- **Mất khoá hẳn** (không còn bản nào): không cứu được token. Đặt khoá mới, Redeploy; mỗi người dùng vào app sẽ gặp lỗi Google, bấm ngắt kết nối (token bị xoá khỏi DB, trạng thái `disconnected-local`) rồi kết nối Google lại.
- **Nghi lộ khoá:** đổi khoá theo quy trình trên ngay. Khoá bị lộ cùng bản sao DB vẫn giải được token cũ trong bản sao đó, nên cân nhắc thu hồi token ở Google (người dùng ngắt kết nối và kết nối lại).

## 9. Backup và khôi phục database (T055)

Neon không có "bản backup" tách rời trên gói Free: bảo vệ dữ liệu là **lịch sử thay đổi** của branch (PITR). Trang Neon → project `taskeo` → branch → **Backup & Restore**.

**Số liệu của project này** (theo ảnh chụp trang Backup & Restore trên Neon console do người dùng gửi, 2026-12-15): gói **Free**, cửa sổ lịch sử **6 giờ**; *Create snapshot* có nút tạo tay, lịch tự động cần nâng gói. Hệ quả: lỗi dữ liệu phát hiện **sau hơn 6 giờ** thì không khôi phục theo thời điểm được; muốn giữ điểm lâu hơn thì tạo snapshot tay trước việc rủi ro (migration phá dữ liệu, release lớn). Số snapshot tối đa của gói Free chưa kiểm. Muốn kéo dài cửa sổ: *Configure* cạnh dòng "history window" (tuỳ gói) hoặc nâng gói.

Tên branch: trong tài liệu "Neon `main`" là branch **production** của Neon, tên thật trên console là `production` (mặc định); `dev` là branch development.

### Ba cách xem / khôi phục

| Cách | Ghi đè branch? | Dùng khi |
|---|---|---|
| **Preview data** (Backup & Restore, chọn thời điểm) | Không, chỉ xem | Kiểm xem dữ liệu ở thời điểm đó có đúng cái cần lấy lại không |
| **Create branch** từ thời điểm trong quá khứ (Branches → Create branch → chọn dữ liệu quá khứ / *Past data*) | Không, tạo branch mới | **Cách mặc định** khi sự cố và cho bản thử: lấy lại một phần dữ liệu, hoặc chuyển production sang branch mới |
| **Restore** (nút đen cùng trang) | **Có**: đưa chính branch về thời điểm đã chọn (nếu bấm trên `production` thì ghi đè dữ liệu đang chạy) | **Không bấm trên `production` khi chưa Preview data.** Chỉ dùng khi chắc chắn cần lùi cả branch; không dùng cho bản thử |

Nhãn nút có thể khác theo phiên bản giao diện Neon; nếu khác, ghi lại vào mục này.

### Thử khôi phục (không đụng production)

Làm tối đa mỗi quý (tab Release của sheet nhiệm vụ). Lịch sử chỉ 6 giờ nên chọn thời điểm trong **vài giờ gần đây**.

1. Neon → Branches → **Create branch**: tên `restore-test`, parent `production`, chọn thời điểm khoảng 1–2 giờ trước (múi giờ hiển thị là máy bạn). Branch mới có chuỗi kết nối riêng, **không** thêm vào Vercel.
2. Mở SQL Editor của branch `restore-test` và của `production`, chạy cùng câu đếm, rồi so:

   ```sql
   SELECT 'Space' AS bang, count(*) FROM "Space"
   UNION ALL SELECT 'Project', count(*) FROM "Project"
   UNION ALL SELECT 'Task', count(*) FROM "Task"
   UNION ALL SELECT 'TaskFile', count(*) FROM "TaskFile"
   UNION ALL SELECT 'Activity', count(*) FROM "Activity"
   UNION ALL SELECT 'Account', count(*) FROM "Account";
   ```

   Số dòng ở `restore-test` phải khớp với những gì có tại thời điểm đã chọn (bằng hoặc ít hơn `production` nếu từ đó có thêm dữ liệu). Kiểm thêm `SELECT count(*) FROM "Account" WHERE access_token NOT LIKE 'v1:%'` bằng 0 (token vẫn là bản mã hoá).
3. Ghi kết quả (ngày, thời điểm, thời gian làm, điều gặp) vào mục kết quả của file nhiệm vụ; sự cố thật thì tạo `docs/incidents/<ngày>.md` (thư mục chưa có, tạo khi cần).
4. **Xoá** branch `restore-test` (Branches → menu hàng → Delete). Neon tự đặt hạn cho branch thử (cột *Expires* ở trang Branches; ngày 2026-12-15 `restore-test` hiện hạn còn 23 giờ) nhưng đừng chờ: xoá tay để khỏi tốn dung lượng và để không còn chuỗi kết nối thừa.

### Khi có sự cố thật

1. Dừng ghi thêm nếu được (tạm dừng project trên Vercel tuỳ mức độ); ghi lại giờ phát hiện. Còn trong 6 giờ kể từ lúc dữ liệu đúng.
2. **Preview data** ở thời điểm ngay trước sự cố để chọn đúng giờ.
3. **Create branch** `restore-<ngày>` từ thời điểm đó. Kiểm như bước 2 ở trên.
4. Chọn một trong hai:
   - **4a. Lấy lại một phần** (mất ít dòng, phần còn lại của `production` vẫn đúng): chép phần dữ liệu cần thiết bằng SQL từ branch mới sang `production`.
   - **4b. Chuyển production sang branch mới** (dữ liệu hỏng diện rộng): ở Vercel đổi `DATABASE_URL` (có `-pooler`) và `DIRECT_URL` của Environment **Production** sang chuỗi của branch mới, rồi Redeploy. Trước khi Redeploy đọc SQL các migration chưa có ở branch mới: build Production chạy `migrate deploy` và sẽ áp lại chúng, kể cả migration phá dữ liệu.
5. Giữ branch `production` cũ tới khi chắc chắn rồi mới xoá. Cập nhật `.env.production.example` nếu host đổi (không ghi chuỗi thật).

**Lưu ý đặc thù Taskeo:**
- Token Google trong DB mã hoá bằng `TOKEN_ENCRYPTION_KEY`. Khôi phục dữ liệu mà token ghi bằng khoá **cũ** thì cần khoá đó ([mục 8](#8-cất-giữ-và-đổi-token_encryption_key)): giữ khoá cũ trong trình quản lý mật khẩu.
- Rollback code trên Vercel không lùi migration; khôi phục DB thì schema lùi theo thời điểm, nên code deploy phải tương thích schema đó ([03](03-database.md#thêm-trước-xoá-sau)).
- Thư mục Drive và sự kiện Calendar nằm ở Google, không nằm trong DB: khôi phục DB không lùi chúng, nên có thể lệch (task trỏ tới file đã xoá, sự kiện mồ côi).

## 10. Theo dõi lỗi bằng Sentry (T062)

Người dùng tự làm; app chạy bình thường khi chưa làm.

1. Tạo tài khoản / project ở [sentry.io](https://sentry.io), nền tảng **Next.js**. Không chạy wizard cài đặt (code đã có sẵn). Chép **DSN**.
2. Trong project: **Settings → Security & Privacy**, bật *Prevent Storing of IP Addresses*.
3. Vercel → **Settings → Environment Variables**: thêm `NEXT_PUBLIC_SENTRY_DSN` cho Production và Preview. Bật *Automatically expose System Environment Variables* để sự kiện có `release`.
4. Deploy lại (biến `NEXT_PUBLIC_*` nhúng lúc build).
5. Sentry → **Alerts**: bật email khi có lỗi mới. Bật *Spike Protection* (hoặc rate limit cho DSN): người ngoài không đăng nhập vẫn tạo được một số lỗi đăng nhập (`CallbackRouteError`, `InvalidCheck`) làm tốn quota. Hai loại này không bị lọc vì cũng báo lỗi cấu hình thật.
6. Kiểm trên Preview: gây một lỗi thử ở server và một ở trình duyệt, mở sự kiện trên Sentry, xác nhận không có message, email, token hay nội dung đã nhập.

## Về sau

- Domain riêng + consent screen In production: T71.
- Merge qua Pull Request (T72, T046): quy trình ở [07 mục Pull Request](07-workflow.md#pull-request). Preview của mỗi PR dùng cấu hình ở mục 7.
- Picker / Calendar trên Preview (referrer API key cho `*.vercel.app`): chưa làm.
