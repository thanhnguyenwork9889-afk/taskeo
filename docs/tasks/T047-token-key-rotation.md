# T047 · Cất giữ TOKEN_ENCRYPTION_KEY production + quy trình đổi khoá

| | |
|---|---|
| Nhánh | `feat/T047-token-key-rotation` |
| Tạo từ | `develop` @ `1f2b917` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Đổi mã: trước là T046 (nhánh `feat/T046-token-key-rotation`), đổi ngày 2026-12-10 vì mã T044 trùng với một nhiệm vụ khác đã merge vào develop (`2f312a3`, dòng sheet T112), nên ba nhiệm vụ T044–T046 của đợt này lùi một số (T044→T045, T045→T046, T046→T047). Commit cũ vẫn mang mã T046.

Nguồn: sheet nhiệm vụ, dòng **T74**.

## 1. Docs – yêu cầu

**Mục tiêu:** Đổi khoá không bắt đăng nhập lại: decrypt thử khoá hiện tại rồi TOKEN_ENCRYPTION_KEY_PREVIOUS; script mã hoá lại mọi token trong DB bằng khoá mới; docs cất khoá ở trình quản lý mật khẩu + từng bước đổi khoá (quyết định người dùng 2026-12-09).

**Phạm vi:**
- `src/server/crypto.ts`: biến tuỳ chọn `TOKEN_ENCRYPTION_KEY_PREVIOUS`. `encrypt()` luôn dùng khoá hiện tại. `decrypt()` thử khoá hiện tại, AES-GCM không xác thực được thì thử khoá cũ (nếu có); cả hai hỏng → `TokenDecryptError` như cũ. Khoá cũ đặt mà sai dạng (không phải 32 byte base64) → lỗi cấu hình (`Error`, không phải `TokenDecryptError`), message không chứa giá trị khoá.
- Script chạy tay bằng Node (`scripts/`, cùng kiểu `node --env-file=… scripts/….mjs`) mã hoá lại `Account.access_token`, `refresh_token`, `id_token` của mọi dòng: mặc định chỉ đếm (dry-run), cờ `--apply` mới ghi. Dòng giải mã được bằng khoá cũ → mã hoá lại bằng khoá mới, `UPDATE` có điều kiện "giá trị vẫn là ciphertext cũ" (app có thể refresh token cùng lúc). Dòng đã dùng khoá mới → bỏ qua; dòng không giải mã được bằng khoá nào → không đụng, chỉ đếm. Chạy lại lần hai: 0 dòng cần đổi.
- Script được phép chạy trên database production (đó là mục đích), nhưng: bắt buộc có cả hai khoá và hai khoá khác nhau; trước khi ghi in host database (không in user / mật khẩu) để người chạy đối chiếu; không in token, khoá hay ciphertext.
- Tránh chép tay logic AES-GCM lần thứ hai nếu được (hiện `scripts/dev-create-doc.mjs` đã chép một bản): planner chọn cách cho script dùng chung phần lõi với `crypto.ts`.
- Tài liệu: quy trình cất khoá ở trình quản lý mật khẩu (khoá production và khoá dev là hai mục riêng) và từng bước đổi khoá (sinh khoá → đặt `TOKEN_ENCRYPTION_KEY_PREVIOUS` = khoá cũ, `TOKEN_ENCRYPTION_KEY` = khoá mới trên Vercel → redeploy → script dry-run rồi `--apply` → dry-run còn 0 dòng khoá cũ → bỏ biến khoá cũ → redeploy); ca mất khoá (người dùng phải kết nối Google lại); ca dev (khoá dev dùng chung `.env.local` + Environment Preview).

