# T045 · Tách môi trường Preview / Production trên Vercel

| | |
|---|---|
| Nhánh | `chore/T045-vercel-preview-env` |
| Tạo từ | `develop` @ `1f2b917` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Đổi mã: trước là T044 (nhánh `chore/T044-vercel-preview-env`), đổi ngày 2026-12-10 vì mã T044 trùng với một nhiệm vụ khác đã merge vào develop (`2f312a3`, dòng sheet T112), nên ba nhiệm vụ T044–T046 của đợt này lùi một số (T044→T045, T045→T046, T046→T047). Commit cũ vẫn mang mã T044.

Nguồn: sheet nhiệm vụ, dòng **T63** "Tách môi trường Preview / Production trên Vercel + 2 database riêng (Neon branch)" (tab Release mục 1–2). Làm song song với T046 (dòng T72, merge qua PR) và T047 (dòng T74, đổi khoá token).

## 1. Docs – yêu cầu

**Mục tiêu:** bản Vercel **Preview** (nhánh `develop` và mọi nhánh / PR khác `main`) chạy được thật — đăng nhập Google, đọc ghi dữ liệu — trên database **Neon `dev`**, tách hẳn khỏi Production (Neon `main`, secret riêng). Hiện tại Preview bị coi là production và bị chặn vì không có biến (T003).

Quyết định (người dùng, 2026-12-09, trong chat):
1. Preview dùng chung Neon branch `dev` với máy local (đúng tab Release: "1 branch cho preview/dev, 1 cho production"). Hệ quả: Preview dùng **chung `TOKEN_ENCRYPTION_KEY`** với `.env.local` (cùng DB thì phải cùng khoá), chung OAuth client dev, `NEXT_PUBLIC_APP_ENV=development` → nhãn "Dev", tiêu đề `Taskeo · Dev`. Không thêm môi trường thứ ba vào app.
2. Đăng nhập Google trên URL ngẫu nhiên của từng PR: dùng **redirect proxy của Auth.js** (`AUTH_REDIRECT_PROXY_URL`, có sẵn trong `@auth/core` của next-auth 5.0.0-beta.32). Alias cố định của nhánh `develop` (`taskeo-git-develop-<scope>.vercel.app`) làm proxy; chỉ alias đó cần redirect URI trên OAuth client dev.

Cách redirect proxy chạy (đọc từ `node_modules/@auth/core/lib`): mọi bản có `AUTH_REDIRECT_PROXY_URL` gửi Google `redirect_uri = <proxy>/callback/google` và bật check `state` (origin gốc nằm trong state). Bản nào có origin trùng proxy (`isOnRedirectProxy`) thì nhận callback và chuyển tiếp về origin gốc. Điều kiện: proxy và bản Preview cùng `AUTH_SECRET` — đúng vì cùng Environment Preview.

**Phạm vi:**
- Code nhỏ, chặn lỗi cấu hình (fail closed): `AUTH_REDIRECT_PROXY_URL` chỉ hợp lệ ở môi trường `development`, phải là URL `https:` kết thúc bằng `/api/auth` (sau R1: phải trùng đúng dạng chuẩn `` `${url.origin}/api/auth` ``). Đặt ở production, hoặc sai dạng → `misconfigured` (bị chặn ở `/login`), không để Auth.js ném `TypeError` lúc bấm đăng nhập hay đưa luồng OAuth production qua bản Preview.
- Sửa chú thích "Preview được coi là production" ở `src/config/app.ts` cho đúng: vẫn giữ `preview → production` khi **không** đặt `NEXT_PUBLIC_APP_ENV` (quên đặt biến thì vẫn chặt nhất), nhưng Preview chuẩn đặt `development` tường minh.
- Docs: viết lại bảng hai môi trường (01) thành ba nơi chạy / hai bộ secret; checklist dựng Preview trên Vercel (08: biến Environment **Preview** từ giá trị dev, không bao giờ giá trị production; tìm alias develop; Deployment Protection); thêm redirect URI alias develop vào OAuth client dev (02); Neon `dev` dùng cho cả local và Preview, migration áp trước khi Preview của PR có migration mới chạy (03); `.env.example` thêm `AUTH_REDIRECT_PROXY_URL` (để trống ở local).
- Checklist việc người dùng tự bấm (Vercel, Google Cloud Console) nằm trong 08; Claude chỉ kiểm tra URL đã deploy.

