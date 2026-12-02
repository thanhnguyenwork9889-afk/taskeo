# T027 · Lỗi giải mã token Google phải log rõ (TokenDecryptError)

| | |
|---|---|
| Nhánh | `fix/T027-token-decrypt-error` |
| Tạo từ | `develop` @ `3e07097` |
| Trạng thái | done |
| Ngày tạo | 2026-12-02 |

Nguồn: không có dòng trong sheet (việc để sau của T026; liên quan dòng **T74** "cất giữ khoá + quy trình đổi khoá" nhưng không phải dòng đó, nên không đổi trạng thái T74).

## 1. Docs – yêu cầu

**Mục tiêu:** khi `TOKEN_ENCRYPTION_KEY` bị đổi (hoặc token trong DB hỏng), log của các route Google nói rõ là không giải mã được token và gợi ý kiểm tra khoá, thay vì `{ error: "Error" }` như hiện nay.

Hiện trạng: `decrypt()` (`src/server/crypto.ts`) ném `Error` thường — AES-GCM sai khoá ra "Unsupported state or unable to authenticate data", sai định dạng ra message tiếng Việt. Lỗi ném ngay trong `getGoogleAuth` (`src/server/google/client.ts`), `classifyDriveError` (`src/server/google/drive-errors.ts`) xếp vào `unknown` tên `Error`, mọi route Drive / Calendar trả 502 "Google đang bận" và log `{ error: "Error" }`. Khi kiểm thật T026 phải chèn log tạm mới ra nguyên nhân.

**Phạm vi:**
- `crypto.ts`: thêm lớp `TokenDecryptError` (`name = "TokenDecryptError"`), message cố định, không chứa payload / ciphertext / message của OpenSSL. `decrypt()` ném lỗi này khi payload sai định dạng hoặc giải mã / xác thực thất bại. Lỗi cấu hình khoá trong `getKey()` (thiếu khoá, sai độ dài) giữ nguyên: đó là lỗi cấu hình, không phải dữ liệu.
- `drive-errors.ts`: kind mới `decrypt_failed` cho lỗi có `name === "TokenDecryptError"` (nhận theo `name`, giống `GoogleNotConnectedError`). `isSilentDriveError("decrypt_failed") === false`. `driveErrorLogFields` với kind này trả thêm `kind: "decrypt_failed"` và `hint: "Không giải mã được token Google — kiểm tra TOKEN_ENCRYPTION_KEY"`; các kind khác giữ nguyên hình dạng log.
- Không đổi phản hồi HTTP: route vẫn trả lỗi như `unknown` (502), không tự xoá token, không coi là `not_connected` (đặt nhầm khoá sẽ ngắt Google của mọi người dùng).
- Kiểm `src/server/auth/actions.ts`: `tryDecrypt` bắt mọi lỗi → `disconnected-local` vẫn đúng với lỗi mới (log ghi `TokenDecryptError`).

**Ngoài phạm vi:**
- Quy trình đổi / xoay khoá, hỗ trợ nhiều khoá (T74).
- Giao diện riêng cho ca này (người dùng vẫn thấy "Google đang bận").
- Interceptor `invalid_grant` của T026 (không đổi).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] `decrypt()` với khoá khác / tag bị sửa / payload sai định dạng ném `TokenDecryptError` (`instanceof` và `name`), message không chứa payload hay phần nào của nó.
- [x] `classifyDriveError(new TokenDecryptError())` → `{ kind: "decrypt_failed", name: "TokenDecryptError" }`; `isSilentDriveError("decrypt_failed")` là `false`; `driveErrorLogFields` trả `{ error, kind, hint }` và không chứa token.
- [x] Ít nhất một route Google (qua hàm server, ví dụ `drive-storage`) khi `getGoogleAuth` ném lỗi này: không trả `not_connected`, log ghi `kind: "decrypt_failed"`, không có token.
- [x] `getGoogleAuth` với token mã hoá bằng khoá khác ném `TokenDecryptError` và không ghi DB (không xoá token).
- [x] Ngắt kết nối với token không giải mã được vẫn ra `disconnected-local` (test sẵn có còn xanh).
- [x] Tạm phá chỗ sửa → test mới đỏ (ghi lại ở mục 3).
- [x] 4 lệnh xanh: typecheck, lint, test, build.

**Tài liệu bị ảnh hưởng:** 02 Google (dòng về phân loại lỗi / token không giải mã được), 04 kiến trúc nếu có liệt kê kind lỗi.

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | `TokenDecryptError` trong `crypto.ts`; `decrypt()` bọc phần kiểm định dạng + giải mã, ném lỗi mới (message cố định) | `src/server/crypto.ts`, `src/server/crypto.test.ts` | `google-integrator` | khoá khác, tag / ciphertext bị sửa, sai định dạng → `TokenDecryptError`, message không chứa payload; lỗi cấu hình khoá vẫn là `Error` cũ |
| P2 | Kind `decrypt_failed` + `driveErrorLogFields` thêm `kind`, `hint`; doc comment | `src/server/google/drive-errors.ts`, `drive-errors.test.ts` | `google-integrator` | phân loại, không silent, `driveErrorReason` → `undefined`, log fields; một test route (`drive-storage.test.ts`) log đúng kind, không `not_connected`; `client.test.ts`: khoá sai → ném `TokenDecryptError`, không gọi `updateMany` |
| P3 | Rà `auth/actions.ts` (không sửa nếu không cần), cập nhật docs 02 / 04 | `docs/` | tự làm | — |