**Ngoài phạm vi:**
- Gắn mã khoá vào payload (tiền tố `v2:<kid>`): định dạng `v1` giữ nguyên.
- Tự động đổi khoá theo lịch; đổi `AUTH_SECRET` hay secret OAuth.
- Thực sự đổi khoá production (người dùng tự làm theo tài liệu khi cần).
- Sửa `scripts/dev-create-doc.mjs` ngoài việc cần để nó giải mã được trong lúc đang đổi khoá (nếu planner thấy cần).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Unit test `crypto`: payload mã hoá bằng khoá hiện tại → giải mã được; bằng khoá cũ (đặt `TOKEN_ENCRYPTION_KEY_PREVIOUS`) → giải mã được; bằng khoá thứ ba → `TokenDecryptError`; `encrypt()` khi có cả hai khoá tạo payload chỉ khoá hiện tại giải mã được.
- [x] Unit test: `TOKEN_ENCRYPTION_KEY_PREVIOUS` rỗng / không đặt → hành vi như trước; đặt sai dạng → `Error` cấu hình (không phải `TokenDecryptError`), message không chứa giá trị.
- [x] `TOKEN_ENCRYPTION_KEY_PREVIOUS` không nằm trong `AUTH_ENV_VARS`: thiếu nó không làm app thành `misconfigured`.
- [x] Test cho logic của script (phân loại từng giá trị: khoá mới / khoá cũ / không giải mã được / rỗng; dữ liệu cần ghi): dry-run không ghi gì; `--apply` chỉ ghi giá trị dùng khoá cũ, với điều kiện ciphertext cũ; chạy lần hai không còn gì để ghi; thiếu một khoá hoặc hai khoá trùng nhau → dừng trước khi chạm DB.
- [x] Script không in token, khoá, ciphertext hay chuỗi kết nối đầy đủ (đọc code + test đầu ra).
- [x] `docs/08-deploy.md` có mục quy trình cất khoá + đổi khoá + ca mất khoá; `docs/01-environment.md` và các `.env*.example` có biến mới (để trống, ghi chú); `docs/02-google-cloud.md` trỏ "khôi phục khoá cũ" về mục đó; `docs/04-architecture.md` ghi script mới và hành vi khoá cũ của `crypto.ts`.
- [x] Kiểm tay trên dev (người dùng đặt biến): đổi khoá dev theo tài liệu, chạy script trên Neon `dev`, Drive / Calendar vẫn chạy mà không phải kết nối Google lại. Đạt ở [T067](T067-token-key-rotation-drill.md) (2026-12-20); script phải sửa lỗi cột `id` mới chạy được. Không còn bước Environment Preview (đã bỏ ở T063).
- [x] 4 lệnh (typecheck, lint, test, build) xanh.

**Tài liệu bị ảnh hưởng:** 01 môi trường · 02 Google · 04 kiến trúc · 08 deploy

## 2. Kế hoạch từng phần

Thiết kế (planner):
- Lõi AES-GCM thuần `src/server/token-cipher.mts`: chỉ import `node:crypto`, không `server-only`, không `@/`, không đọc env. Xuất `KEY_BYTES`, `parseKey(raw, name)` (ném `Error` không chứa giá trị), `encryptWithKey`, `decryptWithKey` (trả `string | null`). Đuôi `.mts` để Node 24 chạy thẳng (type stripping, repo không có `"type": "module"`); chỉ dùng cú pháp xoá được. `crypto.ts` import `./token-cipher.mts`; bật `allowImportingTsExtensions` trong tsconfig (đã có `noEmit`). Không thêm dependency.
- Logic thuần của script `src/server/token-key-rotation.mts`: `validateRotationEnv`, `classify` (`current` / `previous` / `undecryptable` / `empty`), `planRow`, `rotateAccounts(rows, keys, { apply, updateRow })` (writer truyền vào → test bằng fake), `formatSummary` (chỉ số đếm). Script `scripts/rotate-token-key.mjs` chỉ lo argv, Prisma, in ra.
- Ghi có điều kiện theo dòng: `account.updateMany({ where: { id, <cột đổi>: <ciphertext cũ> }, data })`; `count === 0` → đếm "đổi giữa chừng", nhắc chạy lại.
- Rào chắn: `validateRotationEnv` chạy trước `new PrismaClient`; thiếu khoá / sai dạng / hai khoá trùng (`Buffer.equals`) / tham số lạ → dừng; luôn in `host` của `DATABASE_URL` (không user, mật khẩu); chỉ `--apply` mới ghi.
- `scripts/dev-create-doc.mjs` dùng lõi chung, thử khoá hiện tại rồi khoá cũ: bỏ bản chép tay và chạy được trong lúc đổi khoá.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Lõi AES-GCM thuần, bật `allowImportingTsExtensions`; kiểm `node` import được file `.mts` và `build` không hỏng | `src/server/token-cipher.mts`, `tsconfig.json` | google-integrator | `token-cipher.test.ts`: mã hoá rồi giải mã đúng; sai khoá / sai định dạng → `null`; `parseKey` sai dạng ném `Error` không chứa giá trị |
| P2 | `crypto.ts` dùng lõi; đọc `TOKEN_ENCRYPTION_KEY_PREVIOUS`; decrypt thử khoá hiện tại rồi khoá cũ | `src/server/crypto.ts` | google-integrator | `crypto.test.ts`: khoá hiện tại / khoá cũ / khoá thứ ba → `TokenDecryptError`; `encrypt` chỉ khoá hiện tại giải được; khoá cũ rỗng như trước; sai dạng → `Error`. `env.test.ts`: thiếu khoá cũ không thành `misconfigured` |
| P3 | Logic thuần của script | `src/server/token-key-rotation.mts` | api-builder | Phân loại 4 ca; dry-run không gọi `updateRow`; `--apply` chỉ ghi cột khoá cũ, `where` mang ciphertext cũ; count 0 → bỏ qua; lần hai 0 việc; thiếu / trùng khoá ném lỗi; `formatSummary` không chứa token, khoá, ciphertext, URL |
| P4 | Script I/O mỏng: `node --env-file=… scripts/rotate-token-key.mjs [--apply]` | `scripts/rotate-token-key.mjs` | api-builder | Không unit test (logic ở P3); dry-run tay trên DB dev |
| P5 | `dev-create-doc.mjs` dùng lõi, thử cả hai khoá | `scripts/dev-create-doc.mjs` | api-builder | Chạy tay |
| P6 | Docs 01 / 02 / 04 / 08, `.env.example`, `.env.production.example` | `docs/`, `.env*.example` | tự làm | Không |

