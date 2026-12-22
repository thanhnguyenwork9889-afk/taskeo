# T086 · Siết mã hoá token: định dạng v2 có AAD, base64 chặt, script đổi khoá an toàn hơn (dòng T123)

| | |
|---|---|
| Nhánh | `feat/T086-token-crypto-v2` |
| Tạo từ | `develop` @ `871f26f` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T123** "Siết mã hoá token: kiểm base64 của khoá, AAD / định dạng v2, chặn hostaddr, chia lô khi mã hoá lại".

## 1. Docs – yêu cầu

**Mục tiêu:** Ciphertext token gắn với đúng tài khoản + cột; khoá sai dạng bị từ chối; script đổi khoá không bị đánh lừa bởi hostaddr và không đọc cả bảng một lần.

**Phạm vi:**
- `token-cipher.mts`: `parseKey` chỉ nhận base64 chuẩn 44 ký tự; giải base64 chuẩn tắc cho iv / tag / ciphertext; định dạng `v2` có AAD = `userId` + `provider` + `providerAccountId` + cột (`tokenAad`), đọc được `v1`.
- `crypto.ts`: `encrypt` / `decrypt` / `encryptOptional` nhận `TokenContext`; `isLegacyPayload`; cờ `TOKEN_REJECT_LEGACY_V1=1` ngừng nhận `v1`.
- Nối ngữ cảnh ở `google-tokens.ts`, `auth.ts`, `client.ts` (nâng `v1` → `v2` khi dùng; mọi lần ghi token ghim theo ciphertext `refresh_token` đã biết), `revoke.ts` + `actions.ts`, `dev-create-doc.mjs`.
- `token-key-rotation.mts`: ghi `v2` theo AAD từng ô, nâng cả `v1` đang dùng khoá hiện tại, khoá cũ tuỳ chọn (chỉ nâng định dạng), allowlist tham số query của `DATABASE_URL`, đọc bảng theo lô 200 dòng bằng keyset (`where`), đếm `v1` còn lại.

**Ngoài phạm vi:**
- Chạy script đổi khoá hay bất kỳ thao tác nào trên database production (người dùng tự chạy theo docs/08). Không đổi schema, không migration.

**Tiêu chí nghiệm thu:**
- [x] `v2` chỉ giải được đúng người dùng + tài khoản + cột + nhà cung cấp; chép sang nơi khác thì `TokenDecryptError`.
- [x] `v1` đã lưu vẫn giải được (trừ khi `TOKEN_REJECT_LEGACY_V1=1`); lần dùng đầu app ghi lại `v2` có điều kiện, không đè giá trị mới hơn, lỗi ghi không làm hỏng request; mọi lần ghi token ghim theo `refresh_token` đã biết.
- [x] `parseKey` từ chối base64url, thiếu `=`, ký tự lạ, khoảng trắng mà không lộ giá trị.
- [x] Script: allowlist query; keyset không bỏ sót khi dòng con trỏ bị xoá; nâng `v1` → `v2`; không đặt khoá cũ = chỉ nâng; đếm `v1` còn lại.
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 02, 04, 08

## 2. Kế hoạch từng phần

Cỡ: lớn (đụng `src/core/crypto.ts`, auth, token Google; người dùng đã duyệt kế hoạch v2 trong chat)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Lõi v2 + ngữ cảnh ở các nơi gọi + script + docs | `token-cipher.mts`, `crypto.ts`, `google-tokens.ts`, `client.ts`, `revoke.ts`, `actions.ts`, `token-key-rotation.mts`, `dev-create-doc.mjs` + test, docs 02 / 04 / 08 | Claude tự làm | ~40 test mới / sửa |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `feat(T086): P1` | ~40 test mới / sửa | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | HIGH | `token-key-rotation.mts` (security-reviewer H1) | Con trỏ lô trả mảng rỗng khi dòng con trỏ bị xoá giữa hai lô, script dừng sớm và bỏ sót token khoá cũ | security-reviewer |
| R2 | MEDIUM | `crypto.ts` (M1) | `v1` không AAD vẫn nhận mãi nên ciphertext `v1` bị hoán đổi vẫn dùng được | security-reviewer |
| R3 | MEDIUM | `token-key-rotation.mts` (M2) | Script không nâng `v1` đang dùng khoá hiện tại | security-reviewer |
| R4 | MEDIUM | `docs/08-deploy.md` (M3) | Truy vấn kiểm khôi phục dùng `NOT LIKE 'v1:%'` sai với token `v2` | security-reviewer |
| R5 | MEDIUM | `token-cipher.mts` (M4) | AAD không gắn `userId`: đổi `Account.userId` vẫn giải được | security-reviewer |
| R6 | LOW | `token-key-rotation.mts` (L1) | Chỉ chặn `host` / `hostaddr` trong `DATABASE_URL`, còn `service`, `options`… | security-reviewer |
| R7 | LOW | `token-key-rotation.mts` (L2) | `HOSTNAME_PATTERN` loại IPv6 | security-reviewer |
| R8 | LOW | `client.ts` (L3) | `persistTokens` chỉ cần `refresh_token not null`, token cũ có thể đè token mới khi kết nối lại giữa chừng (có từ trước T086) | security-reviewer |
| R9 | LOW | `client.ts` / `token-cipher.mts` (L4) | JSDoc đặt nhầm chỗ; `decryptWithKey` giải base64 lỏng cho iv / tag / data | security-reviewer |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: keyset bằng `where` OR; test xoá dòng cuối lô | cùng commit |
| R2 | đã sửa: cờ `TOKEN_REJECT_LEGACY_V1=1` + script đếm `v1` còn lại; mặc định vẫn nhận `v1` để không làm hỏng token đang dùng | cùng commit |
| R3 | đã sửa: script nâng mọi `v1`, khoá cũ tuỳ chọn | cùng commit |
| R4 | đã sửa | cùng commit |
| R5 | đã sửa: `userId` trong `TokenContext` / AAD ở mọi nơi gọi (kịp trước khi `v2` ra production) | cùng commit |
| R6 | đã sửa: allowlist tham số query | cùng commit |
| R7 | bỏ qua có chủ ý: hướng fail-closed, Neon dùng hostname | cùng commit |
| R8 | đã sửa: ghim theo ciphertext `refresh_token` đã biết (cập nhật sau mỗi lần ghi thành công) | cùng commit |
| R9 | đã sửa | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Token Google lưu `v2` gắn AAD (người dùng + tài khoản + cột), `v1` cũ vẫn đọc và được nâng khi dùng hoặc bằng script; khoá phải là base64 chuẩn; script đổi khoá ghi `v2`, allowlist query, đọc theo lô keyset; mọi ghi token ghim theo `refresh_token`. Chưa chạy gì trên database thật.

**Pull Request:** điền khi mở PR.
