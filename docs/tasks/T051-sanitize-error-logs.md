# T051 · Log lỗi không chứa nội dung người dùng và thông tin tài khoản

| | |
|---|---|
| Nhánh | `fix/T051-sanitize-error-logs` |
| Tạo từ | `develop` @ `a2d8bbc` |
| Trạng thái | done |
| Ngày tạo | 2026-12-12 |

Nguồn: không có dòng trong sheet (phát hiện khi review T050, phiên khác giao).

## 1. Docs – yêu cầu

**Mục tiêu:** log lỗi phía server chỉ còn tên / mã lỗi và vị trí trong code, đủ để gỡ lỗi, không chứa nội dung người dùng (tiêu đề, mô tả công việc…) hay thông tin tài khoản (email, tên, token).

**Hiện trạng (đã đọc code):**
- `src/server/http.ts` · `handleUnexpected` log nguyên `error.message` và `stack` (stack mở đầu bằng chính message). Lỗi Prisma lặp lại tham số truy vấn trong message.
- `src/server/auth/auth.ts` · `NextAuth(...)` không đặt `logger`. Đã xác minh ở `@auth/core` 0.41.3:
  - `lib/init.js` `adapterErrorHandler` bọc lỗi adapter thành `AdapterError(e)` rồi gọi `logger.error`; `eventsErrorHandler` làm tương tự với `EventError`.
  - `lib/utils/logger.js` mặc định in `name: message`, rồi `cause.err.stack` (chứa message gốc) và `JSON.stringify` phần còn lại của `cause`.
  - `warn` mặc định chỉ in mã cảnh báo (giữ nguyên). `debug` bị tắt khi không đặt `debug: true` (repo không đặt). **Không** được khai `logger.debug`: `setLogger` sẽ dùng nó ngay cả khi debug tắt.

**Phạm vi:**
- Log của `handleUnexpected`.
- `logger.error` riêng cho Auth.js.
- Trang `/privacy` (`src/features/privacy/privacy-policy.tsx`): chỉ khi đã có trong nhánh (sau khi T050 merge vào `develop`): sửa mục log, tóm tắt tiếng Anh, ngày hiệu lực.

**Ngoài phạm vi:**
- Các `console.*` khác trong `src/server` (đã ghi tên lỗi / trạng thái, không ghi message).
- Log do Next.js tự in cho lỗi không bắt ở server component / server action; log của Vercel / Neon.
- Sentry (sheet T65).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] AC1 — `handleUnexpected` với lỗi có message chứa nội dung người dùng (kể cả nhiều dòng, có dòng giả dạng `    at …`): không đối số nào của `console.error` chứa chuỗi đó; có test.
- [x] AC2 — Log của AC1 vẫn có ngữ cảnh route, tên lỗi, mã lỗi (vd `P2002`) nếu có, và các dòng vị trí trong code nếu tách được an toàn.
- [x] AC3 — Giá trị ném ra không phải `Error` không bị in nội dung.
- [x] AC4 — Lỗi adapter của Auth.js có email / tên / token trong message: chạy qua `@auth/core` thật, không dòng `console.*` nào chứa các giá trị đó; log có loại lỗi Auth.js và tên / mã lỗi gốc; có test.
- [x] AC5 — Phản hồi HTTP của `handleUnexpected` không đổi (500, câu chung).
- [x] AC6 — 4 lệnh xanh.
- [x] AC7 — Trang `/privacy` khớp hành vi mới nếu đã có trong nhánh; chưa có → ghi vào *Việc để sau*. (chưa có: đã ghi)

**Tài liệu bị ảnh hưởng:** 04 kiến trúc (quy ước ghi log), nếu có mục liên quan.

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Hàm thuần `summarizeError` → `{ name, code?, frames }`: `name` / `code` chỉ nhận chuỗi ngắn đúng mẫu; frame chỉ lấy phần stack sau dòng tiêu đề chứa message (không khớp → bỏ), chỉ dòng dạng `at …:dòng:cột`; giá trị không phải `Error` chỉ còn `typeof`. `summarizeAuthError` → loại lỗi Auth.js + tóm tắt `cause.err` | `src/server/error-summary.ts` | api-builder | message nhiều dòng có dòng `at` giả; message không nằm trong stack; message rỗng; `name` / `code` lạ; giá trị không phải `Error` |
| P2 | `handleUnexpected` log `summarizeError(error)`; phản hồi 500 giữ nguyên | `src/server/http.ts`, `http.test.ts` | api-builder | AC1, AC2, AC3, AC5 (viết lại 2 test đang đòi có message) |
| P3 | `logger.error` cho Auth.js; không khai `warn` / `debug` | `src/server/auth/auth-logger.ts`, `auth.ts` | google-integrator | AC4: chạy `Auth` thật của `@auth/core` với `GET /api/auth/session` + adapter giả ném lỗi, kèm đối chứng (logger mặc định làm lộ email); test `EventError` |
| P4 | Quy ước ghi log trong docs 04; trang `/privacy` chỉ khi đã có trong nhánh | `docs/04-architecture.md` | tự làm | không |