Thứ tự: P1 → (P2, P3, P5 song song) → P4 → P6.

Rủi ro / phụ thuộc:
- Node chạy `.mts` trong `src/` và Turbopack / ESLint với import đuôi `.mts`: P1 phải kiểm `node` và `build` trước khi làm tiếp. Hỏng → dự phòng `token-cipher.mjs` + `token-cipher.d.mts`.
- `token-cipher.mts` không có `server-only`: chấp nhận vì không đọc bí mật; ghi chú trong file và docs 04.
- Bảng Account nhỏ, `findMany` một lần; chia lô bằng cursor để sau nếu cần.
- Kiểm tay trên dev cần người dùng đổi biến ở `.env.local` và Environment Preview cùng lúc (chung Neon `dev`).

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-10)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `b90038b` | `token-cipher.test.ts` (26) | ✅ | ✅ | ✅ 4554 | ✅ |
| P2 | `ad50166` | `crypto.test.ts` +15, `env.test.ts` +1 | ✅ | ✅ | ✅ 4590 | ✅ |
| P3 | `161417e` | `token-key-rotation.test.ts` (21) | ✅ | ✅ | ✅ 4590 | ✅ |
| P4 | `3013b32` | — (logic ở P3); chạy tay: thiếu biến, khoá trùng, tham số lạ → dừng; DB giả chỉ in host + tên lỗi | ✅ | ✅ | ✅ 4590 | ✅ |
| P5 | `25ac7f0` | — ; chạy tay: rào chắn, import `.mts` được Node nạp | ✅ | ✅ | ✅ 4590 | ✅ |
| P6 | `c974c28` | — (chỉ tài liệu) | — | — | — | — |

Ghi chú: P2–P5 kiểm chung một lần `verifier` (4590 test). Chưa chạy script trên DB thật (tiêu chí kiểm tay, chờ PR).

## 4. Review code

