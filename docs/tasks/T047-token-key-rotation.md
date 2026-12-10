# T047 · Cất giữ TOKEN_ENCRYPTION_KEY production + quy trình đổi khoá

| | |
|---|---|
| Nhánh | `feat/T047-token-key-rotation` |
| Tạo từ | `develop` @ `1f2b917` |
| Trạng thái | 4-review |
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
- [ ] Unit test `crypto`: payload mã hoá bằng khoá hiện tại → giải mã được; bằng khoá cũ (đặt `TOKEN_ENCRYPTION_KEY_PREVIOUS`) → giải mã được; bằng khoá thứ ba → `TokenDecryptError`; `encrypt()` khi có cả hai khoá tạo payload chỉ khoá hiện tại giải mã được.
- [ ] Unit test: `TOKEN_ENCRYPTION_KEY_PREVIOUS` rỗng / không đặt → hành vi như trước; đặt sai dạng → `Error` cấu hình (không phải `TokenDecryptError`), message không chứa giá trị.
- [ ] `TOKEN_ENCRYPTION_KEY_PREVIOUS` không nằm trong `AUTH_ENV_VARS`: thiếu nó không làm app thành `misconfigured`.
- [ ] Test cho logic của script (phân loại từng giá trị: khoá mới / khoá cũ / không giải mã được / rỗng; dữ liệu cần ghi): dry-run không ghi gì; `--apply` chỉ ghi giá trị dùng khoá cũ, với điều kiện ciphertext cũ; chạy lần hai không còn gì để ghi; thiếu một khoá hoặc hai khoá trùng nhau → dừng trước khi chạm DB.
- [ ] Script không in token, khoá, ciphertext hay chuỗi kết nối đầy đủ (đọc code + test đầu ra).
- [ ] `docs/08-deploy.md` có mục quy trình cất khoá + đổi khoá + ca mất khoá; `docs/01-environment.md` và các `.env*.example` có biến mới (để trống, ghi chú); `docs/02-google-cloud.md` trỏ "khôi phục khoá cũ" về mục đó; `docs/04-architecture.md` ghi script mới và hành vi khoá cũ của `crypto.ts`.
- [ ] Kiểm tay trên dev (người dùng đặt biến, chờ PR): đổi khoá dev theo tài liệu, chạy script trên Neon `dev`, Drive / Calendar vẫn chạy mà không phải kết nối Google lại.
- [ ] 4 lệnh (typecheck, lint, test, build) xanh.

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

**Sheet nhiệm vụ:** dòng T74 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo)

**Việc để sau:**
-