Rủi ro / phụ thuộc:
- Log mất message nên gỡ lỗi khó hơn: còn route, tên lỗi, mã lỗi và frame.
- Test AC4 import `@auth/core`, là phụ thuộc gián tiếp của `next-auth`; nếu sau này bị lồng vào trong `next-auth/node_modules` thì test gãy (không thêm vào `package.json`).
- T050 chưa merge vào `develop` nên nhánh này chưa có trang `/privacy`. Nếu T050 merge trước, gộp `develop` ở bước 7 rồi sửa trang.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-12)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `8379611` | `error-summary.test.ts` | ✓ | ✓ | ✓ 4811 (cùng P2) | ✓ |
| P2 | `3bb5908` | `http.test.ts` viết lại 2 test | ✓ | ✓ | ✓ 4811 | ✓ |
| P3 | `5ff1a85` | `auth-logger.test.ts`, `auth.test.ts` | ✓ | ✓ | ✓ 4816 | ✓ |
| P4 | `ab7c2e6` | không (docs 04, 06) | – | – | – | – |

Đột biến (P3): bỏ `logger:` → test nối dây đỏ; logger in thêm message → test lộ dữ liệu đỏ; khai `debug` → đỏ. P1 / P2: test đỏ trước khi viết code.

Trang `/privacy`: chưa có trong nhánh (T050 chưa merge vào `develop`).

## 4. Review code

Reviewer đã chạy: `layer-reviewer`, `typescript-reviewer`, `security-reviewer`. Không có CRITICAL / HIGH.

| # | Mức | File | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `error-summary.ts` `summarizeAuthError` | Lỗi thô (không phải AuthError, không `cause.err`) chỉ còn `{ type }`, mất mã và frame | layer, security |
| R2 | MEDIUM | `error-summary.ts` `stackAfterMessage` | `message` bị xoá / cắt sau khi `stack` đã dựng → dòng dạng `at …:n:n` của message cũ lọt vào `frames` | typescript, security, layer |
| R3 | LOW | `error-summary.ts` | `PrismaClientInitializationError` để mã ở `errorCode` (vd `P1001`) nên mất mã | layer |
| R4 | LOW | `auth-logger.test.ts` | Khẳng định không chứa `SESSION_TOKEN` không thể đỏ; đối chứng không kiểm `NAME` | typescript |
| R5 | LOW | file nhiệm vụ | AC7 phải ghi vào *Việc để sau* | layer |
| R6 | LOW | `error-summary.ts` | AuthError không có `cause.err` không có frame | typescript |
| R7 | LOW | `auth-logger.test.ts` | `@auth/core` là phụ thuộc gián tiếp | typescript |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: lỗi thô được tóm tắt vào `cause` | `dc1bc67` |
| R2 | đã sửa: neo dòng tiêu đề, message phải kết thúc ở cuối dòng. Còn giới hạn: `message` bị cắt đúng cuối một dòng sau khi `stack` đã dựng | `dc1bc67` |
| R3 | đã sửa: đọc thêm `errorCode` | `dc1bc67` |
| R4 | đã sửa | `dc1bc67` |
| R5 | đã sửa ở mục 7 | – |
| R6 | bỏ qua: chủ ý chỉ giữ `type` cho AuthError không có lỗi gốc | – |
| R7 | bỏ qua: không sửa `package.json`; đã ghi rủi ro ở mục 2 | – |

Kết quả 4 lệnh sau khi sửa: typecheck, lint, test (4836), build xanh.

Kiểm với Prisma thật (DB giả `127.0.0.1:1`): log có frame và không chứa chuỗi bí mật; `$connect()` lỗi có mã `P1001`; lỗi kết nối phát ra từ truy vấn không có mã (Prisma không cấp `code` / `errorCode`).

## 6. Review lại

Vòng 1 (`87ac7c3..dc1bc67`, cả ba reviewer): không còn CRITICAL / HIGH, không có MEDIUM mới. LOW để sau: lỗi ngoài Auth.js mà có `type` dạng chuỗi và không có `cause.err` chỉ còn `type`; giới hạn của R2 gồm cả ca `message` mở đầu bằng xuống dòng rồi bị gán rỗng.

## 7. Final

**Tóm tắt:** log lỗi phía server chỉ còn tên lỗi, mã lỗi (nếu có) và vị trí trong code (`server/error-summary.ts`), dùng cho `handleUnexpected` và `logger.error` mới của Auth.js. Phản hồi API không đổi. Không migration, biến môi trường hay scope mới. Docs 04 (quy ước ghi log) và 06 đã cập nhật.

**Tiêu chí nghiệm thu:** AC1–AC7 đạt (mục 1).

**Tài liệu đã cập nhật:** 04, 06.

**Pull Request:** điền khi mở PR · merge commit: ghi ở bước 7 lượt B.

**Sheet nhiệm vụ:** không có dòng.

**Việc để sau:**
- Trang `/privacy` (T050 chưa vào `develop`): sau khi cả hai merge, sửa mục log, bản tóm tắt tiếng Anh và ngày hiệu lực ở `src/features/privacy/privacy-policy.tsx` để khớp hành vi mới. T050 merge trước → gộp `develop` vào nhánh này và sửa trước khi merge PR.
- Lỗi không bắt ở server component / server action do Next tự in kèm message (ngoài phạm vi; làm cùng Sentry, sheet T65).
- Lỗi kết nối DB từ truy vấn không có mã trong log.