**Ngoài phạm vi:**
- Google Picker và Calendar trên Preview (referrer `*.vercel.app` của API key, biến Picker): để trống ở Preview → Picker báo "chưa cấu hình". Production đã có T77.
- Quy trình PR, CI, branch protection: T046 (dòng T72), T52, T62.
- Migration tự động khi deploy: T67. Backup / PITR: T69.
- Đổi khoá `TOKEN_ENCRYPTION_KEY`: T047 (dòng T74).
- Database Neon riêng cho từng PR (Neon branching tự động).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Test `node`: `AUTH_REDIRECT_PROXY_URL` hợp lệ + đủ 5 biến ở `development` → `configured`; đặt ở `production` → `misconfigured`; sai dạng (không phải URL, `http:`, không kết thúc `/api/auth`) → `misconfigured`; không đặt → hành vi cũ không đổi (test cũ vẫn xanh).
- [x] Mỗi test mới đã thử đỏ bằng cách tạm phá bản sửa (ghi ở mục 3).
- [x] `src/config/app.ts`: chú thích mô tả đúng Preview; ánh xạ `preview → production` khi thiếu `NEXT_PUBLIC_APP_ENV` giữ nguyên (test cũ xanh).
- [x] 01, 02, 03, 08 và `.env.example` mô tả cùng một cấu hình: Preview = Neon `dev` + secret dev + `NEXT_PUBLIC_APP_ENV=development` + `AUTH_REDIRECT_PROXY_URL=https://<alias develop>/api/auth`; Production không có `AUTH_REDIRECT_PROXY_URL`; không còn câu "đừng bao giờ tick Preview".
- [x] 4 lệnh (typecheck, lint, test, build) xanh.
- [ ] **Chưa kiểm** (cần push + checklist 08 mục 7; xem Việc để sau): Sau khi người dùng làm checklist 08 và nhánh được push: alias develop mở được `/login` (không bị chặn), tiêu đề `Taskeo · Dev`; bấm đăng nhập thì `redirect_uri` gửi Google là `https://<alias develop>/api/auth/callback/google`. Kiểm đăng nhập trọn vòng trên một bản Preview khác alias (cần người dùng đăng nhập Google — Claude không nhập mật khẩu). Chưa push / chưa làm checklist → ghi "chưa kiểm" ở mục 7, không chặn merge phần code + docs.

**Tài liệu bị ảnh hưởng:** 01 môi trường · 02 Google · 03 DB · 08 deploy · `.env.example` · 04 kiến trúc (nếu đổi quy tắc chế độ chạy trong `src/config`)

## 2. Kế hoạch từng phần

