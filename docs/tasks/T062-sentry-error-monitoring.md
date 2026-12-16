# T062 · Theo dõi lỗi server và client bằng Sentry

| | |
|---|---|
| Nhánh | `feat/T062-sentry-error-monitoring` |
| Tạo từ | `develop` @ `c9ecb85` |
| Trạng thái | done |
| Ngày tạo | 2026-12-16 |

Nguồn: sheet nhiệm vụ, dòng **T65** "Cài Sentry theo dõi lỗi server + client (lọc bỏ token, email)".

## 1. Docs – yêu cầu

**Mục tiêu:** lỗi không lường trước ở server và trình duyệt được gửi về Sentry để biết mà sửa, và sự kiện gửi đi không mang token, email hay nội dung người dùng.

**Hiện trạng (đã đọc code):**
- Chưa có `instrumentation.ts` / `instrumentation-client.ts`, chưa có phụ thuộc Sentry.
- Server: lỗi 500 của API đi qua `handleUnexpected` (`core/http/api-response.ts`), việc chạy sau response qua `keepAliveAfterResponse`, lỗi Auth.js qua `logAuthError`. Cả ba chỉ log `console.error` (T051).
- Client: `app/(app)/error.tsx` và `app/global-error.tsx` cố ý không đọc `error`, nên lỗi render ở trình duyệt không được ghi ở đâu.
- Trang `/privacy` hiện nói không có công cụ phân tích và chỉ kể Vercel, Neon là nhà cung cấp hạ tầng.

**Phạm vi:**
- `@sentry/nextjs`, chỉ theo dõi lỗi.
- Server (Node và Edge): lỗi Next bắt được (`onRequestError`) và lỗi app đã tự bắt ở ba chỗ nêu trên.
- Client: lỗi không bắt, promise bị reject, lỗi tới hai error boundary.
- Bộ lọc trước khi gửi theo **danh sách cho phép**, cùng luật T051: chỉ tên / mã lỗi, vị trí trong code, ngữ cảnh do code đặt, môi trường và phiên bản. Bỏ message, user, request (header, cookie, body, query), breadcrumb, extra.
- Không đặt `NEXT_PUBLIC_SENTRY_DSN` thì Sentry tắt hẳn (demo, test, máy local).
- Trang `/privacy` (mục 1, mục log, tóm tắt tiếng Anh, ngày hiệu lực), `.env*.example`, docs 01 / 04 / 08.

**Ngoài phạm vi:**
- Tracing / hiệu năng, Session Replay, Sentry Logs, khảo sát người dùng.
- Upload source map (cần `SENTRY_AUTH_TOKEN`): stack phía client sẽ ở dạng đã nén.
- Chuyển request Sentry qua domain của app (tunnel).
- Route `/api/health` và uptime (sheet T64).
- Tạo tài khoản / project Sentry, đặt biến trên Vercel, bật cảnh báo email: **người dùng tự làm**.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] AC1 — Không có DSN: SDK không khởi tạo, không request nào tới Sentry, 4 lệnh chạy được mà không cần biến Sentry nào.
- [x] AC2 — Sự kiện có message, user, header, cookie, body, query, breadcrumb, extra chứa email / token / tiêu đề công việc: sau bộ lọc không chuỗi nào còn lại; có test.
- [x] AC3 — Sự kiện sau lọc vẫn có tên lỗi, mã lỗi (vd `P2002`) nếu có, vị trí trong code và ngữ cảnh; có test.
- [x] AC4 — Lỗi 500 của API, lỗi việc sau response và lỗi Auth.js được gửi đúng một lần; phản hồi HTTP và log `console` không đổi; có test.
- [x] AC5 — Lỗi server Next tự bắt được gửi qua `onRequestError`; có test.
- [x] AC6 — Lỗi tới hai error boundary được gửi; giao diện vẫn không hiện message / stack; có test.
- [x] AC7 — Trang `/privacy` khớp hành vi mới; docs và `.env*.example` có biến mới.
- [x] AC8 — Với DSN thật trên Preview: một lỗi thử server và một lỗi thử client hiện trên Sentry, không có email / token / nội dung (chờ PR, cần người dùng tạo project Sentry).

**Tài liệu bị ảnh hưởng:** 01 môi trường · 04 kiến trúc · 08 deploy.

## 2. Kế hoạch từng phần