Reviewer đã chạy: layer-reviewer, typescript-reviewer, security-reviewer (trên `git diff develop...HEAD`, sau `fb74b10`). Không có CRITICAL.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | HIGH | `docs/08-deploy.md` mục 8, bước 3–6 | Không cảnh báo rollback: sau `--apply`, rollback / Redeploy về bản trước bước 2 (không có khoá mới) thì không đọc được token, còn có thể ghi lại token bằng khoá cũ | security |
| R2 | MEDIUM | `src/server/token-key-rotation.mts` `formatSummary` | Báo "có thể bỏ `TOKEN_ENCRYPTION_KEY_PREVIOUS`" khi `remainingPrevious === 0` dù còn giá trị không giải mã được (ví dụ nhập nhầm khoá cũ) hoặc dòng đổi giữa chừng; mã thoát vẫn 0 | security, typescript, layer |
| R3 | MEDIUM | `token-key-rotation.mts` `rotateAccounts` | `updateRow` ném lỗi giữa chừng → mất số đếm, không biết đã ghi bao nhiêu dòng | typescript, security |
| R4 | MEDIUM | `token-key-rotation.test.ts` | Thiếu ca: dòng lẫn trạng thái (khoá cũ / mới / không giải mã được / null), `updateRow` ném lỗi, ghi một phần, chạy lần hai trên "DB" giả có trạng thái | typescript |
| R5 | MEDIUM | `scripts/rotate-token-key.mjs` | `--apply` ghi ngay, host chỉ in ra mà không đối chiếu; nhầm Neon `dev` / `main` chỉ lộ nếu người chạy tự đọc | security |
| R6 | MEDIUM | `docs/08-deploy.md` mục 8 | Nhập nhầm khoá mới (một khoá hợp lệ khác) thì script mã hoá lại bằng khoá app không biết; dry-run cùng cặp khoá không phát hiện, bước dùng thử app nằm sau khi đã bỏ khoá cũ | security |
| R7 | MEDIUM | `docs/04-architecture.md:12,160` | Docs vẫn nói mọi file `server/` có `server-only`; ngoại lệ `*.mts` và lý do chưa ghi ở mục quy tắc | layer |
| R8 | MEDIUM | `docs/08-deploy.md` mục 8, bước 2–3 | Không cảnh báo: `TOKEN_ENCRYPTION_KEY_PREVIOUS` sai dạng thì mọi route Google lỗi ngay sau Redeploy (kiểm khoá cũ ở đầu `decrypt`, có chủ ý) | layer |
| R9 | MEDIUM | `docs/08-deploy.md` mục 8, bước 6 | Dặn xoá mục khoá cũ; backup / PITR / branch Neon cũ vẫn cần khoá cũ để đọc | security |
| R10 | LOW | `scripts/rotate-token-key.mjs` | `main()` không `.catch`, `new PrismaClient` ngoài `try`, `$disconnect` có thể che lỗi gốc → có thể in stack | typescript, security |
| R11 | LOW | `scripts/dev-create-doc.mjs` `decrypt` | Thiếu `TOKEN_ENCRYPTION_KEY` báo "phải là 32 byte" thay vì "chưa được cấu hình" | typescript, layer |
| R12 | LOW | `token-key-rotation.mts` `planRow` / `rotateAccounts` | Giải mã lặp (classify 2–3 lần mỗi cột), ép kiểu `as Record`, nhánh chết; `UpdateRow` kiểu lỏng `Record<string,string>` | typescript, layer |
| R13 | LOW | `rotate-token-key.mjs` + `formatSummary` | Host database in hai lần | typescript, layer |
| R14 | LOW | `docs/08-deploy.md` mục 8 | `Read-Host` hiện khoá khi dán; khoá sinh ra in ra console; không dặn xoá biến môi trường khỏi cửa sổ | security |
| R15 | LOW | `token-key-rotation.mts` `validateRotationEnv` | Mật khẩu có `/` chưa mã hoá % có thể làm `new URL` hiểu nhầm một phần mật khẩu là host rồi in ra | security |
| R16 | LOW | `src/server/token-cipher.mts` `parseKey` | `Buffer.from(…, "base64")` bỏ qua ký tự lạ, một số lỗi gõ vẫn ra 32 byte (có từ trước) | security |
| R17 | LOW | `token-cipher.mts` | Không có AAD (ciphertext cột / dòng khác vẫn giải được); chuỗi rỗng không round-trip (có từ trước, `encryptOptional` chặn) | security, typescript |

## 5. Fix bug