Lập bởi `planner` (2026-12-10). Một nguồn sự thật ở `src/config/env.ts` (không `server-only`). Đã kiểm lại trong `@auth/core/lib/utils/env.js:39`: `config.redirectProxyUrl ??= env.AUTH_REDIRECT_PROXY_URL`, nên muốn tắt proxy thì truyền `""`, không truyền `undefined`.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Thêm `RedirectProxyIssue = "invalid" \| "not_allowed_in_production"` và các hàm thuần `resolveRedirectProxyIssue(appEnv, value)` (rỗng/undefined → `null`; production → `not_allowed_in_production`; không parse được, khác `https:`, path khác đúng `/api/auth`, có `/` cuối, query, hash, user:pass, khoảng trắng → `invalid`; không trim). Thêm `redirectProxyUrlIssue()`, `resolveEffectiveRedirectProxyUrl()` (có issue → `""`), `effectiveRedirectProxyUrl()`. `resolveAuthMode` thêm tham số 4, mặc định `null`; có issue → `misconfigured`, xét trước nhánh `configured` và `demo`. `getAuthMode` truyền issue vào. | `src/config/env.ts`, `env.test.ts` | `google-integrator` | node: các ca của `resolveRedirectProxyIssue` (hợp lệ / production / `it.each` 9 dạng sai); `resolveAuthMode` với issue (đủ 5 biến; thiếu hết ở development không được rơi về demo); `resolveEffectiveRedirectProxyUrl`; 3 ca `getAuthMode` qua `vi.stubEnv`. Test cũ thêm `stubEnv("AUTH_REDIRECT_PROXY_URL","")`. Đột biến: bỏ / dời dòng kiểm issue, bỏ nhánh production, bỏ kiểm `https:`, `endsWith` → `includes`, bỏ kiểm query/hash, `getAuthMode` không truyền issue, effective luôn trả value. |
| P2 | `auth.ts`: thêm `redirectProxyUrl: effectiveRedirectProxyUrl()`, vì route `/api/auth` không đi qua `getAuthMode`, nên phải chặn cả ở đây. `session.ts`: log `misconfigured` kèm mã lý do (không kèm URL). Sửa chú thích `proxy.ts` và `app.ts`; giữ `VERCEL_ENV_MAP`. | `src/server/auth/auth.ts`, `session.ts`, `session.test.ts`, `src/proxy.ts`, `src/config/app.ts`, `app.test.ts` | `google-integrator` (sau P1) | node: log có `redirectProxyUrl: "invalid"` ở `getViewer` và `getApiUserId`; "NEXT_PUBLIC_APP_ENV=development thắng VERCEL_ENV=preview". Đột biến: bỏ field log; đảo thứ tự xét trong `resolveAppEnv`. `auth.ts` không test trực tiếp (phủ qua P1). |
| P3 | Tách `MisconfiguredAlert` ra file riêng, props `{ appEnv, missing, redirectProxyIssue }` (chỉ mã lý do). Ở development: chỉ hiện "Thiếu biến" khi danh sách khác rỗng, và hiện câu giải thích cho từng lý do. Ở production: câu chung như cũ. | `src/app/(auth)/login/misconfigured-alert.tsx` (mới), `misconfigured-alert.test.tsx` (mới), `login-auth-panel.tsx` | `feature-builder` (sau P1) | jsdom: liệt kê biến thiếu; proxy sai mà không có dòng "Thiếu biến" rỗng; có cả hai; production chỉ hiện câu chung (không tên biến). Đột biến: xoá nhánh issue; luôn render "Thiếu biến"; bỏ kiểm `appEnv`. Kiểm `tsc --listFilesOnly` có in file test. |
| P4 | 01: bảng 3 nơi chạy / 2 bộ secret, thêm biến `AUTH_REDIRECT_PROXY_URL`, bỏ câu "không tick Preview". 04: thêm dòng `env.ts`. `.env.example`: biến để trống, có chú thích. `.env.production.example`: ghi "không đặt". | `docs/01`, `docs/04`, `.env.example`, `.env.production.example` | tự làm | grep: hết "đừng bao giờ tick" / "được coi là production"; `AUTH_REDIRECT_PROXY_URL` ghi nhất quán ở mọi nơi. |
| P5 | 08: thay đoạn "không tick Preview" bằng mục **Dựng Preview**: biến Environment Preview lấy từ giá trị dev; tìm alias develop; Deployment Protection; Redeploy không cache; cách kiểm `redirect_uri`. 02: OAuth client dev thêm redirect URI của alias develop. 03: Neon `dev` dùng chung cho local và Preview; migration phải áp lên `dev` trước khi Preview có migration mới chạy. | `docs/08`, `docs/02`, `docs/03` | tự làm | Đối chiếu với P4. |
| P6 | Sau khi người dùng làm checklist 08 và push: mở `/login` ở alias develop (không bị chặn, tiêu đề `Taskeo · Dev`); xem `redirect_uri`; xem header `x-nextjs-prerender`. Đăng nhập trọn vòng do người dùng tự làm. | — | tự làm | Thủ công (tiêu chí 6). |

Thứ tự: P1 → (P2 ∥ P3 ∥ P4 ∥ P5) → 4 lệnh → P6.