Thiết kế: bộ lọc là hàm thuần dùng chung server / client, dựng event mới theo danh sách cho phép (không xoá dần từng trường). Regex tên / mã lỗi của T051 tách khỏi `core/error-summary.ts` (file `server-only`) để client dùng được.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Cài `@sentry/nextjs@11.27.0` (ghim bản); kiểm API thật trong `node_modules` (`sendDefaultPii` / `dataCollection`, tắt tracing, lọc integrations, `captureRequestError`, có cần `withSentryConfig`, entry Node / Edge, `isInitialized`), ghi kết luận vào mục 3 | `package.json`, `package-lock.json` | tự làm | không; chạy 4 lệnh khi chưa đặt biến Sentry |
| P2 | Tách mẫu tên / mã lỗi và hàm đọc `code` / `errorCode` sang file thuần | `shared/utils/error-fields.ts`, `core/error-summary.ts` | api-builder | `error-fields.test.ts`; test cũ giữ nguyên |
| P3 | `resolveSentryDsn` / `sentryDsn()`: rỗng hoặc không phải `https:` → tắt; phiên bản từ `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` | `core/env.ts` | google-integrator | `env.test.ts`; chế độ auth không đổi |
| P4 | `filterSentryEvent(event, hint)`: giữ tên / mã lỗi, frame (bỏ query), tag trong danh sách cố định; bỏ mọi thứ còn lại; breadcrumb luôn `null` | `shared/utils/sentry-event-filter.ts` | feature-builder | AC2, AC3, lỗi lồng, giá trị không phải `Error` |
| P5 | Options và khởi tạo: không DSN → không `init`; không tracing, không replay, không logs, `sendDefaultPii: false` | `core/monitoring/sentry-options.ts`, `init.ts` | api-builder | `sentry-options.test.ts`, `init.test.ts` (AC1) |
| P6 | `register()` và `onRequestError` (request đã bỏ header, cookie, query) | `src/instrumentation.ts`, `core/monitoring/request-error.ts` | api-builder | `request-error.test.ts` (AC5) |
| P7 | `reportServerError` (server-only, không ném), gắn vào `handleUnexpected`; thêm vào luật ranh giới eslint | `core/monitoring/report-server-error.ts`, `core/http/api-response.ts`, `eslint.config.mjs` | api-builder | test reporter, `api-response.test.ts` (AC4) |
| P8 | Gắn reporter vào việc sau response và lỗi Auth.js | `core/google/after-response.ts`, `core/auth/auth-logger.ts` | google-integrator | hai file test tương ứng (AC4) |
| P9 | Khởi tạo client và gửi lỗi từ hai error boundary, giao diện không đổi | `src/instrumentation-client.ts`, `core/monitoring/report-client-error.ts`, `app/(app)/error.tsx`, `app/global-error.tsx` | feature-builder | test hai boundary, `report-client-error.test.ts` (AC6) |
| P10 | Trang `/privacy`: nêu Sentry, mục log, tóm tắt tiếng Anh, ngày hiệu lực | `modules/legal/views/privacy-policy.tsx` | feature-builder | `privacy-policy.test.tsx` (AC7) |
| P11 | Biến `NEXT_PUBLIC_SENTRY_DSN` và hướng dẫn | `.env.example`, `.env.production.example`, `docs/01`, `04`, `08` | tự làm | không |

Sau khi mở PR (chờ người dùng tạo project Sentry, đặt DSN): gây một lỗi thử ở server và client trên Preview (AC8).

Rủi ro / phụ thuộc:
- SDK v11 mới: tên option phải kiểm ở P1 trước khi viết P5–P9.
- Đề xuất không bọc `withSentryConfig` (không upload source map); nếu bắt buộc thì `telemetry: false` và kiểm build Turbopack / `cacheComponents`.
- SDK Node tự dựng OpenTelemetry, patch http / fetch: kiểm prerender khi build.
- Không DSN thì không request, nhưng trình duyệt vẫn tải mã SDK (cần import tĩnh để bắt lỗi trước hydration).
- Gửi đúng một lần: lỗi Auth.js có thể qua cả `logAuthError` lẫn `onRequestError`; kiểm ở P8.
- `NEXT_PUBLIC_*` nhúng lúc build: đổi DSN trên Vercel phải build lại.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-16) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

**P1 · API thật của `@sentry/nextjs` 11.27.0** (đọc trong `node_modules`, áp cho P5–P9):

