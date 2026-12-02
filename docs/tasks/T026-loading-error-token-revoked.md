# T026 · Trạng thái lỗi toàn app + xử lý token Google bị thu hồi

| | |
|---|---|
| Nhánh | `feat/T026-loading-error-token-revoked` |
| Tạo từ | `develop` @ `289b702` |
| Trạng thái | done |
| Ngày tạo | 2026-12-02 |

Nguồn: sheet nhiệm vụ, dòng **T47** "Loading / empty / error state, xử lý token bị thu hồi" (đã ở `Đang làm`, giữ nguyên).

## 1. Docs – yêu cầu

**Hiện trạng (khảo sát 2026-12-02):**

- Ghi chú sheet ("thiếu loading/error state cho API") đã cũ: từ T015–T023, mọi chỗ ở chế độ configured
  gọi API (thẻ Lịch hôm nay, trang /calendar, thẻ Hoạt động, /docs + Tài liệu gần đây, dung lượng Drive
  ở sidebar, hộp thoại tìm kiếm, tạo / gắn tài liệu) đã có đang tải / rỗng / lỗi + Thử lại / lời mời
  kết nối. Các trang còn chạy store demo (công việc, không gian, dự án) sẽ có trạng thái tải thật ở T59.
- **Lỗ 1 – token bị thu hồi.** Khi người dùng gỡ quyền của Taskeo ở myaccount.google.com, đổi mật khẩu,
  hoặc refresh token hết hạn 7 ngày (consent screen còn Testing, T71), Google trả `400 invalid_grant` lúc
  refresh. `classifyDriveError` (`src/server/google/drive-errors.ts`) xếp lỗi này vào `google` như mọi
  lỗi gaxios khác, nên cả 8 chỗ gọi `isSilentDriveError` (drive-files ×2, drive-shortcuts, picker-token,
  drive-provision, drive-storage, calendar-events) trả `error` → route trả **502 "thử lại sau"**. DB vẫn
  giữ refresh token chết và scope cũ, nên `Viewer.driveConnected` / `calendarConnected` vẫn `true`:
  người dùng thấy khối lỗi + nút Thử lại vô ích mãi mãi, công tắc ở sidebar vẫn báo "đã kết nối",
  và mỗi request lại gọi Google một lần vô ích + ghi một dòng `console.error`.
- **Lỗ 2 – lỗi render.** App không có `error.tsx` hay `global-error.tsx` nào: một lỗi ném ra lúc render
  ở bất kỳ trang nào trong `(app)` rơi vào trang lỗi mặc định của Next (tiếng Anh, không có nút thử lại,
  mất cả sidebar).

**Mục tiêu:** token Google bị thu hồi được nhận diện và đưa người dùng về đúng lời mời "Kết nối Google
Drive / Calendar" sẵn có thay vì lỗi 502 lặp lại; lỗi render có màn hình lỗi tiếng Việt có nút thử lại.

**Phạm vi:**
- Server: nhận diện `invalid_grant` từ lỗi gaxios (chỉ đọc đúng chuỗi `response.data.error`, so với hằng;
  không đọc `message` / `config` / header) thành một loại lỗi riêng (vd `revoked`).
- Loại `revoked` được đối xử như `not_connected` ở cả 8 chỗ gọi: route Drive trả 403 `drive_not_connected`,
  route Calendar trả 403 `calendar_not_connected`, tạo thư mục best-effort bỏ qua im lặng.
- Khi gặp `revoked`: xoá token trong dòng Account (dùng lại `buildDisconnectedAccountUpdate`, scope về
  scope đăng nhập), **chỉ khi** refresh token trong DB vẫn là đúng token vừa dùng (so bản mã hoá), để không
  xoá token mới nếu người dùng vừa kết nối lại song song. Lần render layout sau, `driveConnected` /
  `calendarConnected` = `false`, công tắc sidebar hiện "Kết nối".
- Log đúng một dòng mức cảnh báo cho sự kiện thu hồi (`userId`, loại lỗi), không log token; các request
  sau không còn gọi Google (vì đã không còn refresh token).
- Client: các khối đang hiện lời mời kết nối khi nhận 403 `*_not_connected` không cần đổi; xác nhận lại
  từng chỗ (thẻ Lịch hôm nay, /calendar, /docs, Tài liệu gần đây, dung lượng Drive, tìm kiếm, tạo / gắn tài
  liệu) và sửa chỗ nào đang hiện lỗi chung thay vì lời mời.