Commit trước bước 5: `eed97df`.

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: docs 08 bước 3 và 6 cấm rollback về deployment cũ, chỉ Redeploy commit cũ với biến hiện tại | `7fd4a91` |
| R2 | đã sửa: câu "có thể bỏ khoá cũ" chỉ khi không còn khoá cũ / không giải mã được / đổi giữa chừng / lỗi; cảnh báo nhập nhầm khoá; `rotationExitCode` (0 / 2), script đặt mã thoát | `7fd4a91` |
| R3 | đã sửa: lỗi `updateRow` bắt theo dòng, đếm `failed` + nhãn lỗi (tên + mã, không message), chạy tiếp | `7fd4a91` |
| R4 | đã sửa: thêm test dòng lẫn trạng thái, `updateRow` ném, ghi một phần, "DB" giả chạy hai lần, nhập nhầm khoá, `--expect-host` (29 test) | `7fd4a91` |
| R5 | đã sửa: `--apply` bắt buộc `--expect-host=<hostname>`, sai host dừng trước khi tạo Prisma; docs 08 cập nhật lệnh | `7fd4a91` |
| R6 | đã sửa: docs 08 dặn dán khoá từ trình quản lý mật khẩu, dùng thử Drive / Calendar ở bước 3 và 5 (trước khi bỏ khoá cũ) | `7fd4a91` |
| R7 | đã sửa: docs 04 ghi ngoại lệ `server/*.mts` và điều kiện ở mục *Đặt file mới ở đâu* | `7fd4a91` |
| R8 | đã sửa: docs 08 bước 2 cảnh báo khoá cũ sai dạng làm hỏng mọi route Google, cách khôi phục | `7fd4a91` |
| R9 | đã sửa: docs 08 giữ khoá cũ ("chỉ để đọc backup") tới khi backup / PITR / branch cũ hết hạn | `7fd4a91` |
| R10 | đã sửa: `main().catch`, `PrismaClient` trong `try`, `$disconnect().catch` | `7fd4a91` |
| R11 | đã sửa: `dev-create-doc.mjs` báo "chưa được cấu hình" khi thiếu khoá | `7fd4a91` |
| R12 | đã sửa: `classifyRow` giải mã mỗi cột một lần, bỏ ép kiểu và nhánh chết; `UpdateRow` kiểu chặt theo cột | `7fd4a91` |
| R13 | đã sửa: host chỉ in một lần (script, trước khi đọc DB) | `7fd4a91` |
| R14 | đã sửa: docs 08 sinh khoá thẳng vào clipboard rồi xoá clipboard, `Remove-Item Env:` sau khi chạy | `7fd4a91` |
| R15 | đã sửa: dùng `hostname` đã kiểm regex, không khớp thì báo lỗi không in giá trị | `7fd4a91` |
| R16 | để sau: siết regex base64 của `parseKey` (có từ trước, khoá sai vẫn lộ khi giải mã) | — |
| R17 | để sau: AAD / định dạng `v2` (có từ trước, ngoài phạm vi) | — |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 4598 · build ✅.

## 6. Review lại

Vòng 1 (`git diff eed97df..HEAD`, layer + typescript + security): không có CRITICAL / HIGH; R1–R13, R15 xác nhận đã sửa. Phát hiện mới:

| # | Mức | File | Vấn đề | Xử lý |
|---|---|---|---|---|
| R18 | MEDIUM | `token-key-rotation.mts` `formatSummary` / `rotationExitCode`, `docs/08-deploy.md` bước 5 | Dry-run không in câu "có thể bỏ khoá cũ" như docs nói, và thoát 0 dù còn giá trị khoá cũ | sửa: dry-run in kết luận rõ (còn / không còn khoá cũ), thoát 2 khi còn khoá cũ |
| R19 | MEDIUM | `docs/08-deploy.md` bước 4 | R14 mới sửa một phần: `Read-Host` vẫn hiện chuỗi kết nối và khoá khi dán; clipboard còn giữ khoá sau bước 4 | sửa: `Read-Host -AsSecureString`, xoá clipboard, nhắc Clipboard history |
| R20 | LOW | `docs/08-deploy.md` bước 2 | Không bắt kiểm mục khoá cũ trong trình quản lý mật khẩu trước khi ghi đè biến *Sensitive* | sửa (docs) |
| R21 | LOW | `docs/08-deploy.md` bước 5 | Không nói làm gì với giá trị "không giải mã được" có từ trước | sửa (docs) |
| R22 | LOW | `token-key-rotation.mts` `validateRotationEnv` | `--expect-host` phân biệt hoa thường; mật khẩu chưa mã hoá % có thể làm `new URL` đọc sai host | sửa: hạ chữ thường; docs ghi mật khẩu phải mã hoá % (chuỗi Neon đã đúng); từ chối `host=` trong query |
| R23 | LOW | `rotate-token-key.mjs`, `token-key-rotation.mts`, test, docs 04 | Dòng chế độ in hai lần; `emptyCounts` còn ép kiểu; `describeError` / `errorLabel` lệch nhau; thụt lề thừa trong test; " ." thừa ở docs 04; comment mã thoát của script | sửa |


Sửa vòng 1: commit `6210641` (R18–R23), 4 lệnh xanh (4602 test).