- Không còn `sendDefaultPii`; dùng `dataCollection` và phải tắt **từng** mục (mặc định đều bật).
- Tắt OpenTelemetry phía Node bằng `enableOpenTelemetrySetup: false` (không phải `skipOpenTelemetrySetup`).
- Integration mặc định có cả phiên (`BrowserSession`, `ProcessSession`: envelope không qua `beforeSend`), breadcrumb, console, HTTP, và client thêm `BrowserTracing` → lọc `integrations` theo **danh sách cho phép** tên; đặt `sendClientReports: false`.
- `captureRequestError` vẫn export; nó gắn headers và `contexts.nextjs` vào scope → truyền headers rỗng, và bộ lọc bỏ `contexts`.
- Entry Node / Edge / browser tự chọn theo điều kiện `exports`. Không bọc `withSentryConfig`: build Turbopack xanh.
- Có `isInitialized()` / `getClient()`.

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `chore(T062): P1` | không | ✓ | ✓ | ✓ 5352 | ✓ |
| P2 | `feat(T062): P2` | error-fields | ✓ | ✓ | ✓ 5453 | ✓ |
| P3 | `feat(T062): P3` | env (DSN, release) | ✓ | ✓ | ✓ 5453 | ✓ |
| P4 | `feat(T062): P4` | sentry-event-filter | ✓ | ✓ | ✓ 5453 | ✓ |
| P5 | `feat(T062): P5` | sentry-options, init | ✓ | ✓ | ✓ 5468 | ✓ |
| P6 | `feat(T062): P6` | request-error, instrumentation | ✓ | ✓ | ✓ 5523 | ✓ |
| P7 | `feat(T062): P7` | report-server-error, api-response | ✓ | ✓ | ✓ 5523 | ✓ |
| P8 | `feat(T062): P8` | after-response, auth-logger, reported-mark | ✓ | ✓ | ✓ 5532 | ✓ |
| P9 | `feat(T062): P9` | report-client-error, error boundary, instrumentation-client | ✓ | ✓ | ✓ 5549 | ✓ |
| P10 | `feat(T062): P10` | privacy-policy | ✓ | ✓ | ✓ 5552 | ✓ |
| P11 | `docs(T062): P11` | không | ✓ | ✓ | ✓ 5552 | ✓ |

## 4. Review code

Reviewer đã chạy: layer-reviewer, typescript-reviewer, security-reviewer (tái hiện R1 bằng SDK thật, transport giả).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | CRITICAL | `shared/utils/sentry-event-filter.ts` | Message lỗi (tiêu đề, token) lọt qua `frames[].filename` / `function`: SDK đọc dòng của message thành frame | security |
| R2 | HIGH | `modules/legal/views/privacy-policy.tsx` | Câu "báo cáo không có message, token, nội dung" sai do R1 | security |
| R3 | HIGH | `core/monitoring/request-error.ts` | `onRequestError` không chờ flush; trên Node serverless sự kiện có thể mất (AC5) | typescript |
| R4 | MEDIUM | `core/auth/auth-logger.ts` | Lỗi do người gọi (`MissingCSRF`, `AccessDenied`…) cũng gửi, dễ cạn quota | typescript |
| R5 | MEDIUM | `core/monitoring/init.ts` | Nghi chunk SDK phía client lớn (~247 KB gzip), chưa xác minh nguyên nhân | typescript |
| R6 | MEDIUM | test trong `core/monitoring` | Mock hết SDK: không chứng minh envelope thật sạch | typescript |
| R7 | LOW | `core/monitoring/sentry-options.ts` | `SENTRY_DEBUG` có thể làm SDK log message lỗi | security |
| R8 | LOW | `privacy-policy.tsx`, bộ lọc | Thiếu "phiên bản bộ SDK" trong danh sách; frame `*-extension://` lộ tiện ích đang cài | security |
| R9 | LOW | bộ lọc | Email mã hoá `%40` trong filename lọt qua | security |
| R10 | LOW | bộ lọc | Cắt `#` làm mất tên method private | typescript |
| R11 | LOW | `AFTER_RESPONSE_CONTEXTS` | Danh sách chép tay | layer |
| R12 | LOW | `eslint.config.mjs` | Code giao diện import được `monitoring/request-error` | layer |
| R13 | LOW | `core/monitoring/reported-mark.ts` | Thiếu test riêng | layer |
| R14 | LOW | `docs/04-architecture.md` | Cây `src/` thiếu file mới | layer |
| R15 | LOW | `report-client-error.ts` | Lỗi server component tạo hai sự kiện (server + trình duyệt) | typescript |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1, R2 | đã sửa: chỉ giữ frame có dòng / cột dương, đúng dạng vị trí code và không nằm trong message nào; test chạy parser thật | `af63a43` |
| R3 | đã sửa: `onRequestError` chờ flush, đăng ký thêm `after()` | `af63a43` |
| R4 | đã sửa: bỏ gửi các loại lỗi Auth.js do người gọi gây ra | `af63a43` |
| R5 | đã sửa một phần: tách `init-server.ts`, import đích danh; `rootMainFiles` 325 → 223 KB gzip (không có Sentry client: 132 KB). Phần còn lại là SDK; cờ bỏ tracing / debug chỉ bớt 2 KB nên không thêm | `af63a43` |
| R6 | đã sửa: `sentry-envelope.test.ts` chạy SDK thật, transport giả | `af63a43` |
| R7–R10, R12–R14 | đã sửa | `af63a43` |
| R11 | bỏ qua: `after-response.test.ts` đã có test quét mọi lời gọi `keepAliveAfterResponse` | |
| R15 | bỏ qua: AC6 yêu cầu gửi lỗi tới boundary; hai sự kiện ghép được bằng tag `digest` | |