- `src/app/(app)/error.tsx`: màn hình lỗi trong khung app (giữ sidebar / topbar), chữ tiếng Việt lấy từ
  `domain/labels.ts`, nút "Thử lại" gọi `retry` (Next 16.3+: tải lại dữ liệu rồi render lại; `reset` chỉ
  xoá trạng thái lỗi — xem `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md`),
  không hiện `error.message` ra UI.
- `src/app/global-error.tsx`: lưới cuối khi chính layout gốc lỗi, có `<html>` / `<body>` riêng, cùng chữ.

**Ngoài phạm vi:**
- Trạng thái tải / lỗi cho trang công việc, không gian, dự án (còn store demo) → T59.
- Chuyển hướng về /login khi API trả 401 giữa phiên → T59 (đã ghi ở T022).
- Phát hiện token bị thu hồi chủ động (không chờ request) và thông báo toast "Quyền Google đã bị thu hồi"
  ngay lần đầu — để sau; lần này người dùng thấy lời mời kết nối ở chỗ đang xem.
- Đổi tên `drive-errors.ts` cho đúng phạm vi Drive + Calendar.
- `loading.tsx` theo route: shell đã có `ShellSkeleton` và mỗi khối có khung chờ riêng.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Unit test: lỗi gaxios 400 có `response.data.error = "invalid_grant"` → loại `revoked`; 400 khác,
      401/403 của Drive API, lỗi không phải gaxios → không phải `revoked`; phân loại không đọc `message`.
- [x] Unit test cho từng hàm trong 8 chỗ gọi (hoặc hàm dùng chung mà cả 8 đi qua): lỗi `revoked` → kết quả
      `not_connected` (provision: bỏ qua), không ghi `console.error`.
- [x] Unit test: gặp `revoked` thì Account được cập nhật bằng `buildDisconnectedAccountUpdate()` với điều kiện
      `refresh_token` bằng bản mã hoá đã đọc; DB lỗi khi xoá không làm hàm ném (vẫn trả `not_connected`).
- [x] Unit test route (ít nhất `/api/drive/storage` và `/api/calendar/today`): Google `invalid_grant` → 403 kèm
      đúng `error.code`, không phải 502.
- [x] Test jsdom: `(app)/error.tsx` hiện tiêu đề + nút Thử lại, bấm gọi `retry`, không hiện `error.message`.
- [x] Mỗi test mới cho bản sửa được làm đỏ bằng cách tạm phá chỗ sửa (ghi ở mục 3).
- [x] Kiểm thật trên dev (chế độ configured): thu hồi quyền Taskeo ở myaccount.google.com → mở Tổng quan và
      /docs → thấy lời mời kết nối (không phải khối lỗi), công tắc sidebar về "Kết nối" sau khi tải lại, kết
      nối lại thì dữ liệu hiện bình thường. (Cần người dùng thao tác thu hồi.)