Vòng 2 (`git diff 89488c1..HEAD`, layer + typescript + security): không có CRITICAL / HIGH; R18–R23 xác nhận đã sửa. Phát hiện còn lại:

| # | Mức | File | Vấn đề | Xử lý |
|---|---|---|---|---|
| R24 | MEDIUM | `docs/08-deploy.md` bước 5 | Dán nhầm khoá CŨ thì số "không giải mã được" bằng nhau ở hai lần chạy, docs có thể khiến bỏ khoá cũ → mất token | đã sửa `e8e7a87`: chỉ coi là token hỏng khi bước 4 có "khoá cũ" > 0 và số nhỏ, không tăng; ngược lại dừng, giữ khoá cũ |
| R25 | LOW | `token-key-rotation.mts` `readDatabaseHost` | Kiểm host sau "@" chỉ so tiền tố (`u:1/x@ultra/db` lọt) | đã sửa `e8e7a87`: bắt ranh giới `: / ? #` hoặc hết chuỗi; thêm test, thêm test chuỗi Neon pooler chuẩn |
| R26 | LOW | `docs/08-deploy.md` bước 4 | Không nói dry-run còn việc cũng thoát 2 | đã sửa `e8e7a87` |
| R27 | LOW | `token-key-rotation.mts` | Chặn `host=` trong query phân biệt hoa thường, chưa chặn `hostaddr`; `@` trong query bị từ chối nhầm (fail closed) | để sau |
| R28 | LOW | `formatSummary` | Dry-run có việc in hai câu hướng dẫn gần trùng | để sau |
| R29 | LOW | `docs/08-deploy.md` bước 4 | `Read-Secret` không `ZeroFreeBSTR`; chưa nhắc tắt đồng bộ clipboard qua đám mây | để sau (docs đã yêu cầu đóng cửa sổ, xoá Clipboard history) |

Sau `e8e7a87`: typecheck ✅ · lint ✅ · test ✅ 4604 · build ✅. Dừng ở 2 vòng theo quy trình; R24–R26 sửa nhỏ, tự kiểm lại (đọc diff + test), không chạy vòng 3.

## 7. Final

**Tóm tắt:** Đổi `TOKEN_ENCRYPTION_KEY` không còn bắt người dùng kết nối Google lại. Thêm lõi AES-GCM thuần `src/server/token-cipher.mts` (dùng chung cho app và script Node). `crypto.ts` giải mã thử khoá hiện tại rồi tới `TOKEN_ENCRYPTION_KEY_PREVIOUS` (tuỳ chọn; đặt sai dạng thì báo lỗi cấu hình ngay), và luôn mã hoá bằng khoá hiện tại. Script `scripts/rotate-token-key.mjs` (logic thuần ở `src/server/token-key-rotation.mts`) mã hoá lại `access_token` / `refresh_token` / `id_token`:
- mặc định chỉ đếm (dry-run); ghi khi có `--apply --expect-host=<hostname>`;
- ghi theo dòng, chỉ khi ciphertext trong DB vẫn là bản cũ;
- lỗi của từng dòng được đếm riêng, script chạy tiếp các dòng khác;
- thoát mã 0 / 1 / 2;
- không in token, khoá hay chuỗi kết nối.

`dev-create-doc.mjs` bỏ bản chép tay phần giải mã và dùng lõi chung. Tài liệu có quy trình cất khoá, đổi khoá từng bước, và các ca sự cố.

**Tiêu chí nghiệm thu:** 7 / 8 đạt. Còn tiêu chí kiểm tay đổi khoá dev, đánh dấu chờ PR: người dùng đặt biến ở `.env.local` và Environment Preview, rồi chạy script trên Neon `dev`.

**Tài liệu đã cập nhật:** 01 (biến mới), 02 (trỏ về quy trình khôi phục khoá), 04 (file mới, ngoại lệ `server/*.mts`), 08 (mục 8: cất khoá, đổi khoá, sự cố), `.env.example`, `.env.production.example`.

**Pull Request:** điền khi mở PR · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** dòng T74 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo)

**Việc để sau:**
- R16: siết regex base64 của `parseKey`.
- R17: AAD / định dạng `v2` cho payload token.
- R27–R29: chặn thêm `hostaddr` trong query; gộp câu hướng dẫn dry-run; `ZeroFreeBSTR` và tắt đồng bộ clipboard trong docs.
- Chia lô `findMany` bằng cursor nếu bảng Account lớn.