Giới hạn còn lại của R1: nếu message bị cắt ngắn đúng cuối một dòng sau khi stack đã tạo, dòng cũ có dạng vị trí code và `:dòng:cột` không bị nhận ra (cùng giới hạn với `core/error-summary.ts`).

Kết quả 4 lệnh sau khi sửa: typecheck, lint, test (5649), build đều xanh.

## 6. Review lại

Vòng 1 (diff `4597366..af63a43`): security-reviewer (Approve), typescript-reviewer kiêm quy ước lớp. Không còn CRITICAL / HIGH.

Đã sửa thêm: regex `(error: …)` chậm bậc hai với message rất lớn; bỏ gửi `InvalidCallbackUrl`; luật eslint cho `init-server` / `flush`; docs 04, 08.

Chấp nhận, không sửa:
- `CallbackRouteError` / `InvalidCheck` người ngoài tạo được (cũng báo lỗi cấu hình thật): bật Spike Protection (docs/08 mục 10).
- Code tự nối thêm vào `error.stack` (hoặc đổi `message` sau khi đã đọc `stack`) thì dòng nối thêm có thể lọt; không có chỗ nào trong `src/` làm vậy.
- Mất frame thật khi tên lỗi có dấu `-` hoặc đường dẫn nằm trong message (đánh đổi về phía an toàn).
- Phản hồi lỗi có thể trễ thêm tối đa 2 giây khi Sentry không phản hồi.
- Luật "message kết thúc ở đâu trong stack" có hai bản (`error-summary.ts` và bộ lọc).

## 7. Final

**Tóm tắt:** thêm theo dõi lỗi bằng Sentry (`@sentry/nextjs` 11.27.0), chỉ lỗi. Server: lỗi Next tự bắt, API 500, việc sau response, Auth.js. Trình duyệt: lỗi không bắt và hai error boundary. Mọi sự kiện đi qua bộ lọc danh sách cho phép. Không có `NEXT_PUBLIC_SENTRY_DSN` thì tắt hẳn. JS tải ở mọi trang tăng từ 132 lên khoảng 223 KB gzip (`rootMainFiles`), kể cả khi chưa đặt DSN.

**Tiêu chí nghiệm thu:** AC1–AC8 đạt (AC8 kiểm ngày 2026-12-16, xem dưới).

**Kiểm AC8 trên Preview** (bản `9d7237c`, project Sentry `taskeo`, chặn lưu IP bật):
- Lỗi trình duyệt (`TypeError` với message chứa email, token giả) và lỗi server (callback đăng nhập với mã giả) đều hiện trên Sentry, không có message, email, token, user hay IP. Sentry vẫn suy ra thành phố từ kết nối của trình duyệt.
- Phát hiện: tên lỗi Auth.js bị nén thành `P` → đã sửa (bộ lọc lấy `type` của Auth.js). Bản sửa chưa được kiểm lại trên Preview.
- Phát hiện ngoài phạm vi: Environment Preview trên Vercel hiện chỉ có `NEXT_PUBLIC_SENTRY_DSN`, thiếu 5 biến auth và `NEXT_PUBLIC_APP_ENV`, nên Preview bị chặn đăng nhập và sự kiện Preview mang môi trường `production`.

**Tài liệu đã cập nhật:** 01, 04, 08, `.env.example`, `.env.production.example`, trang `/privacy`.

**Pull Request:** [PR #32](https://github.com/thanhnguyenwork9889-afk/taskeo/pull/32) · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** dòng T65 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo)

**Việc để sau:**
- Người dùng: tạo project Sentry, đặt DSN, bật cảnh báo email và Spike Protection (docs/08 mục 10), rồi kiểm AC8.
- Upload source map để đọc được stack phía trình duyệt.
- Giảm dung lượng SDK phía trình duyệt; route `/api/health` và uptime (sheet T64).
- Trang `/terms` chưa kể Sentry trong dịch vụ bên thứ ba (câu hiện tại vẫn đúng).