- [x] 4 lệnh xanh.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc (luồng lỗi Google, error boundary) · 06 API (403 `*_not_connected`
nay gồm cả token bị thu hồi).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Thêm loại `revoked` (lỗi gaxios + status 400 + `response.data.error === "invalid_grant"`, chỉ đọc đúng chuỗi đó), export `isInvalidGrantError`; `isSilentDriveError` nhận `revoked` | `src/server/google/drive-errors.ts` | `google-integrator` | `drive-errors.test.ts`: invalid_grant → `revoked`; 400 khác, 401/403 Drive, lỗi không phải gaxios → không; getter ném trên `message` chứng minh không đọc; `driveErrorReason` của lỗi revoked → `undefined` |
| P2 | Trong `getGoogleAuth`: gắn `client.transporter.interceptors.response` (`rejected`) bắt invalid_grant (cả lúc refresh) → `clearRevokedGoogleTokens`: `updateMany` where `providerAccountId` + `refresh_token` = **bản mã hoá đã đọc**, data `buildDisconnectedAccountUpdate()`; không bao giờ ném; xoá + `console.warn` tối đa một lần mỗi client; luôn ném lại lỗi gốc. Bật `forceRefreshOnFailure: true` để access token chết (còn hạn trong DB) gặp 401 thì refresh ngay thay vì 502 tới ~1 giờ | `src/server/google/client.ts` | `google-integrator` | `client.test.ts`: FakeOAuth2 có `transporter.interceptors`; `where` đúng bản mã hoá, `data` đúng; DB lỗi vẫn ném lại lỗi gốc; lỗi khác không chạm DB; warn đúng một lần, không có token trong log; option `forceRefreshOnFailure` được truyền |
| P3 | Test 8 chỗ gọi: lỗi revoked → `not_connected` (provision: bỏ qua), không `console.error` | `drive-files` / `drive-shortcuts` / `picker-token` / `drive-provision` / `drive-storage` / `calendar-events` `.test.ts` | `google-integrator` | 8 ca như trên |
| P4 | Test route qua hàm server thật (mock granted-scopes, client, googleapis) | `src/app/api/drive/storage/route.revoked.test.ts`, `src/app/api/calendar/today/route.revoked.test.ts` | `api-builder` | invalid_grant → 403 `drive_not_connected` / `calendar_not_connected`, không phải 502 |
| P5 | Nhãn tiếng Việt `ERROR_BOUNDARY_LABELS`; `(app)/error.tsx` dùng `retry`; `global-error.tsx` tự import `globals.css`, tự đặt `<html lang="vi"><body>` | `src/domain/labels.ts`, `src/app/(app)/error.tsx`, `src/app/global-error.tsx` | `feature-builder` | `src/app/(app)/error.test.tsx` (jsdom): tiêu đề + nút Thử lại, bấm gọi `retry`, không hiện `error.message`; global-error: `renderToStaticMarkup` có `lang="vi"` + nút |
| P6 | Cập nhật tài liệu luồng lỗi Google + error boundary | `docs/04-architecture.md`, `docs/06-api.md` | tự làm | — |

Thứ tự: P1 trước; sau P1 chạy song song P2, P3, P4 (khác file). P5 độc lập, song song từ đầu. P6 cuối.

Khảo sát client (Q3): `drive-files-state`, `today-calendar-state`, `calendar-events-state`, `search-state` đã đổi 403
`*_not_connected` thành lời mời kết nối; `drive-storage-state` ẩn khối; `create-doc` / `attach-doc` hiện câu "chưa có
quyền… hãy kết nối". **Không có chỗ nào cần sửa phía client.**

Đã đối chiếu thư viện (google-auth-library 11.3.4, gaxios 8.3.3): `refreshTokenNoCache` ném lại nguyên
`GaxiosError` (status 400, `response.data.error = "invalid_grant"`), không bọc lại; mỗi client có Gaxios riêng vì
truyền `transporterOptions`, nên interceptor không rò sang user khác.

Rủi ro / phụ thuộc:
- AES-GCM dùng IV ngẫu nhiên: phải so **bản mã hoá đọc từ DB**, không `encrypt()` lại rồi so.
- Interceptor dựa vào `transporter.interceptors` của google-auth-library 11 — ghi chú phiên bản trong code; `rejected` phải ném lại lỗi gốc.
- Xoá token được `await` trong hạn tổng 10 s; quá hạn thì lần đó vẫn 502 (timeout), việc xoá chạy nốt ở nền, request sau ra 403.
- `forceRefreshOnFailure` đổi hành vi với mọi 401 của Google API (refresh rồi thử lại một lần) — người dùng duyệt cùng kế hoạch.
- Hai hộp thoại tạo / gắn tài liệu và công tắc sidebar chỉ cập nhật sau khi tải lại trang (ngoài phạm vi).
- Nghiệm thu thật cần người dùng thu hồi quyền ở myaccount.google.com.

Kế hoạch do agent `Plan` lập (repo không có agent `planner`).

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-02, kèm bật `forceRefreshOnFailure`) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `e2d42b7` | `drive-errors.test.ts` +27 ca (revoked / không revoked / không đọc message, header, error_description) | ✅ | ✅ | ✅ | ✅ |
| P5 | `5bfeaa5` | `(app)/error.test.tsx` 3, `global-error.test.tsx` 4 (jsdom); thêm `components/ui/error-fallback.tsx` (ngoài kế hoạch, để hai boundary không lặp markup, cố ý không nhận `error`) | ✅ | ✅ | ✅ | ✅ |
| P4 | `8cefc75` | `route.revoked.test.ts` ở `/api/drive/storage` và `/api/calendar/today`: hàm server thật, chỉ mock biên; revoked → 403 + đúng `code`, đối chứng 500 → 502 | ✅ | ✅ | ✅ | ✅ |
| P3 | `59945fb` | 9 ca trên 8 chỗ gọi `isSilentDriveError` (calendar today + range, provision space + project) → `not_connected` / `null`, không `console.error` | ✅ | ✅ | ✅ | ✅ |
| P2 | `c228224` | `client.test.ts` +13: `forceRefreshOnFailure`, interceptor riêng mỗi client, `where` đúng bản mã hoá, memo một lần, DB lỗi vẫn ném lỗi gốc, lỗi khác không chạm DB, log không có token | ✅ | ✅ | ✅ | ✅ |