Rủi ro / phụ thuộc:
- Vercel Deployment Protection đang bật: callback qua alias develop và Preview của PR chỉ chủ project (đã đăng nhập Vercel) đi qua được. Giữ bật, vì tắt là mở Neon `dev` ra internet.
- Alias develop phải được deploy với đủ biến Preview **trước**. Đổi biến xong phải Redeploy không dùng cache.
- Proxy và Preview phải cùng `AUTH_SECRET`. Đổi secret thì các Preview cũ chưa build lại sẽ lỗi check `state`.
- Neon `dev` dùng chung: migration phá huỷ làm hỏng local và các Preview cũ. Migration tự động là T67.
- `TOKEN_ENCRYPTION_KEY` chung giữa Preview và `.env.local`: T047 (đổi khoá) phải hướng dẫn cập nhật cả Environment Preview. Báo chéo khi làm T047.
- Docs 08 mục 6 nói `/login` giữ chế độ lúc build, nhưng `LoginAuthPanel` có `await connection()`: kiểm ở P6 rồi sửa docs cho đúng.
- Consent screen đang ở Testing: người đăng nhập Preview phải là test user của OAuth client dev.

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-10, trong chat: "Duyệt, làm P1") · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `b0f0a10` | `env.test.ts` +29 ca: `resolveRedirectProxyIssue` (null, hợp lệ, production, 11 dạng sai gồm `?`/`#` rỗng), `resolveEffectiveRedirectProxyUrl`, `resolveAuthMode` với issue, 3 ca `getAuthMode`. Đột biến (a)–(h) và (f') đều làm đỏ ít nhất một ca: bỏ / dời kiểm issue → 5 ca; bỏ nhánh production → 3; bỏ `https:` → 3; `includes` → 2; bỏ search/hash → 2; chỉ bỏ kiểm `?`/`#` trên chuỗi gốc → 2 ca rỗng; `getAuthMode` không truyền issue → 2; effective luôn trả value → 1 | ✅ | ✅ | ✅ 4483/4483 | ✅ |

| P2 | `f9be5d5` | `session.test.ts`: log `misconfigured` có `redirectProxyUrl` (mã lý do, không URL) ở `getViewer` + `getApiUserId` (3 ca mới, 1 ca cũ siết kỳ vọng); `app.test.ts`: "NEXT_PUBLIC_APP_ENV=development wins over NEXT_PUBLIC_VERCEL_ENV=preview". Đột biến: bỏ field log → 4 ca đỏ; xét `vercelEnv` trước `appEnv` → ca mới + 3 ca cũ đỏ. `auth.ts` (`redirectProxyUrl: effectiveRedirectProxyUrl()`) không test trực tiếp vì kéo Prisma/NextAuth — logic phủ ở P1; đã kiểm `@auth/core/index.d.ts:502` có `redirectProxyUrl?: string` | ✅ | ✅ | ✅ 4491/4491 | ✅ |
| P3 | `63c3c1b` | `misconfigured-alert.test.tsx` (jsdom, 4 ca): liệt kê biến thiếu; proxy sai không in "Thiếu biến" rỗng; cả hai; production chỉ câu chung. Đột biến: xoá nhánh issue → 2 ca đỏ; luôn render "Thiếu biến" → 1; bỏ kiểm `appEnv` → 1. Không test nhánh `not_allowed_in_production` ở development (tổ hợp không xảy ra). Câu cuối ở development đổi thành "Sửa trong .env.local rồi khởi động lại (bản Preview: sửa biến trên Vercel rồi deploy lại)" vì Preview giờ chạy development | ✅ | ✅ | ✅ | ✅ |

| P4 | `e23cb1a` | Không có test (docs). 01: bảng 3 nơi chạy / 2 bộ secret, mục *Đăng nhập trên Preview: redirect proxy*, biến `AUTH_REDIRECT_PROXY_URL`, chế độ `misconfigured` thêm lý do; sửa luôn bảng biến bị ngắt bởi dòng trống trước `GOOGLE_PICKER_API_KEY`. 04: dòng `env.ts`. `.env.example` thêm biến (trống), `.env.production.example` ghi không đặt. Grep: hết "đừng bao giờ tick Preview" / "được coi là production" | ✅ | ✅ | ✅ 4491/4491 | ✅ |
| P5 | `31db022` | Không có test (docs). 08: bảng production / Preview, mục **7. Dựng Preview** (alias develop, redirect URI, biến Preview, redeploy, kiểm tra, lưu ý); mục 6 đổi lý do build lại thành "Vercel chỉ áp biến cho lần deploy mới" (bỏ khẳng định prerender, sẽ kiểm ở P6). 02: redirect URI alias develop vào `Taskeo Dev`. 03: Neon `dev` dùng chung local + Preview, migration áp trước khi mở Preview | ✅ | ✅ | ✅ | ✅ |

Ghi chú môi trường: worktree ban đầu dùng junction `node_modules` → Turbopack báo *Could not find the Next.js package* khi build. Đã thay bằng `npm ci` trong worktree; build xanh.

## 4. Review code

Reviewer đã chạy (2026-12-10, trên `git diff develop...HEAD`, 20 file): `layer-reviewer` (không có phát hiện), `typescript-reviewer`, `security-reviewer`. Đã tự kiểm lại R1 bằng `node` (các chuỗi dưới đều ra `pathname === "/api/auth"`), R2 và R4 bằng cách đọc `@auth/core/lib/actions/callback/index.js:25-35` và `next-auth/lib/env.js:5-11`.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/config/env.ts` `resolveRedirectProxyIssue` | Kiểm trên URL đã chuẩn hoá (`url.pathname`, `url.protocol`), còn Auth.js nối chuỗi thô `${redirectProxyUrl}/callback/google` làm `redirect_uri`. Các chuỗi `https:h/api/auth`, `https:///h/api/auth`, `https://h/./api/auth`, `https://h/api/auth/../auth`, `HTTPS://H.VERCEL.APP/api/auth`, `https://h:443/api/auth` được coi là hợp lệ nhưng gửi Google `redirect_uri` sai / khác URI đã đăng ký — lỗi chỉ lộ lúc bấm đăng nhập. Đề xuất: bắt buộc `` value === `${url.origin}/api/auth` `` (gộp luôn kiểm `?`/`#`/khoảng trắng/user:pass) + thêm ca test | typescript |
| R2 | MEDIUM | `docs/08-deploy.md` mục 7 (rủi ro do `@auth/core`) | Proxy chuyển tiếp code OAuth về bất kỳ origin nào trong `state` giải mã được (thư viện ghi: "We rely on the state being encrypted using a shared secret"), không allowlist. Vòng tin cậy = mọi bản Preview + máy local (chung `AUTH_SECRET`); ai push được nhánh thì đọc được env Preview (secret dev, Neon `dev`, `TOKEN_ENCRYPTION_KEY`). Rủi ro chấp nhận được khi Preview chỉ cho người tin cậy, nhưng docs chưa nêu | security |
| R3 | LOW | `docs/08-deploy.md` mục 1 bước 5 / mục 7 | Không cảnh báo Protection Bypass for Automation / Shareable Links: tạo chúng là mở Preview (Neon `dev` thật) cho người ngoài | security |
| R4 | LOW | `docs/08-deploy.md` mục 7 | Không cảnh báo đặt `AUTH_URL` / `NEXTAUTH_URL` trên Preview: `reqWithEnvURL` ghi đè origin của request, mọi Preview khai cùng origin trong `state`, luồng proxy hỏng | security |
| R5 | LOW | `docs/08-deploy.md` mục 7 bước 3 | Chép giá trị từ `.env.local` mà không đối chiếu trước `AUTH_GOOGLE_ID` là client `Taskeo Dev` và `DATABASE_URL` trỏ branch `dev` | security |
| R6 | LOW | `src/config/env.ts` | Không giới hạn host proxy (vd. `*.vercel.app`). Chỉ người sửa env Vercel đặt được biến; đánh đổi với domain tuỳ chỉnh | typescript, security |
| R7 | LOW | `src/server/auth/auth.ts:59` | `effectiveRedirectProxyUrl()` chạy lúc nạp module: `NEXT_PUBLIC_APP_ENV` sai → import `auth.ts` ném lỗi. Fail fast, thống nhất với app | typescript |
| R8 | LOW | `vitest.config.mts` project `node` | Không bật `unstubEnvs: true`; hiện dựa vào `afterEach(vi.unstubAllEnvs)` từng file (đang đủ) | typescript |
| R9 | LOW | `src/server/auth/session.test.ts` (2 ca `getViewer` cuối) | Hai ca gần trùng nhau (`not_allowed_in_production` và `invalid` đều kiểm cùng một field log) | typescript |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: `resolveRedirectProxyIssue` chỉ chấp nhận khi `` value === `${url.origin}/api/auth` `` (sau khi parse được và là `https:`); bỏ các kiểm riêng (khoảng trắng, `?`, `#`, search, hash, user:pass, pathname) vì so dạng chuẩn đã gộp. Test: +10 ca invalid (`https:h…`, `https:///h…`, `/./`, `/../`, host chữ hoa ×2, `:443`, `api%2Fauth`, `"   "`, IPv6 không chuẩn `[0:0::1]`), +2 ca hợp lệ (`:8443`, `[::1]`). Đỏ trước khi sửa: 8 ca mới (`api%2Fauth`, `"   "` đã bị code cũ bắt). Đột biến: quay về chỉ kiểm pathname → 14 ca đỏ; so `toLowerCase()` → 2 ca chữ hoa đỏ. Docs 01: ghi rõ dạng chuẩn (host viết thường, không `:443`) | `aed5c3c` |
| R2 | đã sửa: 08 mục 7, lưu ý **Vòng tin cậy của Preview** (proxy không allowlist origin; ai push được nhánh đọc được biến Preview; điều kiện chấp nhận: quyền push chỉ cho người tin cậy, Neon `dev` chỉ dữ liệu thử, duyệt deploy PR từ fork, nghi lộ thì đổi secret) | `aed5c3c` |
| R3 | đã sửa: 08 mục 1 bước 5, không tạo Protection Bypass for Automation / Shareable Link | `aed5c3c` |
| R4 | đã sửa: 08 mục 7 bước 3, không đặt `AUTH_URL` / `NEXTAUTH_URL` cho Preview | `aed5c3c` |
| R5 | đã sửa: 08 mục 7 bước 3, đối chiếu `AUTH_GOOGLE_ID` (client `Taskeo Dev`) và host Neon `dev` trước khi chép `.env.local` | `aed5c3c` |
| R6 | bỏ qua: chỉ người sửa được biến Vercel mới đặt được giá trị; allowlist `*.vercel.app` sẽ cản domain riêng sau này (T71). Đã chặn production + dạng chuẩn | — |
| R7 | bỏ qua: fail fast khi `NEXT_PUBLIC_APP_ENV` sai là hành vi chủ ý, thống nhất với `getAppEnv` ở mọi nơi | — |
| R8 | bỏ qua: các file test đều `afterEach(vi.unstubAllEnvs)`; đổi cấu hình vitest chung nằm ngoài phạm vi | — |
| R9 | đã sửa: gộp hai ca `getViewer` thành `it.each(["not_allowed_in_production", "invalid"])`, cả hai dòng kiểm `{ missing: [], redirectProxyUrl: issue }`. Đột biến bỏ field log → cả hai dòng + 2 ca `getApiUserId` đỏ | `aed5c3c` |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 4503/4503 (167 file) · build ✅. Commit trước bước 5: `eb979a0`.

## 6. Review lại

Vòng 1 (2026-12-10, `git diff eb979a0..HEAD`, `layer-reviewer` + `typescript-reviewer` + `security-reviewer`): **không còn CRITICAL / HIGH / MEDIUM**. `typescript-reviewer` thử thêm ca biên bằng node (IDN Unicode → invalid, punycode → ok, tab/newline → invalid, `\`, `:`, `:0443`, host percent-encode, IP hex → invalid; alias `taskeo-git-develop-abc.vercel.app` → ok) — không có phát hiện. LOW đã xử lý luôn (chỉ docs):
- mục 1 / P1 của file này còn mô tả quy tắc kiểm cũ → thêm ghi chú dạng chuẩn sau R1 (layer);
- 01: host phải ASCII / punycode (layer, typescript);
- 08 "nghi lộ biến Preview": thêm reset mật khẩu role Neon `dev` + cập nhật chuỗi kết nối; thêm câu *Sensitive* chỉ ẩn trên giao diện (security);
- 08 "PR từ fork": tên mục trên Vercel chưa xác minh → viết lại thành điều cần kiểm, không khẳng định công tắc (security).
Bỏ qua: câu "ai push được nhánh đọc được biến Preview" là suy luận từ cách Vercel build, không có nguồn trong repo — chấp nhận (layer). Dấu chấm cuối host được chấp nhận — vô hại vì chuỗi thô bằng chuỗi đăng ký (typescript).

## 7. Final

**Tóm tắt:** Vercel Preview giờ là nơi chạy thứ hai của môi trường `development`: Neon `dev`, bộ secret dev, `NEXT_PUBLIC_APP_ENV=development`, đăng nhập Google qua redirect proxy của Auth.js (`AUTH_REDIRECT_PROXY_URL` trỏ alias nhánh `develop`). Code: `src/config/env.ts` kiểm biến proxy (chỉ ở development, đúng dạng chuẩn `` `${url.origin}/api/auth` ``; sai / đặt ở production → `misconfigured`, xét trước `configured` và `demo`); `auth.ts` truyền `""` để tắt proxy khi biến không hợp lệ (route `/api/auth` không qua `getAuthMode`); log `misconfigured` ghi mã lý do, không ghi URL; `/login` ở development nêu lý do, production giữ câu chung. Docs: checklist dựng Preview cho người dùng tự bấm (08 mục 7), vòng tin cậy của Preview, redirect URI alias develop, Neon `dev` dùng chung.

**Tiêu chí nghiệm thu:** 5/6 đạt (đánh dấu ở mục 1). Tiêu chí 6 (kiểm thật trên Preview đã deploy, P6) **chưa kiểm**: cần push nhánh `develop` và người dùng làm checklist 08 mục 7; theo spec không chặn merge phần code + docs.

**Kiểm cuối:** typecheck ✅ · lint ✅ · test ✅ 4503/4503 (167 file) · build ✅ (2026-12-10, worktree T045 với `node_modules` riêng).

**Tài liệu đã cập nhật:** 01 (môi trường, biến, chế độ chạy), 02 (redirect URI), 03 (Neon `dev` dùng chung), 04 (`env.ts`), 08 (mục 7 Dựng Preview, lưu ý bảo mật), `.env.example`, `.env.production.example`, `docs/tasks/README.md`.

**Merge vào develop:** commit `e230232`, 2026-12-10 (trước đó gộp `develop` vào nhánh ở `c95606f` để giữ cả dòng T044 của nhiệm vụ khác trong README)

**Sheet nhiệm vụ:** dòng T63 cập nhật sau merge, sau khi người dùng trả lời câu hỏi push (bước 7, mục 8; kết quả nêu trong báo cáo cuối lượt).

**Việc để sau:**
- P6 · kiểm thật: người dùng làm checklist 08 mục 7 (alias develop, redirect URI, biến Preview, redeploy), rồi kiểm `/login` ở alias develop, `redirect_uri`, đăng nhập trọn vòng trên một Preview khác alias. Kiểm luôn khẳng định cũ "`/login` giữ chế độ lúc build" (header `x-nextjs-prerender`) và sửa 08 mục 6 nếu cần.
- 08: xác minh tên mục "duyệt deploy PR từ fork" trên Vercel.
- T047 (đổi khoá): hướng dẫn phải cập nhật cả `TOKEN_ENCRYPTION_KEY` của Environment Preview.
- Picker / Calendar trên Preview (referrer API key `*.vercel.app`): ngoài phạm vi.
- LOW bỏ qua: R6 (allowlist host proxy), R7, R8 — lý do ở mục 5.