P1 và P2 cùng một agent, làm nối tiếp (P2 cần lớp của P1).

Rủi ro / phụ thuộc:
- `crypto.ts` có `import "server-only"`; `drive-errors.ts` nhận theo `name` nên không cần import lớp (tránh phụ thuộc vòng / server-only trong test).
- Thêm kind vào union có thể làm đỏ chỗ `switch` / `Record<DriveErrorKind, …>` — đã rà: hiện không có.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-02)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `558bec8` | `crypto.test.ts`: describe "TokenDecryptError" (khoá khác, tag / ciphertext sửa, 4 ca sai định dạng, thiếu khoá / khoá sai độ dài vẫn là lỗi cấu hình); 7 test malformed cũ đổi sang `toThrow(TokenDecryptError)` | ✅ | ✅ | ✅ | ✅ |
| P2 | `7962a68` | `drive-errors.test.ts`: 7 test kind `decrypt_failed`; `drive-storage.test.ts`: route log `kind: "decrypt_failed"`, trả `error` không `not_connected`; `client.test.ts`: khoá khác → `TokenDecryptError`, không `updateMany` | ✅ | ✅ | ✅ (111 file, 3242 test) | ✅ |
| P3 | (commit docs) | — rà `auth/actions.ts`: `tryDecrypt` bắt mọi lỗi, test "disconnected-local when decrypt throws" vẫn xanh, không sửa; cập nhật docs 02, 04 | | | | |

Chứng minh test đỏ được:
- Trước khi sửa: 17 test đỏ trên 4 file.
- Phá tạm `crypto.ts` (ném lại `Error` thường): 15 đỏ (7 malformed, 7 TokenDecryptError, 1 client.test).
- Phá tạm `drive-errors.ts` (bỏ nhánh `TokenDecryptError`): 5 đỏ (4 drive-errors + 1 drive-storage). Ba test "không silent", "driveErrorReason → undefined", "kind khác giữ nguyên" vẫn xanh vì cũng đúng khi rơi về `unknown` — đúng dự kiến.
- Khôi phục cả hai, 4 lệnh xanh.

Ghi chú: `getKey()` giờ chạy trước bước kiểm định dạng, nên vừa thiếu khoá vừa payload sai định dạng sẽ ra lỗi cấu hình (hợp lý hơn: khoá là nguyên nhân gốc).

## 4. Review code

Reviewer đã chạy: `layer-reviewer` (gồm cả kiểm rò rỉ token). Repo không có agent `typescript-reviewer` / `security-reviewer`; phần bảo mật tự rà: mọi nơi gọi `getGoogleAuth` (picker-token, drive-provision, calendar-events, các route Drive qua deps) đều đi qua `classifyDriveError`; không còn code nào dựa vào message cũ của `decrypt()` (trừ `scripts/dev-create-doc.mjs` có bản sao riêng, định dạng token không đổi nên không ảnh hưởng).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `src/server/crypto.ts` (`decrypt`, `const key = getKey()`) | JSDoc chưa nói rõ: thiếu / sai khoá được kiểm trước định dạng, nên payload sai định dạng + khoá lỗi ra lỗi cấu hình | layer-reviewer |
| R2 | LOW | `src/server/google/drive-errors.ts` (`DriveErrorLogFields`) | Nhánh `{ error: string; status? }` bao trùm nhánh `decrypt_failed`, union không phân biệt được (chạy đúng) | layer-reviewer |

Không có CRITICAL / HIGH / MEDIUM.

## 5. Fix bug

Không có phát hiện cần sửa (R1, R2 là LOW: ghi vào *Việc để sau*).

## 6. Review lại

Không chạy (bước 5 không sửa gì).

## 7. Final

**Tóm tắt:** `decrypt()` ném `TokenDecryptError` (message cố định, không token, không `cause`) khi payload sai định dạng hoặc giải mã thất bại; `classifyDriveError` xếp vào kind `decrypt_failed`, không silent, không xoá token, route vẫn trả lỗi (502); `driveErrorLogFields` thêm `kind` + `hint` "Không giải mã được token Google — kiểm tra TOKEN_ENCRYPTION_KEY". Ngắt kết nối (`tryDecrypt` → `disconnected-local`) không đổi.

Kiểm cuối: typecheck, lint, test (111 file, 3242 test), build xanh trên nhánh tại `7962a68` (sau đó chỉ đổi docs); typecheck / lint / test chạy lại trên `b31b5fa` trong worktree riêng đều xanh. (Thư mục làm việc chung đã bị session khác chuyển sang `feat/T028-task-drive-files` nên bước 7 làm trong worktree; build trong worktree không chạy được vì Turbopack không nhận `node_modules` symlink ngoài root — giới hạn môi trường, không phải lỗi code.)

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:** 02 (ca token không giải mã được ở route Drive / Calendar), 04 (drive-errors.ts: kind decrypt_failed), `docs/tasks/README.md`.

**Merge vào develop:** commit `3100e94`, 2026-12-02

**Sheet nhiệm vụ:** không có dòng (liên quan T74, không đổi)

**Việc để sau:**
- R1: thêm một câu JSDoc về thứ tự kiểm khoá trước định dạng trong `decrypt`.
- R2: tách `DriveErrorLogFields` thành union phân biệt được (thêm `kind?: never` ở nhánh thường).
- Kiểm thật trên dev với khoá sai: log route ghi `kind: "decrypt_failed"` (đã có test đơn vị / route, chưa kiểm bằng server thật).
- Quy trình cất giữ / đổi khoá: dòng T74 của sheet nhiệm vụ.