`verifier` chạy một lượt trên toàn nhánh sau khi đủ năm phần (thay vì sau từng phần, vì P2–P5 chạy song song trên
cùng cây): typecheck ✅ · lint ✅ (0 cảnh báo) · test ✅ 110 file / 3215 test · build ✅. Từng phần đã chạy
typecheck + lint + test vùng của mình trước khi commit.

Kiểm đột biến (tạm phá chỗ sửa → test đúng ca chuyển đỏ → hoàn nguyên, `git diff` trống):
- P1: bỏ `revoked` khỏi `isSilentDriveError` (2 đỏ), bỏ kiểm status 400 (3), nhận mọi `response.data.error` (9),
  kiểm body trước kiểm gaxios (4), bỏ try/catch đọc body (1), đọc `message` khi nhận diện (1).
- P2: bỏ `refresh_token` khỏi `where` (2), bỏ try/catch quanh việc xoá (1), bỏ memo (1), bỏ `forceRefreshOnFailure` (2).
- P3: bỏ `revoked` khỏi `isSilentDriveError` → 9/9 đỏ. P4: cùng đột biến → 2 ca revoked ra 502, đối chứng vẫn xanh.
- P5: hiện `error.message` (1), bỏ `onClick` (2), global-error truyền `onRetry` rỗng (1), bỏ `lang="vi"` (1).

P6 (tài liệu 04, 06) làm cùng commit chuyển trạng thái.

## 4. Review code

Reviewer đã chạy: `layer-reviewer`; typescript và security chạy bằng `general-purpose` (repo không có agent chuyên trách).
Không có CRITICAL / HIGH.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/server/google/client.ts:95` | `forceRefreshOnFailure` refresh + gọi lại với **cả 401 và 403** (`oauth2client.js:500`, đã đọc lại), không chỉ 401 như kế hoạch / comment / docs ghi. Mỗi 403 Drive (`appNotAuthorizedToFile`, `insufficientFilePermissions`, rate limit) tốn thêm một lần gọi token endpoint, một lần ghi DB (`persistTokens`) và một lần gọi API; khi bị rate limit thì nhân đôi tải; token endpoint chậm có thể biến `invalid_target` nhanh thành timeout 502 | typescript, security |
| R2 | MEDIUM | `src/server/google/client.ts:55-62` | `console.warn("… đã ngắt kết nối")` ghi cả khi `updateMany` khớp 0 dòng: layout gọi song song storage / calendar / tài liệu, mỗi request một client → một lần thu hồi ra N dòng warn (trái spec "đúng một dòng"), và log sai trong ca kết nối lại song song | layer (LOW), typescript, security (LOW) |
| R3 | LOW | `src/server/google/client.test.ts` | `googleapis` bị mock hoàn toàn: không test nào chứng minh thư viện thật đưa `invalid_grant` của request refresh qua `transporter.interceptors.response`; test "401 thì refresh ngay" chỉ kiểm giá trị option | typescript |
| R4 | LOW | `src/server/google/picker-token.ts:40` | `getAccessToken()` không gọi mạng khi `expires_at` còn hạn → sau khi thu hồi, `/api/drive/picker-token` vẫn 200 với token chết tới ~1 giờ, Picker lỗi trên trình duyệt, DB chưa được xoá | typescript |
| R5 | LOW | `src/server/google/client.ts:121-123` | Interceptor `await` việc xoá trước khi ném lại → thời gian ghi DB tính vào hạn tổng của nơi gọi; DB chậm thì lần đó ra timeout 502 thay vì 403 | typescript |
| R6 | LOW | `src/app/global-error.tsx:13` | Không gắn biến font Inter như root layout → màn hình lỗi toàn cục dùng font hệ thống | typescript |
| R7 | LOW | `src/components/ui/error-fallback.tsx:1` | `components/ui` import `domain/labels` — không vi phạm ranh giới (đã có tiền lệ `space-icon.tsx`), chỉ ghi nhận | layer |

Ghi chú: trong lúc dò thư viện, reviewer typescript lỡ chạy probe với `fetch` thật, gửi vài request tới token endpoint
của Google bằng thông tin giả (`a` / `b` / `rt`), Google trả `invalid_client`. Không có dữ liệu người dùng; lần chạy sau offline.

## 5. Fix bug

Commit trước bước 5: `e286847`.

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa (người dùng chọn "chỉ refresh khi 401", 2026-12-02): bỏ `forceRefreshOnFailure`; interceptor gặp 401 từ request API (không phải token endpoint) thì bỏ `expiry_date` khỏi credentials để thư viện refresh + gọi lại đúng một lần (`reAuthRetried`); 403 không đụng credentials | (commit này) |
| R2 | đã sửa: lấy `count` từ `updateMany`, 0 dòng thì không warn | (commit này) |
| R3 | đã sửa: `client.real-library.test.ts` chạy googleapis / google-auth-library thật, chỉ mock `@/server/db`, `fetchImplementation` stub (ném nếu URL lạ / hết hàng đợi, không gọi mạng): 401 → `invalid_grant` xoá đúng dòng; 401 → refresh OK → gọi lại thành công; 403 không refresh; 401 → refresh → 401 chỉ refresh một lần | (commit này) |
| R4 | để sau (mục 7): picker-token cần kiểm token trước khi trả, ngoài phạm vi | — |
| R5 | đã sửa: interceptor không `await` việc xoá (`clearing ??= …catch(() => undefined)`), ném lỗi gốc ngay | (commit này) |
| R6 | đã sửa: font Inter khai một lần ở `src/app/fonts.ts`, dùng chung cho `layout.tsx` và `global-error.tsx`; test kiểm biến font trên `<html>` | (commit này) |
| R7 | bỏ qua: không vi phạm ranh giới lớp (`components/ui` đã import `domain/` ở `space-icon.tsx`) | — |

Kiểm đột biến: thêm lại `forceRefreshOnFailure` → ca 403 thật đỏ; bỏ xử lý 401 → ca (a), (b), (d) thật đỏ; bỏ chặn
`count === 0` → test R2 đỏ; `await clearing` lại → test "DB treo vẫn ném ngay" đỏ; bỏ loại trừ token endpoint → test
401 của token endpoint đỏ; bỏ biến font khỏi `<html>` → test R6 đỏ. Tất cả đã hoàn nguyên.

Ca biên còn lại (chấp nhận): sau 401, nếu refresh lỗi vì lý do khác `invalid_grant` (vd lỗi mạng), cùng client đó không
còn `expiry_date` nên một 401/403 sau có thể refresh thêm một lần; client tạo theo từng request nên ảnh hưởng nhỏ.

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ (0 cảnh báo) · test ✅ 111 file / 3224 test · build ✅.

## 6. Review lại

Vòng 1 (`git diff e286847..HEAD`, `layer-reviewer` + typescript/security gộp một vai bằng `general-purpose`, không gọi
mạng thật): **không còn CRITICAL / HIGH / MEDIUM.** R1, R2, R3, R5, R6 xác nhận đã sửa; đã đối chiếu lại thứ tự
interceptor ↔ `requestAsync` trong thư viện; `client.real-library.test.ts` xác nhận offline và đỏ được khi bỏ interceptor.
Phát hiện LOW mới (chấp nhận, ghi vào mục 7):
- R8 LOW `client.ts` (khối interceptor): xoá token chạy nền → trên Vercel function có thể bị đóng băng trước khi `updateMany`
  xong; tự lành ở lần gọi sau (lại `invalid_grant`, lại xoá), giá là một lần gọi token endpoint thừa. Hướng sửa: `after()` của
  `next/server` khi có request scope.
- R9 LOW `client.ts` (nhánh 401): nhiều request chung một client (`drive-files` `Promise.all`) — 401 đến muộn xoá `expiry_date`
  vừa refresh, có thể thêm một lần refresh; 403 rơi vào lúc `expiry_date` đang trống thì được refresh. Chỉ là gọi thừa, client sống
  một request. Hướng sửa: đóng dấu access token theo request, chỉ xoá khi còn khớp.
- R10 LOW `global-error.tsx:8-10`: comment dài; bỏ qua.

## 7. Final

**Tóm tắt:** Refresh token bị Google thu hồi / hết hạn (`400 invalid_grant`) giờ được nhận diện (`kind: "revoked"` trong
`drive-errors.ts`, chỉ đọc đúng chuỗi `response.data.error`) và đối xử như chưa kết nối ở cả 8 chỗ gọi: route Drive trả
403 `drive_not_connected`, Calendar trả 403 `calendar_not_connected`, giao diện hiện lời mời kết nối sẵn có thay cho khối
lỗi 502 + Thử lại vô ích. Response interceptor trong `getGoogleAuth` xoá token trong `Account` một lần (chạy nền, chỉ khi
`refresh_token` vẫn là bản mã hoá đã đọc, log một dòng warn khi thật sự xoá), nên lần render sau công tắc sidebar về
"Chưa kết nối". Cùng interceptor: 401 từ request API → refresh + gọi lại đúng một lần (thay `forceRefreshOnFailure`, cờ đó
refresh cả 403). Thêm `(app)/error.tsx` và `global-error.tsx` tiếng Việt, nút Thử lại gọi `retry()`, không bao giờ hiện
`error.message`; font Inter khai một lần ở `src/app/fonts.ts`. Phía client không phải sửa: mọi khối đã có nhánh 403.

**Tiêu chí nghiệm thu:** đạt hết (đánh dấu ở mục 1). Kiểm thật trên dev 2026-12-02, chế độ configured, người dùng thao tác
trên trình duyệt của mình, Claude kiểm qua tab riêng cùng server / DB:
1. Trước đó dev đang 502 ở cả ba thẻ vì **người dùng đã đổi `TOKEN_ENCRYPTION_KEY`** — token cũ không giải mã được
   (`Unsupported state or unable to authenticate data` trong `decrypt`, tìm bằng một dòng log tạm, đã hoàn nguyên). Ngắt
   kết nối (`disconnected-local`) rồi kết nối lại Drive + Calendar → 3 route 200 (dung lượng Drive, 5 file, lịch hôm nay).
2. Người dùng gỡ quyền Taskeo ở myaccount.google.com (Delete all) → `/api/drive/storage`, `/api/files` 403
   `drive_not_connected`, `/api/calendar/today` 403 `calendar_not_connected`; log đúng **một** dòng warn thu hồi, không có
   `console.error`; tải lại trang: sidebar "Chưa kết nối", thẻ Lịch hôm nay và Tài liệu gần đây hiện lời mời kết nối,
   không còn khối "Không tải được…".
3. Kết nối lại Drive + Calendar → 3 route 200.

`verifier` cuối: lần chạy ở `da6dcc2` (typecheck ✅ · lint ✅ 0 cảnh báo · test ✅ 111 file / 3224 test · build ✅); sau đó
chỉ đổi docs.

**Tài liệu đã cập nhật:** `docs/04-architecture.md` (client.ts, drive-errors.ts, error.tsx, global-error.tsx, fonts.ts),
`docs/06-api.md` (403 `*_not_connected` gồm cả token bị thu hồi). 01 / 02 / 03 không đổi: không thêm biến môi trường,
scope hay bảng.

**Merge vào develop:** commit `8edbec9`, 2026-12-02

**Sheet nhiệm vụ:** dòng T47 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- R4: `/api/drive/picker-token` vẫn trả access token đã chết tới ~1 giờ sau khi thu hồi (`getAccessToken` không gọi mạng khi
  `expires_at` còn hạn) — nên kiểm token trước khi trả.
- R8: xoá token chạy nền có thể bị cắt khi Vercel đóng băng function — dùng `after()` của `next/server` khi có request scope.
- R9: nhiều request chung một client (`Promise.all`) có thể refresh thừa một lần / 403 rơi vào lúc `expiry_date` trống
  được refresh — đóng dấu access token theo request nếu cần.
- Giải mã token thất bại (đổi `TOKEN_ENCRYPTION_KEY`) đang ra 502 và log chỉ có tên `Error`: `crypto.ts` nên ném lỗi có tên
  riêng và log rõ "không giải mã được token"; cố ý **không** tự xoá token trong trường hợp này (đặt nhầm khoá sẽ ngắt Google
  của mọi người dùng). Liên quan sheet T74 (quy trình đổi khoá).
- Phát hiện thu hồi chủ động + toast "Quyền Google đã bị thu hồi"; hai hộp thoại tạo / gắn tài liệu và công tắc sidebar chỉ
  cập nhật sau khi tải lại trang.
- Trạng thái tải / lỗi cho trang công việc, không gian, dự án và chuyển về /login khi 401 giữa phiên → T59.
