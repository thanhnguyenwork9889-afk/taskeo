# 04 · Kiến trúc và cấu trúc thư mục

Code ứng dụng nằm trong `src/`, file cấu hình nằm ở gốc. `src/` có bốn lớp:

```
src/
├── app/       Routing: page, layout, API route. Mỏng nhất có thể
├── modules/   Một thư mục cho mỗi nghiệp vụ
├── core/      Hạ tầng và adapter bên thứ ba: env, DB, auth, mã hoá, HTTP, client Google
├── shared/    Dùng chung cho 2+ module: UI, kiểu, schema, hằng, hàm thuần
├── test/      Hạ tầng test, không phải code chạy thật
├── proxy.ts
├── instrumentation.ts         Sentry phía server (T062)
└── instrumentation-client.ts  Sentry phía trình duyệt (T062)
```

Chiều import: `app → modules → core, shared`. `core/` và `shared/` không biết gì về module.

## Module

| Module | Làm gì | Public API |
|---|---|---|
| `shell/` | App shell: sidebar, topbar, điều hướng mobile, hộp thoại tạo mới, chọn nguồn workspace. | `AppShell` |
| `workspace/` | State phía client cho cả hai chế độ (demo / configured) và các thao tác ghi. | `useWorkspace`…, hai provider |
| `auth/` | Đăng nhập, đăng xuất, lời mời kết nối Google. | prompt, `GoogleSwitch`, `useSignOut`; `server.ts`: `LoginView` |
| `dashboard/` | Trang Tổng quan và nhật ký hoạt động. | `DashboardView`; `server.ts`: `listActivities` |
| `tasks/` | Công việc, file gắn vào công việc, đẩy hạn chót lên lịch. | `TasksView`, `TaskListRow`; `server.ts`: hàm cho API route |
| `spaces/` | Không gian. | `SpacesList`, `SpaceDetail`; `server.ts` |
| `projects/` | Dự án. | `ProjectDetail`; `server.ts` |
| `docs/` | Tài liệu Google Drive: liệt kê, tạo, gắn, bỏ gắn, Picker, dung lượng. | `DocsView`, hộp thoại, `useDriveFiles`…; `server.ts` |
| `calendar/` | Trang Lịch và đọc Google Calendar. | `CalendarView`, parser URL; `server.ts` |
| `gmail/` | Thẻ số thư chưa đọc ở Tổng quan. | `GmailCard`; `server.ts`: `getUnreadMailCount` |
| `search/` | Hộp thoại tìm kiếm Ctrl+K. | `SearchDialog`, `isSearchShortcut` |
| `legal/` | Trang pháp lý công khai: chính sách bảo mật, điều khoản sử dụng. | `PrivacyPolicy`, `TermsOfService` |

Mỗi module chỉ tạo thư mục con nó cần: `components/`, `views/`, `hooks/`, `store/`, `services/` (hàm thuần, gọi API, mapper) và `services/server/` (Prisma, Google; đầu file có `import "server-only"`).

### Chia nhỏ thư mục và chỗ đặt test

- Thư mục có từ khoảng 8 file code trở lên và tách được nhóm rõ thì chia theo **chủ đề**; các thư mục cùng module dùng cùng tên nhóm. Ví dụ `modules/docs/`: `components/`, `hooks/`, `services/` đều chia `attach/`, `create/`, `files/`, `storage/`. File không thuộc nhóm nào thì để ở ngoài.
- Test không nằm cạnh code. Mỗi mục có **một** thư mục `tests/`, bên trong lặp lại cây thư mục của code:

| Code | Test |
|---|---|
| `modules/dashboard/services/activity/stats.ts` | `modules/dashboard/tests/services/activity/stats.test.ts` |
| `core/google/oauth/client.ts` | `core/google/tests/oauth/client.test.ts` |
| `core/env.ts` | `core/tests/env.test.ts` |
| `shared/utils/dates/dates.ts` | `shared/utils/tests/dates/dates.test.ts` |
| `app/api/tasks/[id]/route.ts` | `app/tests/api/tasks-id.test.ts` (một cấp, bỏ ngoặc) |
| `proxy.ts`, `instrumentation*.ts` | `app/tests/` |

`src/test/` (số ít) là hạ tầng test dùng chung, không phải chỗ đặt test của tính năng.

Lớp khác chỉ import module qua hai cửa:

- `index.ts`: code dùng được ở client và trong trang. Chỉ export thứ bên ngoài thật sự dùng.
- `server.ts`: code chỉ chạy trên server (API route, server component đọc env).

Tách hai cửa vì một barrel chung sẽ kéo Prisma vào bundle client. Trong cùng module thì import tương đối.

API route nạp `server.ts` bằng `await import()` sau khi qua kiểm đăng nhập. **Đừng import tĩnh giá trị** từ `server.ts`: nó kéo Prisma vào cả chế độ demo. Hằng và mã lỗi route cần đọc tĩnh đặt ở `shared/constants/`.

Module được phụ thuộc module khác nhưng không tạo vòng. Hiện tại: `workspace`, `auth`, `legal` không phụ thuộc module nào; `docs` → `auth`, `workspace`; `tasks` → `auth`, `docs`, `workspace`; `gmail` → `auth`; `dashboard` → `auth`, `docs`, `gmail`, `workspace`; `search` → `auth`, `docs`, `workspace`; `calendar` → `auth`, `tasks`, `workspace`; `projects`, `spaces` → `docs`, `tasks`, `workspace`; `shell` → `auth`, `docs`, `search`, `tasks`, `workspace` và không module nào import nó.

## Quy tắc import

ESLint kiểm (`eslint.config.mjs`), `npm run lint` báo lỗi nếu vi phạm. ESLint không bắt được vòng giữa các module hay đường dẫn tương đối đi xuyên module: phần đó kiểm khi review.

| Thư mục | Không được import |
|---|---|
| `core/` | `modules`, `app` (file test được miễn) |
| `shared/` | `modules`, `app` (file test được miễn), phần server của `core/` |
| `shared/{types,schemas,constants,utils}/` | thêm: `react`, `next/*` |
| `modules/` | `app` |
| `modules/*/{components,hooks,store,views}/` | phần server của `core/`, `server.ts` của module |
| mọi file không phải test | `@/modules/<tên>/<đường dẫn sâu>`, `@/test/*` |
| `test/` | code server, `app` |

ESLint giữ **một** cấu hình `no-restricted-imports` cho mỗi file: config khớp sau ghi đè hẳn config trước. Thêm hàng hẹp hơn vào `LAYER_RULES` thì phải nhập lại đủ pattern và kiểm bằng một file probe.

## Ghi log lỗi

Lỗi của Prisma, Auth.js hay Google có thể lặp lại nội dung người dùng (tiêu đề, mô tả công việc) và thông tin tài khoản (email, tên, token) trong `message`, `stack`, `meta` hay `cause`. Code phía server **không** đưa các trường đó, hay cả object lỗi, vào `console.*`:

- Lỗi bất kỳ: `console.error(ngữ_cảnh, summarizeError(error))` (`core/error-summary.ts`); chỉ cần tên lỗi thì log `error.name`.
- Lỗi Auth.js: `logger.error` ở `core/auth/auth-logger.ts`. Không khai `logger.debug`: Auth.js gọi nó kể cả khi debug tắt, mà tham số chứa token.

## Theo dõi lỗi (Sentry, T062)

Chỉ theo dõi lỗi, không tracing / replay / logs. Không có `NEXT_PUBLIC_SENTRY_DSN` thì không khởi tạo SDK và không request nào đi ra (trình duyệt vẫn tải mã SDK: cần import tĩnh để bắt lỗi trước hydration).

| Nơi lỗi xảy ra | Đường gửi |
|---|---|
| Next tự bắt ở server | `src/instrumentation.ts` → `core/monitoring/request-error.ts` |
| App tự bắt: API 500, việc sau response, Auth.js | `core/monitoring/report-server-error.ts` |
| Lỗi không bắt ở trình duyệt | `src/instrumentation-client.ts` |
| Hai error boundary | `core/monitoring/report-client-error.ts` |

Mọi sự kiện đi qua `shared/utils/sentry-event-filter.ts`, dựng event mới theo **danh sách cho phép** (cùng luật với log ở trên). Cần biết khi thêm code:

- Tag `context` sai mẫu bị bỏ **âm thầm**. Lời gọi `keepAliveAfterResponse` mới phải thêm câu của nó vào `AFTER_RESPONSE_CONTEXTS`.
- Trường mới muốn gửi thì phải thêm vào bộ lọc, và sửa trang `/privacy` nếu là loại dữ liệu mới.
- `core/monitoring/setup/sentry-options.ts` tắt từng mục `dataCollection` và chỉ giữ integration trong danh sách cho phép; nâng SDK thì kiểm lại hai danh sách này.
- `core/monitoring/reported-mark.ts` đánh dấu lỗi đã gửi để không gửi hai lần.
- Source map chỉ được sinh và upload khi build có `SENTRY_AUTH_TOKEN` (T097, xem `core/monitoring/setup/sentry-build-options.ts` và `docs/08-deploy.md`).

## Hạn chờ (timeout, T066)

Không request nào được treo vô hạn. Hằng số ở `shared/constants/timeouts.ts`; bảng hạn theo route ở [06](06-api.md#hạn-chờ-t066).

**Server — hạn tổng cho phần gọi Google của một request** (`core/google/deadline.ts`):

- `withGoogleDeadline(totalMs, signal, run)` đặt hạn tổng, giữ trong `AsyncLocalStorage` nên không phải luồn tham số qua service / `deps`. Lồng nhau thì lấy hạn sớm hơn và gộp signal. Mọi API route gọi Google trong lúc request còn chạy đều bọc bằng nó, với `GOOGLE_ROUTE_DEADLINE_MS["<METHOD> <route>"]`; route mới gọi Google phải thêm khoá vào cả hai bảng.
- Route có bước dọn không làm lại được sau khi đã ghi DB (`PATCH` / `DELETE` công việc và không gian, `PATCH` dự án) không bọc cả service: nó truyền `googlePhase(totalMs)` vào service, hạn chỉ bắt đầu quanh phần gọi Google. `withoutGoogleDeadline` là giá trị mặc định khi không truyền.
- `runWithDeadline` (hạn từng bước, mọi lời gọi Drive / Calendar đi qua) tự đọc hạn tổng: hạn của bước = `min(hạn bước, phần còn lại)`; hạn tổng đã hết hoặc request đã bị bỏ → `{ ok: false }` mà **không** gọi Google. Ngoài `withGoogleDeadline` thì hành vi như cũ. `remainingGoogleDeadlineMs()` cho vòng lặp tự chia ngân sách (xoá sự kiện hàng loạt khi xoá không gian).
- Route **đọc** (GET) truyền `request.signal`: client bỏ request thì lời gọi đang chạy bị abort bằng `RequestAbortedError` (`drive-errors.ts` xếp loại `aborted`, không coi là quá hạn hay chưa kết nối). Route **ghi** truyền `undefined`: huỷ giữa chừng có thể làm Drive / Lịch lệch với DB, nên chỉ chịu hạn tổng.

Giới hạn đã biết:

- Prisma không huỷ được: thời gian DB giữa các bước trong hạn tổng vẫn trừ vào đồng hồ, truy vấn treo không bị cắt; lúc đó chỉ phía client báo quá hạn.
- Request refresh token (google-auth-library), kể cả `getAccessToken()` của picker-token, không nhận signal: route trả ngay, request refresh có thể còn chạy nền (10 s mỗi lần thử).
- Việc trong `after()` chạy **ngoài** hạn tổng (`keepAliveAfterResponse` gọi `outsideGoogleDeadline`), ví dụ dọn thư mục Drive khi xoá dự án và lưu token vừa refresh. Khi bật lịch, lời gọi xoá bù và lời gọi patch bù (tên / hạn chót đổi trong lúc gọi Google) cũng chạy ngoài hạn tổng, với hạn riêng 4 s: `PUT /api/tasks/[id]/calendar` chờ Google tệ nhất 10 + 4 = 14 s (chưa kể DB; 10 s là hạn riêng của lượt upsert, nằm trong hạn tổng 15 s của route), dưới hạn client 30 s.
- Request ghi bị cắt ở hạn tổng (hoặc client quá hạn) vẫn có thể hoàn tất phía Google / server. Vì vậy `createFile` và `attachDriveShortcut` không gọi `files.create` khi hạn tổng còn dưới 3 s (`MIN_CREATE_FILE_BUDGET_MS`).
- **Thứ tự ghi khi DB rất chậm:** Prisma không có hạn, nên một lệnh ghi treo quá 30 s có thể commit **sau** lệnh ghi kế tiếp của cùng thực thể và đè giá trị mới. Chấp nhận (người dùng, 2026-12-18); không đặt `statement_timeout` trên Neon.

**Client — mọi `fetch` tới `/api/*` có hạn chờ** (`core/http/api-envelope.ts`):

- `withRequestTimeout(run, { timeoutMs, message, signal })` bọc cả `fetch` lẫn đọc body (`setTimeout` + `AbortController`). Quá hạn → `ApiEnvelopeError` với `status` 0, `code` `API_TIMEOUT_CODE` (nhận bằng `isApiTimeoutError`); signal của nơi gọi (TanStack Query) abort trước → giữ nguyên lỗi abort.
- `requestJson` dùng helper này, mặc định theo method: GET = `API_READ_TIMEOUT_MS` (15 s), còn lại = `API_WRITE_TIMEOUT_MS` (20 s). Ghi của workspace (`sendWorkspaceRequest`) = `WORKSPACE_WRITE_TIMEOUT_MS` (30 s). Route có gọi Google dùng `GOOGLE_ROUTE_CLIENT_TIMEOUT_MS`, lớn hơn hạn server ít nhất `CLIENT_TIMEOUT_MARGIN_MS` (10 s, có test).
- Retry: request đọc quá hạn **không** tự thử lại (mọi predicate `retry` trả `false`), giao diện hiện khối lỗi + "Thử lại". Ngoại lệ về giao diện: badge đếm tài liệu (`scoped-doc-count.tsx`) chỉ giữ "–", không có nút thử lại.
- Request ghi quá hạn: server có thể đã làm xong, nên câu báo nói "có thể đã…" và dữ liệu được tải lại từ server (workspace invalidate như mọi lần ghi, hộp thoại giữ câu lỗi ở form; tạo / gắn / bỏ gắn tài liệu và file của công việc làm mới danh sách file, tạo / gắn / bỏ gắn cả khi 502). Workspace tải lại thêm một lần sau 10 s (`WORKSPACE_WRITE_RECHECK_DELAY_MS`, hẹn giờ ở `store/delayed-runs.ts`) vì server có thể commit sau lần tải đầu.

## Đặt file mới ở đâu

| Bạn viết… | Đặt vào |
|---|---|
| Trang / route mới | `src/app/…/page.tsx`, chỉ import một view từ `@/modules/<tên>` (được thêm hàm thuần của module đó để dựng `generateMetadata`). Trong `(workspace)`: bọc view trong `<PageGate>`; `generateMetadata` đọc `searchParams` thì render thêm `<RequestTimeMarker />` cạnh (không lồng trong) `PageGate` (`src/app/tests/pages-gated.test.ts` kiểm) |
| Tiêu đề tab trình duyệt theo trang | `generateMetadata` ở `page.tsx` trả phần đầu; phần đuôi (tên app kèm nhãn môi trường, vd. `Taskeo` hoặc `Taskeo · Dev`) do `title.template` ở `src/app/layout.tsx` dựng từ `appTitle(getAppEnv())`, không viết cứng — template chỉ áp cho segment con nên phải khai ở root layout, kèm `title.default` |
| Màn hình, card, bảng cho một nghiệp vụ | `src/modules/<tên>/views/` hoặc `components/`, export qua `index.ts` nếu lớp khác cần |
| Component dùng ở nhiều module, không biết gì về nghiệp vụ | `src/shared/components/ui/` |
| Hàm tính toán, lọc, validate | `src/modules/<tên>/services/`; dùng ở 2+ module hoặc `core/` cần: `src/shared/utils/` (kèm `*.test.ts`) |
| Test cho logic thuần | `*.test.ts` trong `tests/` của mục đó → project **`node`**. Vẫn là lựa chọn mặc định: nhanh, không cần DOM. Tách được thành hàm thuần thì vẫn nên tách |
| Test cho component / hook | `*.test.tsx` trong `tests/` của mục đó → project **`jsdom`** (T024). Dành cho thứ chỉ thấy được khi render thật: phần **nối dây** (hook nào gọi query nào), bàn phím, focus, các trạng thái tải / lỗi / lời mời. **Phải nằm trong `src/`** — đặt ngoài thì cả hai `include` đều không khớp và file bị bỏ qua **im lặng**. Và **không trùng tên gốc** với một `.test.ts` cạnh nó: `tsc` loại bản `.tsx` im lặng (ưu tiên đuôi file), nên thêm một phần phân biệt như `use-search-data.hook.test.tsx` — xem `docs/07-workflow.md` |
| Code đụng DB, token, API Google | `src/modules/<tên>/services/server/`; hạ tầng nhiều module dùng: `src/core/`. Đầu file có `import "server-only"`. Ngoại lệ: các file `*.mts` trong `core/` là lõi thuần cho script Node (không `@/`, không Prisma, không đọc `process.env`) |
| API route mới | `src/app/api/<resource>/route.ts`: `getApiUserId()` → validate bằng Zod → `await import("@/modules/<tên>/server")`; GET gọi `await connection()` ở dòng đầu |
| Biến môi trường mới | `src/core/env.ts` + cả ba file `.env*.example` + [01-environment.md](01-environment.md) |
| Hiện tên app | `APP_NAME` từ `@/core/app`, không viết cứng "Taskeo" |

## Ghi chú chi tiết từng phần

### app

- **`app/login/`** — Trang đăng nhập
- **`app/privacy/`**, **`app/terms/`** — Chính sách bảo mật (T050) và điều khoản sử dụng (T061) công khai, ngoài (workspace) nên không cần đăng nhập
- **`app/(workspace)/`** — Layout có sidebar + các trang; layout chỉ render AppShell với getViewer(). Bảy page.tsx bọc nội dung client trong <PageGate> (T032); /docs và /calendar (generateMetadata đọc ?type= / ?view=&date=) render thêm <RequestTimeMarker /> **cạnh** PageGate để khai trang có dữ liệu theo request — cacheComponents đòi điều này, và marker lồng trong PageGate thì lúc prerender không được render. pages-gated.test.ts quét mã nguồn để giữ hai luật đó; not-found.tsx / error.tsx nằm trong slot children mà không có PageGate nên không được đọc useUI() / useWorkspace()
- **`app/(workspace)/error.tsx`** — Error boundary trong khung app (T026): giữ sidebar / topbar, chữ từ ERROR_BOUNDARY_LABELS, nút Thử lại gọi retry() (Next 16.3+); không bao giờ hiện error.message
- **`app/global-error.tsx`** — Lưới cuối khi root layout lỗi: tự có <html lang="vi"><body>, tự import globals.css; cùng khối shared/components/ui/error-fallback.tsx
- **`app/fonts.ts`** — Font Inter khai một lần, dùng chung cho layout.tsx và global-error.tsx (T026)
- **`app/manifest.ts`** — Web App Manifest (T090): tên theo môi trường (`appTitle`), `display: standalone`, màu từ `shared/constants/pwa.ts`, icon 192 / 512 (any) + 512 maskable + SVG trong `public/icons/`. Next phục vụ ở `/manifest.webmanifest`; `proxy.ts` loại đường dẫn này và `/icons/` khỏi bộ kiểm cookie (trình duyệt tải manifest / icon không kèm cookie). Root layout khai `themeColor`, `apple-touch-icon`, `appleWebApp`. Chưa có service worker (không ngoại tuyến).
- **`scripts/generate-pwa-icons.mjs`** — Sinh lại icon PWA từ một hình (ô vuông màu thương hiệu + bốn ô trắng) bằng `sharp` (có sẵn qua Next); chạy tay khi đổi logo / màu, commit PNG + SVG.
- **`app/(workspace)/workspace-prefetch.ts`** — prefetchWorkspace (T089, chế độ configured): sau `connection()` và `getApiUserId()`, tải bốn danh sách workspace (spaces, projects, tasks, activities) bằng đúng hàm đọc DB của bốn route GET, `dehydrate` thành trạng thái TanStack Query. Layout truyền promise của nó xuống `AppShell` (không await), `WorkspaceHydration` (`HydrationBoundary`) nạp vào QueryClient nên `ApiWorkspaceProvider` có dữ liệu ngay lượt render đầu và không gọi bốn `GET /api/*`. Demo / chưa đăng nhập / lỗi → `null`, client tự tải như trước; một danh sách lỗi chỉ vắng trong trạng thái.
- **`app/api/auth/[...nextauth]/`** — Auth.js
- **`app/api/spaces/`** — CRUD không gian (route chỉ parse input, gọi modules/spaces/services/server/spaces)
- **`app/api/spaces/[id]/projects/`** — Danh sách + tạo dự án trong không gian (gọi modules/projects/services/server/projects)
- **`app/api/projects/`** — Mọi dự án của người dùng, không phân biệt không gian (T023; gọi modules/projects/services/server/projects)
- **`app/api/projects/[id]/`** — Xem / sửa / xoá một dự án
- **`app/api/tasks/`** — Danh sách (lọc qua query) + tạo công việc (gọi modules/tasks/services/server/tasks)
- **`app/api/tasks/[id]/`** — Xem / sửa / xoá một công việc (PATCH / DELETE đồng bộ sự kiện lịch qua modules/tasks/services/server/task-calendar, T030)
- **`app/api/tasks/[id]/calendar/`** — Bật (PUT) / tắt (DELETE) đẩy hạn chót lên Google Calendar (T030)
- **`app/api/activities/`** — Nhật ký hoạt động (gọi modules/dashboard/services/server/activities)
- **`app/api/files/`** — Liệt kê (GET) + tạo (POST) file Drive; attach/ gắn file có sẵn bằng lối tắt; [id]/ bỏ gắn lối tắt (DELETE, T035) (gọi modules/docs/services/server/files/drive-files)
- **`app/api/drive/storage/`** — Dung lượng Google Drive (gọi modules/docs/services/server/drive-storage)
- **`app/api/drive/picker-token/`** — Access token + developer key + app ID cho Google Picker (gọi modules/docs/services/server/picker-token)
- **`app/api/calendar/today/`** — Sự kiện hôm nay của lịch primary (gọi modules/calendar/services/server/calendar-events)
- **`app/api/calendar/events/`** — Sự kiện lịch primary trong một khoảng ngày, tối đa 42 ngày (gọi modules/calendar/services/server/calendar-events)
- **`proxy.ts`** — Trang: chuyển về /login khi chưa có cookie phiên (chỉ khi bật auth); công khai thêm đúng hai đường dẫn /privacy và /terms. `/api/*` (T053): không bao giờ chuyển về /login; request ghi (POST / PUT / PATCH / DELETE, trừ /api/auth/*) khác nguồn gốc → 403 cross_origin_rejected trước khi nạp route, ở mọi chế độ

### core

- **`core/app.ts`** — APP_NAME ("Taskeo"), môi trường development / production
- **`core/auth-cookies.ts`** — Tên cookie phiên Auth.js (một nguồn cho proxy.ts và server/auth), khoá với mặc định Auth.js bằng test
- **`core/env.ts`** — Chế độ chạy demo / configured / misconfigured (demo chỉ ở development)
- **`core/db.ts`** — Prisma client
- **`core/crypto.ts`** — Mã hoá token Google (AES-256-GCM): đọc TOKEN_ENCRYPTION_KEY, giải mã thử thêm TOKEN_ENCRYPTION_KEY_PREVIOUS (T047) Từ T086 `encrypt` / `decrypt` / `encryptOptional` nhận `TokenContext` (tài khoản + cột): ghi `v2`, token `v1` cũ giải được và được `getGoogleAuth` mã hoá lại thành `v2` ngay lần dùng đầu (ghi có điều kiện theo ciphertext đã đọc).
- **`core/token-cipher.mts`** — Lõi AES-GCM thuần (khoá truyền vào, không server-only, không đọc env); .mts để script Node chạy thẳng Từ T086: base64 chuẩn chặt (`parseKey` từ chối base64url / thiếu `=` / ký tự lạ), định dạng `v2` gắn AAD (`tokenAad`: provider + providerAccountId + cột) vào tag GCM, đọc được cả `v1` cũ.
- **`core/ops/token-key-rotation.mts`** — Logic thuần của scripts/rotate-token-key.mjs (phân loại khoá, kế hoạch ghi có điều kiện theo khoá chính ghép; đọc / ghi qua bảng Account truyền vào, chỉ `import type` Prisma)
- **`core/ops/migration-safety.mts`** — Logic thuần kiểm migration.sql theo quy tắc thêm trước, xoá sau (T049; scripts/check-migrations.mjs, vercel-build.mjs)
- **`core/ops/vercel-build-plan.mts`** — Logic thuần chọn bước build theo VERCEL_ENV (production, chỉ từ nhánh main — VERCEL_GIT_COMMIT_REF, khác thì dừng build: kiểm → migrate deploy → next build; khác: next build)
- **`core/http/api-response.ts`** — Phản hồi API dạng { data, error }, đọc JSON, lỗi 400/401/503/500, isValidRouteId (1–64 ký tự, không NUL), duplicateQueryKeyMessage
- **`core/monitoring/`** — Theo dõi lỗi bằng Sentry (T062): sentry-options, init, init-server, request-error, report-server-error, report-client-error, reported-mark, flush. Xem mục *Theo dõi lỗi*
- **`core/error-summary.ts`** — summarizeError / summarizeAuthError: tóm tắt lỗi để ghi log (tên, mã lỗi, vị trí trong code; không message) — T051
- **`core/prisma-errors.ts`** — `isUniqueViolation` (P2002), `isForeignKeyViolation` (P2003), `isRecordNotFound` (P2025), `hasPrismaCode`: nhận diện lỗi Prisma theo `code`, dùng chung cho hàm truy vấn server — T077
- **`core/google/drive-folders/drive-folder-sync.ts`** — ensureSpaceFolderId / ensureProjectFolderId: kiểm thư mục đã lưu (checkDriveFolderUsable: khôi phục khỏi thùng rác, "gone" → xoá id cũ có điều kiện rồi tạo lại · T036), tạo bù thư mục Drive (provision → ghi có điều kiện → đọc lại), saveDriveFolderId + log an toàn dùng chung với projects.ts
- **`core/auth/auth.ts`** — Cấu hình Auth.js
- **`core/auth/auth-logger.ts`** — logger.error của Auth.js: chỉ in loại lỗi + tóm tắt lỗi gốc (T051)
- **`core/auth/google-tokens.ts`** — Tham số đăng nhập Google (offline, consent) + tham số xin thêm scope · mã hoá token trước linkAccount · dữ liệu cập nhật token khi đăng nhập lại (hàm thuần, có test)
- **`core/auth/session.ts`** — getViewer(): người dùng hiện tại + driveConnected / calendarConnected (một truy vấn Account qua getGoogleConnections; configured: chờ connection() trước auth(), không chạy lúc prerender) · getApiUserId(): userId cho API route
- **`core/auth/redirect-path.ts`** — toSafeRedirectPath: chỉ nhận đường dẫn nội bộ làm đích chuyển hướng · withQueryParam
- **`core/auth/account-link.ts`** — shouldBlockAccountLink: hàm thuần, một user chỉ một tài khoản Google
- **`core/auth/account-link-data.ts`** — guardSignIn (callback signIn): đọc phiên từ cookie + bảng Session, một truy vấn Account, chặn → /?drive=wrong-account
- **`core/auth/session-callback.ts`** — Dựng phiên trả cho client (chỉ id, name, email, image)
- **`core/google/oauth/client.ts`** — OAuth client theo user (dùng thẳng `google-auth-library`, không import `googleapis` vì gói đó nạp chậm; timeout refresh; listener "tokens" không ghi lại sau khi ngắt kết nối; interceptor — T026: 400 invalid_grant → xoá token trong Account một lần (chạy nền, chỉ khi refresh_token vẫn là bản đã đọc); 401 từ request API → bỏ expiry_date để thư viện refresh + gọi lại đúng một lần; 403 không refresh, không dùng forceRefreshOnFailure vì cờ đó refresh cả 403). Request refresh không nhận `AbortSignal` (xem *Hạn chờ*)
- **`core/google/oauth/granted-scopes.ts`** — Scope user đã cấp (Account.scope): hasGoogleScope, requireGoogleScope, GoogleScopeMissingError · getGoogleConnections (ba cờ Drive / Calendar đọc / Calendar ghi `calendarEventsConnected` trong một truy vấn) · GOOGLE_ACCOUNT_ORDER (thứ tự chọn Account google, dùng chung với client.ts)
- **`core/google/drive-folders/drive-folders.ts`** — Drive cấp thấp: ensureRootFolder (thư mục gốc "Taskeo" tìm qua appProperties), createFolder, DriveFilesClient (chỉ import type googleapis)
- **`core/google/drive-folders/drive-provision.ts`** — provisionSpaceFolder / provisionProjectFolder: best-effort, hạn tổng 10 s, không bao giờ ném, chỉ import động client + googleapis khi đã có drive.file
- **`core/google/after-response.ts`** — keepAliveAfterResponse(task, context): chạy task ngay, lỗi task được log (promise không bao giờ reject), đăng ký với `after()` của next/server để Vercel không cắt; task chạy ngoài hạn tổng của request (`outsideGoogleDeadline`, T066); chỉ bỏ qua đúng lỗi "ngoài request scope" (test `after-response.real.test.ts` ghim chuỗi lỗi của Next). Dùng cho xoá token `invalid_grant` và dọn thư mục Drive khi xoá dự án (T059, T060)
- **`core/google/drive-folders/drive-folder-move.ts`** — moveDriveFolderFiles(userId, { fromFolderId, toFolderId, spaceId }): chuyển file con (không phải thư mục) từ thư mục dự án sang thư mục không gian khi xoá dự án; kiểm 1 lần thư mục đích (là thư mục, chưa vào thùng rác, `ownedByMe`, appProperties `taskeoRole = space` + `taskeoSpaceId`), chuyển song song 5 luồng, tối đa 200 file, hạn 30 s, ngắt mạch sau 10 lỗi tạm thời, log đúng 1 dòng `moved/total/failed` khi có lỗi; best-effort, không ném (T059, T060)
- **`core/google/drive-folders/drive-folder-lifecycle.ts`** — renameDriveFolder / detachDriveFolder: đổi tên thư mục khi đổi tên không gian / dự án; khi xoá giữ thư mục, đổi tên "… (đã xoá khỏi Taskeo)" + gỡ appProperties. Best-effort, hạn 10 s, không ném (T036)
- **`core/google/drive-folders/drive-folder-trash.ts`** — ensureDriveFolderUsable / checkDriveFolderUsable: kiểm thư mục đã lưu, khôi phục khỏi thùng rác (thư mục con bị trash theo cha cũng khôi phục được, Drive đưa ra gốc "Drive của tôi" — T043; từ T085 đưa về lại đúng thư mục cha qua `expectedParent`), 404 hoặc (phòng hờ) vẫn trashed → "gone"; không ném (T036)
- **`core/google/deadline.ts`** — runWithDeadline: hạn từng bước + AbortController, bỏ kết quả muộn (dùng chung cho mọi service gọi Google) · T066: withGoogleDeadline / googlePhase / withoutGoogleDeadline / remainingGoogleDeadlineMs / outsideGoogleDeadline / RequestAbortedError — hạn tổng của request (xem *Hạn chờ*)
- **`core/google/drive-query.ts`** — Thoát chuỗi q của Drive, rootFolderQuery, DRIVE_FOLDER_MIME
- **`core/google/drive-errors.ts`** — classifyDriveError / driveErrorLogFields: phân loại lỗi Drive / Calendar, chỉ đọc name / code / status (với 400 thêm đúng chuỗi response.data.error); kind aborted (RequestAbortedError, T066: client bỏ request; isRequestAbortedError; service đọc không log); kind revoked (invalid_grant, T026) được coi như not_connected ở mọi nơi gọi isSilentDriveError; kind decrypt_failed (TokenDecryptError của crypto.ts, T027: đổi TOKEN_ENCRYPTION_KEY / dữ liệu hỏng) **không** silent, không xoá token, route vẫn trả lỗi, log thêm kind + hint
- **`core/google/oauth/revoke.ts`** — Thu hồi quyền Google (POST /revoke, token trong body, timeout) · chọn token · phân loại kết quả · dữ liệu Account sau khi ngắt
- **`core/google/oauth/scopes.ts`** — Scope theo giai đoạn (hằng số + parseScopes / hasScope thuần)

### shared

- **`shared/constants/timeouts.ts`** — Hạn chờ client / server và câu báo quá hạn (T066, xem *Hạn chờ*)
- **`shared/types/index.ts` `shared/constants/labels.ts`** — Kiểu dữ liệu + nhãn tiếng Việt (gồm CALENDAR_VIEW_LABEL, CALENDAR_WEEKDAYS, CALENDAR_DIRECTION_LABEL của trang Lịch)
- **`shared/schemas/index.ts`** — Schema Zod dùng chung (storage + input API)
- **`shared/utils/collections.ts`** — indexById, groupBy: tra theo id / gom nhóm một lượt thay cho `find` / `filter` trong từng dòng của danh sách
- **`shared/utils/records/project-record.ts`** — Bản ghi DB → Project phía client, dueDate ↔ YYYY-MM-DD theo UTC
- **`shared/utils/google/drive-folder-name.ts`** — toDriveFolderName: tên không gian / dự án → tên thư mục Drive
- **`shared/utils/dates/time-zone.ts`** — DEFAULT_TIME_ZONE, MAX_TIME_ZONE_LENGTH (trần dùng chung với ?tz= của Zod), normalizeTimeZone (tên canonical; hai cache — tên thô → canonical, và canonical → formatter — đều có trần 64 entry để chuỗi ?tz= của client không làm phình bộ nhớ), isSupportedTimeZone, rangeInTimeZone (cửa sổ 00:00 ngày from → 00:00 ngày sau to theo múi giờ IANA; cả hai đầu qua instantForWallClock nên cửa sổ 7 / 42 ngày không bị giả định n×24 h), dayRangeInTimeZone (ca một ngày của nó), startOfDayInTimeZone (mốc thật lúc một ngày bắt đầu — ba hàm này dùng chung một đường quy nửa đêm), dayInTimeZone (ngày lịch của một mốc), formatTimeInZone (HH:mm 24 h), deviceTimeZone (múi giờ thiết bị, dùng chung hai feature). Chỉ Intl, không thư viện ngoài
- **`shared/utils/dates/calendar-window.ts`** — CalendarView, WEEK_START_DAY = 1 (thứ Hai), addIsoDays / isoWeekday / startOfWeek / isoDaysBetween tính bằng Date.UTC nên không phụ thuộc TZ máy chạy, calendarWindow (tuần 7 ngày, tháng đúng 42 ngày = lưới 6×7), shiftCalendarWindow (tháng kẹp ngày cuối tháng), CALENDAR_RANGE_MAX_DAYS = 42 (trần chung với route API)
- **`shared/utils/dates/calendar-events.ts`** — toTodayCalendarEvents (sự kiện thô Google → CalendarEvent, bỏ đã huỷ / thiếu id / thiếu mốc, cả ngày lên trước, cắt TODAY_EVENTS_LIMIT), CALENDAR_EVENT_FIELDS, EVENT_COLOR_BY_ID (xấp xỉ) + isEventColor (guard client kiểm màu thuộc bảng), ALL_DAY_LABEL, CALENDAR_NOT_CONNECTED_CODE. Bỏ sự kiện có giờ mà không đọc được mốc; limit không phải số nguyên → TODAY_EVENTS_LIMIT. T021: toRangeCalendarEvents + RANGE_EVENTS_LIMIT = 2000 (= RANGE_EVENTS_PAGE_SIZE 250 × RANGE_EVENTS_MAX_PAGES 8, T038) cho lưới tuần / tháng — cùng guard / nhãn / màu / thứ tự, thêm date → endDate inclusive; đây là **chỗ duy nhất** quy end.date exclusive của Google về inclusive, và sự kiện có giờ kết thúc đúng 00:00 địa phương bị lùi một ngày (nhiều ngày thì mang endsAtMidnight). eventOnDay / eventTimeLabel / dayEventRank / compareDayEvents: sự kiện có giờ kéo nhiều ngày hiện giờ bắt đầu ở ngày đầu, "Cả ngày" ở ngày giữa, "đến HH:mm" ở ngày cuối (kết thúc đúng nửa đêm thì ngày cuối là "Cả ngày"); thẻ hôm nay áp theo tuỳ chọn `day`
- **`shared/utils/google/drive-files.ts`** — mimeType ↔ DocKind, chuỗi q liệt kê file, ánh xạ parents → không gian / dự án, gộp Tài liệu gần đây, escapeDriveQueryValue, toDriveFileName, DRIVE_FILE_CREATE_FIELDS · lối tắt (T018): DRIVE_SHORTCUT_MIME, driveEditUrl, buildShortcutLookupQuery, isDriveFileItem dùng chung với client · driveTargetId: id file đích của một DriveFileItem (file thường → id; lối tắt → id trong url driveEditUrl; không suy được → null), dùng lọc ô chọn file của drawer công việc (T033) · T035: isUnlinkableShortcut, withTargetState, DRIVE_UNLINK_FIELDS / DRIVE_TARGET_STATE_FIELDS
- **`shared/utils/tasks/task-order.ts`** — compareTasks: thứ tự công việc ở trang Công việc và thẻ Công việc của tôi (chưa xong → hạn gần nhất → ưu tiên cao; đã xong: vừa xong trước) (T132)
- **`shared/constants/task-query-param.ts`** — TASK_QUERY_PARAM và taskHref: một nguồn cho đường dẫn `/tasks?task=<id>` (Ctrl+K, thông báo, `TaskTitleLink`) (T132)
- **`shared/utils/tasks/task-completion.ts`** — completedAtFor: quy tắc completedAt dùng chung cho server và store demo
- **`shared/utils/records/activity-record.ts`** — Bản ghi DB → Activity phía client; taskActivityTypes, activityRows (dòng activity cần ghi, `messages` tuỳ chọn thay câu mặc định theo type — T040)
- **`shared/utils/tasks/task-update-message.ts`** — taskUpdateMessage: câu mô tả `task_updated` từ các trường đã sửa, dùng chung cho demo / drawer / server (T040); T044: TASK_CALENDAR_ACTIVITY_MESSAGE, taskFileLinkMessage / taskFileUnlinkMessage
- **`shared/utils/error-fields.ts`** — Mẫu tên / mã lỗi và errorCodeOf, dùng chung cho log server và bộ lọc Sentry (T062)
- **`shared/utils/sentry-event-filter.ts`** — beforeSend của Sentry: dựng event theo danh sách cho phép (T062)
- **`shared/utils/request-guard.ts`** — Luật chống CSRF (T053): isMutatingMethod, isApiPath, isCsrfGuardedPath (/api/* trừ /api/auth/*), checkRequestOrigin (Sec-Fetch-Site / Origin), appOriginFromRequest (origin của app từ X-Forwarded-Host / Host, không từ nextUrl.origin), isJsonContentType; mã + câu lỗi cross_origin_rejected / unsupported_media_type. proxy.ts và server/http.ts (readJson) dùng chung
- **`shared/utils/search.ts`** — Lõi hộp thoại tìm kiếm Ctrl+K (T023): normalizeSearchText (cách chuẩn hoá **duy nhất** của cả app cho so khớp tìm kiếm / lọc: hạ chữ thường tiếng Việt rồi bỏ dấu, T058 F1, nên "cong viec" khớp "Công việc" và "hop" khớp cả "họp" lẫn "hợp"; so sánh tên trùng không dùng hàm này) và `matchesQuery` (lọc danh sách của trang đang mở; khai **ở đây**, `shared/components/layout/ui-context.tsx` chỉ re-export dưới tên cũ nên 9 file feature không phải sửa), searchTier (0 khớp đầu tên · 1 khớp giữa tên · 2 chỉ khớp mô tả · null), searchEntries luôn trả đủ 4 nhóm theo SEARCH_GROUP_ORDER kèm hiddenCount, flattenSearchHits. Thứ tự toàn phần tier → localeCompare(title,"vi") → id nên không phụ thuộc thứ tự đầu vào. **Từ khoá rỗng → 0 kết quả**, ngược với matchesQuery (rỗng → true). Giữ một `WeakMap` ở phạm vi module nhớ bản đã chuẩn hoá của từng entry (khoá là chính object nên không phình, và chỉ chạy phía client vì hộp thoại mount có điều kiện) — **đừng sửa một `SearchEntry` tại chỗ**, mapper luôn tạo object mới. `matchesQuery` (lọc trang) không có entry object làm khoá nên dùng một `Map` có trần riêng (2000 mục, mỗi field ≤ 5000 ký tự, tổng ≤ 4 000 000 ký tự, bỏ mục cũ nhất; cache best-effort chung cho cả process, tập field lớn hơn trần thì trượt cache nhưng kết quả vẫn đúng). Bỏ dấu chỉ áp cho chữ Latin / tiếng Việt (dải U+0300–U+036F sau chữ Latin; Cyrillic, kana… giữ nguyên dấu) — T058
- **`shared/components/ui/`** — Badge, modal, checkbox, SpaceIcon, SpaceStylePicker, TaskTitleLink (tên việc bấm mở chi tiết)... + styles.ts
- **Tải lại khi quay lại tab (T132)** — `core/query-provider.tsx` tắt mặc định; bật riêng ở query của workspace (bỏ qua khi còn lần ghi đang bay), thẻ Hoạt động, lịch hôm nay và trang Lịch, chỉ khi dữ liệu đã quá `staleTime`. Danh sách file Drive và Gmail không bật. `useSessionStart` cũng kiểm sang ngày mới lúc quay lại tab (máy ngủ qua đêm)

### modules/shell

Ghi chú dưới đây viết khi các phần này còn chung một thư mục, nên nhắc cả file nay nằm ở `modules/docs`, `modules/search`, `modules/auth`, `shared/` và `core/`.

- **App shell và phần đi kèm (đoạn này nhắc cả file nay nằm ở `modules/docs`, `modules/search`, `modules/auth`, `shared/`, `core/`)** — App shell (T029: QueryProvider ngoài cùng → UIContext → <Suspense fallback={pending}> → WorkspaceGate (workspace-gate.tsx: use(viewerPromise) → workspaceSourceFor → DemoWorkspaceProvider / ApiWorkspaceProvider / về /login khi chưa đăng nhập; GET lỗi → workspace-load-error.tsx có nút Thử lại) → ShellFrame. T032: mọi khung chờ (chưa có mốc giờ phiên, chờ phiên, workspace chưa nạp, đang về /login) là `pending` = **chính trang** render ngoài ShellFrame — không thay mất `children`, vì Next chèn ranh giới kiểm tra instant navigation vào slot `children` của (workspace)/layout.tsx và trang bị bỏ ra khỏi cây sẽ bị báo "dropped segment"; WorkspaceGate nhận `pending` qua prop, không dựng từ `children` của nó (đó là cả ShellFrame, render ngoài provider thì useWorkspace() rơi về store demo). ShellFrame bọc trang trong ShellReadyContext = true; page-gate.tsx: ShellReadyContext, PageLoading (chữ "Đang tải không gian làm việc..."), PageGate (chưa sẵn sàng → PageLoading, sẵn sàng → nội dung trang); request-time-marker.tsx: RequestTimeMarker — **server component** (await connection() trong <Suspense fallback={null}>) cho trang có generateMetadata đọc searchParams; chưa có không gian nào thì hộp tạo công việc / dự án / tài liệu và gắn file hiện no-spaces-notice.tsx (shared/components/layout, nút "Tạo không gian") thay cho form, còn shared/hooks/use-keep-form.ts giữ form đã hiện khi danh sách thành rỗng (T133); hộp thoại tạo mới dựng kế hoạch bằng hàm thuần create-plan.ts rồi gọi actions, chỉ đóng + điều hướng tới thực thể mới khi ok; shared/hooks/use-pending.ts chặn gửi hai lần và trả active() (false sau unmount; hộp thoại xoá vẫn điều hướng khi thành công dù đã unmount); action-error.ts actionErrorPlacement: 409 → ô Tên, lỗi không có status → lỗi form, lỗi API khác chỉ toast của provider; use-sign-out.ts + hard-navigate.ts: chờ signOutAction, chỉ lỗi điều hướng của Next (unstable_rethrow) là thành công → queryClient.clear() + window.location.replace("/login") (tải lại toàn trang để bỏ trang giữ trong <Activity>), lỗi khác ở lại trang và báo; shared/components/ui/date-draft-input.tsx ô ngày giữ bản nháp, chỉ gửi ngày hợp lệ (isValidCalendarDate ở shared/utils/dates/dates.ts, không zod); bọc QueryProvider: query-provider.tsx): sidebar (kèm công tắc Google: google-switch.tsx — bật khi đã cấp Drive *hoặc* Calendar, nhãn + chữ hộp xác nhận theo quyền đang có), topbar, mobile nav, hộp thoại tạo mới, UI context, google-status.ts (googleStatus / googleSwitchRow / googleDisconnectCopy + currentLocation), drive-notice.ts (thông báo ?drive=wrong-account | disconnected | disconnect-failed; searchWithout bỏ một tham số khỏi query + internalLocation dựng đường dẫn nội bộ qua guard isSafeInternalPath — mọi chỗ ghép usePathname() rồi đưa vào router phải đi qua đây: cleanedLocation ở đây và ?task= của modules/tasks), khối dung lượng Google dưới công tắc Drive (drive-storage-meter.tsx; drive-storage-api.ts gọi /api/drive/storage, drive-storage-query.ts tuỳ chọn TanStack Query, use-drive-storage.ts, drive-storage-state.ts chọn trạng thái hidden / loading / error / ready), hộp thoại tạo tài liệu chế độ configured (create-doc-dialog.tsx; create-doc-api.ts gọi POST /api/files với hạn 40 s (T066); create-doc-state.ts chọn trạng thái + thông báo lỗi; use-placement-data.ts lấy không gian / dự án từ useWorkspace() và tải lại nếu đã cũ khi mở hộp thoại, use-create-doc-submit.ts; placement-lists.ts tải lại / invalidate không gian + dự án (mở hộp thoại, Thử lại khi tải lại lỗi, gửi nhận 404); lựa chọn đã mất được suy lại lúc render (resolvePlacement) kèm thông báo; pending-tab.ts mở tab trước để tránh chặn popup; doc-kind-field.tsx dùng chung với form demo), query-keys.ts (khoá TanStack Query dùng chung giữa layout và features: DRIVE_FILES_QUERY_KEY — khoá nào chỉ một feature dùng thì đặt trong feature đó (T029 chuyển API_TASKS_QUERY_KEY / API_ACTIVITIES_QUERY_KEY về đây vì lớp store invalidate chúng; activity-card-query.ts re-export. Thêm WORKSPACE_QUERY_KEYS ["workspace", spaces|projects|tasks|activities] — khoá riêng vì khác queryFn / lớp lỗi với API_* — và workspaceKeysToInvalidate(kind) liệt kê khoá cần làm mới sau mỗi loại ghi, kể cả SEARCH_* và drive-files khi xoá. T037: driveFileListKeys() = drive-files + ["search","files"], và invalidate-drive-files.ts invalidateDriveFileLists(queryClient) — Promise.all làm mới cả hai, dùng cho tạo / gắn / bỏ gắn tài liệu để Ctrl+K thấy ngay), chỉ bên nào gọi cùng một route **bằng cùng queryFn và cùng lớp lỗi** mới chuyển khoá về đây: TanStack giữ **một** bản options cho mỗi khoá, nên chia khoá mà khác fetcher / lớp lỗi là bug im lặng — vì vậy hộp thoại tìm kiếm T023 dùng khoá riêng SEARCH_* khai trong search-query.ts), api-envelope.ts (lớp gọi API dùng chung tách từ create-doc-api.ts ở T023: requestJson, ApiEnvelopeError, shouldRetryApiQuery; T066: withRequestTimeout, isApiTimeoutError; create-doc-api.ts re-export requestJson và lớp lỗi dưới tên cũ nên T017 / T018 không phải sửa. Tên **không** phải ApiRequestError vì modules/docs/services/files/drive-files-api.ts đã có một lớp khác tên đó, trùng tên hai lớp rời nhau là bẫy instanceof bắt chéo luôn false), hộp thoại tìm kiếm Ctrl+K (T023: search-dialog.tsx + search-dialog-parts.ts phần thuần; search-api.ts gọi /api/tasks · /api/spaces · /api/projects · /api/files?limit=100 với schema đường đọc **không chặt hơn DB**; search-query.ts cổng searchQueryGates({ isDemo, open, driveConnected }) + tuỳ chọn TanStack, khoá không mang từ khoá người dùng gõ; search-state.ts năm trạng thái idle / loading / error / empty / results, lỗi một phần không giết cả hộp thoại; use-search-data.ts hai hook tách biệt để demo không có đường nào tới useQuery; search-hotkey.ts isSearchShortcut chặn ctrl+alt+k và ctrl+shift+k. AppShell mount hộp thoại **có điều kiện** trong <Suspense>), drive-connect-prompt.tsx (lời mời kết nối Drive, modules/docs re-export), calendar-connect-prompt.tsx (lời mời kết nối Calendar kèm title / description tuỳ chọn; modules/dashboard re-export, trang Lịch dùng câu riêng), ô chọn không gian / dự án dùng chung (drive-placement-fields.tsx, use-drive-placement.ts), hộp thoại gắn file bằng Google Picker chế độ configured (attach-doc-dialog.tsx, use-attach-doc.ts — từ T033 chỉ còn phần gửi POST /api/files/attach, phần Picker dùng chung (nạp script + token song song, pha idle → loading → picking → attaching, hủy, dispose khi unmount, choose(submit, onSuccess)) ở use-drive-picker.ts, drawer công việc dùng lại; google-picker.ts nạp script apis.google.com khi bấm, dựng / mở Picker, parse kết quả; attach-doc-api.ts gọi /api/drive/picker-token và POST /api/files/attach; attach-doc-state.ts trạng thái + thông báo lỗi), mở qua openCreate({ kind: "attach" }) **T130**: loại ghi `space-create` / `project-create` làm mới thêm số file Drive (`DRIVE_FILE_COUNTS_QUERY_KEY`, khai ở `shared/constants/query-keys.ts`) để thẻ của bản ghi mới hiện 0 thay vì "–"; lịch và số file được huỷ GET đang bay rồi làm mới nền, thao tác ghi không chờ. Lỗi của `createPlanFor` (tên trống, trùng tên dự án, chưa có không gian) hiện trong hộp thoại, không dùng toast.

### modules/workspace

- **`modules/workspace/services/workspace-actions.ts`** — Thao tác dữ liệu dạng hàm thuần
- **`modules/workspace/services/seed.ts`** — Dữ liệu mẫu cho chế độ demo; sampleRangeEvents(today) rải sự kiện quanh tuần chứa today cho lưới trang Lịch (T021)
- **`modules/workspace/store/workspace-context.ts`** — WorkspaceContext { state, actions, capabilities }, WorkspaceActions (13 thao tác có tên — T129 thêm deleteTask: DELETE /api/tasks/[id], xác nhận ở `modules/tasks/components/drawer/task-delete-dialog.tsx` mở từ drawer; T030 thêm setTaskCalendar: configured PUT / DELETE /api/tasks/[id]/calendar, không lạc quan, cùng hàng đợi task:<id>; demo chỉ đổi cờ; mỗi cái trả Promise<{ ok, data } | { ok: false, message }>), DEMO_CAPABILITIES / API_CAPABILITIES. Không import react-query
- **`modules/workspace/store/workspace-store.ts`** — Store chế độ demo (localStorage) + useWorkspace() / useWorkspaceActions() / useWorkspaceCapabilities(): đọc context, không có provider thì rơi về store toàn cục (test cũ). updateWorkspace(recipe) chỉ còn dùng trong demo + test
- **`modules/workspace/hooks/use-quick-add.ts`** — `useQuickAdd` (public API của workspace, T066): ô thêm nhanh công việc ở Tổng quan và trang dự án giữ chữ đã gõ và hiện lỗi ngay dưới ô (`role="alert"`) khi lỗi thuộc loại hiện trong form (gồm request ghi quá hạn, có thể đã được lưu); thông báo mất khi sửa ô hoặc gửi lại. Test dùng chung `src/test/expire-at-once.ts` để làm hạn chờ hết ngay. **T130**: tiêu đề trống hoặc chỉ có khoảng trắng cũng báo dưới ô ("Tên không được để trống."), không gọi `create`.
- **`modules/workspace/store/demo-workspace-provider.tsx`** — Chạy recipe của modules/workspace/services/workspace-actions.ts trên store; không import react-query, không fetch
- **`modules/workspace/store/workspace-api-provider.tsx`** — Chế độ configured: useQueries 4 route GET (spaces, projects, tasks, activities?limit=200) → assembleWorkspaceState; thao tác ghi gửi request dựng bởi modules/workspace/services/workspace-sync.ts, xong (cả khi lỗi) invalidate workspaceKeysToInvalidate(kind); lỗi → onError(message) (= notify), 401 → onUnauthorized (về /login); lạc quan chỉ cho đổi trạng thái / tick xong (cancelQueries → setQueryData). files luôn [] (file Drive đi qua hook riêng). capabilities.taskFileLinks = false: drawer không lưu tài liệu liên kết qua linkedFileIds mà dùng TaskFilesSection gọi /api/tasks/[id]/files (T033)
- **`modules/workspace/store/in-flight-writes.ts`** — (T029 · R14, R18) createInFlightWrites: đếm write đang chạy theo khoá query, chỉ invalidate khi về 0, `pending()` cho provider chặn tải lại / đóng tab (`beforeunload`) khi còn lần ghi chưa xong (T129); createEntityWriteQueue: PATCH / DELETE cùng một thực thể gửi theo thứ tự gọi, lỗi không chặn lần sau
- **`modules/workspace/store/delayed-runs.ts`** — (T066) createDelayedRuns: hẹn chạy trễ, huỷ hết khi provider unmount
- **`modules/workspace/store/workspace-api.ts`** — Fetcher 4 danh sách (schema đọc spaceReadSchema / projectReadSchema / taskReadSchema / activitySchema), workspaceQueryOptions(), sendWorkspaceRequest (DELETE 204 gọi fetch trực tiếp vì requestJson không nhận body rỗng; cả hai nhánh hạn 30 s, T066), workspaceErrorMessage, isUnauthorized. **Ngược tầng có chủ ý:** import core/http/api-envelope + query-keys (lint cho phép, api-envelope chỉ import `shared/constants` và `core/http/abort-signal`, không import module nên không vòng)

### modules/auth

- **`modules/auth/services/actions.ts`** — Server action đăng nhập (tuỳ chọn kèm Drive) / đăng xuất / connectGoogleDrive / connectGoogleCalendar / connectGoogleCalendarEvents (T030: readonly + events; ba action dùng chung requestGoogleScopes không export) / disconnectGoogleDrive (thu hồi mọi quyền Google, chỉ hiện khi đã cấp drive.file)
- **`modules/auth/services/login-error.ts`**, **`components/login/login-error-alert.tsx`** — Lỗi đăng nhập (T131 · TC02): `pages.error` của Auth.js trỏ về `/login?error=<mã>`; `loginErrorMessage` đổi mã thành câu ở `LOGIN_ERROR_LABEL`, không in giá trị từ URL.
- **`modules/auth/services/server/has-session.ts`** — `hasSession()` cho trang /login: còn phiên thì thông báo lỗi kèm liên kết về Tổng quan. `server-only`; `LoginAuthPanel` là server component nên import được bằng đường dẫn tương đối.

### modules/dashboard

- **`modules/dashboard/services/server/activities.ts`** — Đọc nhật ký hoạt động của user, mới nhất trước; lọc type đã biết và createdAt >= from (tuỳ chọn) ngay trong truy vấn (T039)
- **`modules/dashboard/services/server/task-stats.ts`** — taskStats (T088): đếm công việc theo trạng thái, quá hạn theo `today` và id việc đang DONE hoàn thành từ `from` bằng `groupBy` / `count` / `findMany` có lọc userId; phục vụ `GET /api/tasks/stats` của thẻ Hoạt động (không tải từng công việc).
- **`app/api/tasks/stats/`** — Số liệu công việc cho thẻ Hoạt động (gọi modules/dashboard/services/server/task-stats).
- **`modules/dashboard/components/onboarding-card.tsx`** — Thẻ "Bắt đầu nhanh" ở Tổng quan (T092): hai bước (tạo không gian, thêm công việc) tự đánh dấu xong theo `useWorkspace()` (`services/onboarding/onboarding-state.ts`, hàm thuần) kèm vài mẹo (Ctrl+K, Kho lưu trữ, đẩy hạn lên Google Calendar). Nút "Ẩn hướng dẫn" lưu `taskeo:onboarding-dismissed` ở localStorage của trình duyệt (`hooks/use-onboarding-dismissed.ts`, `useSyncExternalStore`: server / hydrate coi là đã ẩn nên không nháy; localStorage hỏng thì ẩn trong phiên). Không có API hay DB; mỗi trình duyệt tự nhớ.
- **`modules/shell/components/navigation/sign-out-form.tsx`** — Form đăng xuất dùng chung: menu tài khoản ở topbar (từ md) và cuối sidebar dưới md, nơi topbar bị ẩn (T131 · TC06). Còn chữ chưa lưu thì hỏi trước khi xoá phiên.
- **`modules/shell/components/navigation/notifications-menu.tsx`** — Chuông thông báo hạn chót ở topbar (T094): `services/notifications.ts` (hàm thuần) tính lại từ công việc đang có, theo `today` của thiết bị, ba nhóm quá hạn / hạn hôm nay / hạn ngày mai (chỉ việc chưa xong, có hạn chót), mỗi nhóm kèm tối đa 3 việc (liên kết `/tasks?task=<id>`) và "Xem tất cả" tới `/tasks?due=<nhóm>`. Chấm báo hiện khi danh sách khác lần mở chuông gần nhất (`hooks/use-notifications-seen.ts`, chữ ký `ngày|nhóm:số` ở localStorage `taskeo:notifications-seen`, `useSyncExternalStore`; không đọc được localStorage thì không có chấm). **Không có bảng DB và không cron**: danh sách tính khi render nên luôn khớp dữ liệu; cron chỉ cần khi đẩy ra ngoài app (email, push), chưa làm. Chuông mobile vẫn là liên kết tới `/tasks?due=overdue`.
- **`modules/gmail/`** — Thẻ Gmail ở Tổng quan (T096): `services/server/gmail-unread.ts` (`getUnreadMailCount`, `labels.get` INBOX, scope `gmail.labels`), `app/api/gmail/unread`, phía client `gmail-unread-api / query / state.ts` + `useGmailUnread` + `GmailCard` (demo ẩn, chưa kết nối → `GmailConnectPrompt` của `modules/auth`, số thư + nút "Mở Gmail"). Cờ `gmailConnected` đi cùng `driveConnected` / `calendarConnected` ở `ViewerInfo`, `GoogleSwitch`, `revoked-grant`.
- **`core/monitoring/setup/sentry-build-options.ts`** — Tuỳ chọn `withSentryConfig` cho `next.config.ts` (T097, import từ `@sentry/nextjs/config`): có `SENTRY_AUTH_TOKEN` thì upload source map rồi xoá, không thì không sinh; luôn cắt mã tracing / log gỡ lỗi của SDK. `filterSentryEvent` giữ `debug_meta` của các file còn trong frame để Sentry nối source map.
- **Giao diện** (`views/`, `components/`, `hooks/`, `services/`) — activity-chart.tsx biểu đồ recharts, nạp riêng qua next/dynamic; activity-card.tsx thẻ Hoạt động của tôi — thẻ Tổng quan đầu tiên đọc dữ liệu nghiệp vụ thật qua API thay vì store demo (T022): activity-card-api.ts gọi GET /api/tasks + GET /api/activities (kiểm hình dạng bằng activitySchema và taskReadSchema = taskSchema nới title về z.string() — taskSchema là schema ghi, chặt hơn cột Task.title của DB nên đường đọc không dùng thẳng; data là mảng trực tiếp), activity-card-query.ts tuỳ chọn TanStack Query + khoá API_TASKS_QUERY_KEY / API_ACTIVITIES_QUERY_KEY (cả hai enabled: !isDemo nên demo không gửi request; khoá tasks không mang ngày, khoá activities mang `from` từ T039 để sang ngày mới tải lại cửa sổ mới), activity-card-state.ts chọn trạng thái demo / loading / error / ready (hasData là AND của hai query) + pickActivityCardError ưu tiên 401 + activityWindowFrom (0 giờ địa phương ngày đầu cửa sổ, gửi làm ?from=) + activityWindowComplete (đủ limit phần tử → có thể đã cắt đầu cửa sổ 7 ngày → cảnh báo, T039), use-activity-card.ts hook gộp hai query, activity-card-states.tsx khung chờ / khối lỗi; thân thẻ nằm trong <Suspense> riêng vì gọi useViewer()
- **Giao diện** (`views/`, `components/`, `hooks/`, `services/`) — today-calendar.tsx thẻ Lịch làm việc hôm nay — today-calendar-api.ts gọi /api/calendar/today, today-calendar-query.ts tuỳ chọn TanStack Query + khoá CALENDAR_TODAY_QUERY_KEY (chỉ bật khi configured + đã cấp quyền Calendar; key mang múi giờ + ngày), today-calendar-state.ts chọn trạng thái demo / connect / loading / error / empty / list, use-today-calendar.ts hook, today-calendar-states.tsx khung chờ / khối lỗi + re-export lời mời kết nối Calendar từ modules/auth (T021)

### modules/tasks

- **`modules/tasks/services/server/tasks.ts`** — Truy vấn công việc: lọc userId, kiểm dự án / không gian trong body thuộc user, spaceId theo dự án, completedAt; ghi activity task_created / task_updated (T040, câu từ taskUpdateMessage, tên dự án lấy từ truy vấn kiểm dự án) / task_done trong cùng transaction; `taskSelect` đọc kèm `files` (driveFileId theo thứ tự gắn) cho linkedFileIds (T028)
- **`modules/tasks/services/server/task-calendar.ts`** — Đẩy hạn chót lên Google Calendar (T030): enableTaskCalendar / disableTaskCalendar / syncTaskCalendarAfterUpdate (không ném, hạn 4 s) / deleteTaskWithCalendarEvent / deleteSpaceWithCalendarEvents (T031: lô 5, ngân sách 8 s, kẹp theo phần còn lại của hạn tổng của request (T066) — hạn mỗi lời gọi = min(4 s, phần còn lại), còn < 1 s thì dừng); ghi calendarEventId có điều kiện, thua đua xoá sự kiện thừa (hạn chót bị xoá đồng thời → xoá sự kiện, bỏ id), tên / hạn chót đổi trong lúc bật → patch thêm; T044: ghi / bỏ id cùng transaction với Activity task_updated "Bật / Tắt đồng bộ lịch" (transaction lỗi khi bật → xoá best-effort sự kiện upsert trả về nếu khác id DB đang trỏ); import động modules/tasks/services/server/calendar-task-events
- **`modules/tasks/services/server/task-files.ts`** — File Drive gắn vào công việc (T028): listTaskFiles / attachTaskFile (kiểm công việc thuộc user + trần 50 file **trước** khi gọi Google, quy id qua resolveDriveTarget, lưu id file đích, P2002 → already_attached) / detachTaskFile (đọc tên rồi deleteMany qua task.userId); T044: gắn / bỏ gắn ghi Activity task_updated "Liên kết / Bỏ liên kết <tên>" cùng transaction (chỉ lỗi bước TaskFile mới ánh xạ P2002 / P2003); import động modules/docs/services/server/shortcuts/drive-target
- **`modules/tasks/services/server/calendar-task-events.ts`** — Ghi sự kiện hạn chót công việc (T030): upsert / patch / delete trên lịch `primary`, kiểm `calendar.events` trước khi nạp googleapis, retry: false, hạn 10 s (tuỳ chỉnh qua deps.totalTimeoutMs), 404 / 410 / cancelled = gone, id sự kiện xác định theo (userId, taskId) + patch-khôi phục / insert / 409 khi bật (T031), không ném, log an toàn
- **`modules/tasks/components/drawer/auto-save-text.tsx`** — Ô Tên / Mô tả tự lưu khi rời ô (T131 · TC43): mất mạng thì giữ chữ, báo dưới ô, có Thử lại và Dùng bản đã lưu; chỉ gửi lại khi bấm hoặc sửa tiếp.
- **`modules/tasks/services/text/text-drafts.ts`** — Kho chữ chưa lưu theo ô, tách khỏi cache lạc quan, chỉ ở bộ nhớ của tab; `guardUnsavedDrafts` để trình duyệt hỏi trước khi rời trang (lớp chặn thứ hai, bên cạnh lớp của `in-flight-writes.ts` cho lần ghi đang chạy); `usePruneTaskDrafts` trong shell bỏ nháp của công việc đã mất. **`services/text/text-save.ts`** — `isRetryableSaveFailure`: lỗi nào thử lại còn có ích.
- **`modules/tasks/views/tasks-view.tsx`** bỏ `?task=` bằng `history.replaceState`, không dùng `router.replace`: mất mạng thì `router.replace` tải lại cả trang (T131).
- **`modules/tasks/services/task-record.ts`** — Bản ghi DB → Task phía client; linkedFileIds theo `files` (T028)
- **`modules/tasks/services/files/task-files.ts`** — MAX_FILES_PER_TASK = 50, TOO_MANY_FILES_CODE, taskFileItemFromRecord / taskFileItemsFromRecords: dòng TaskFile → TaskFileItem, mime lạ → bỏ (T028)
- **`modules/tasks/services/calendar/calendar-task-event.ts`** — Body sự kiện cả ngày từ công việc (T030): buildTaskCalendarEvent (end = hạn chót + 1), NO_DUE_DATE_CODE, CALENDAR_EVENTS_NOT_CONNECTED_CODE, calendarEventIdFromBytes / isCalendarEventId (base32hex, byte do server tiêm vào — từ T031 là băm của (userId, taskId))
- **`modules/tasks/services/task-filters.ts` `modules/dashboard/services/activity/stats.ts` `shared/utils/dates/dates.ts`** — 
- **Giao diện** (`views/`, `components/`, `hooks/`, `services/`) — task-delete-dialog.tsx hộp xác nhận xoá công việc mở từ drawer; tasks-view tự đóng drawer khi công việc đang mở biến khỏi dữ liệu (T129). task-param.ts parser `?task=` của trang /tasks (T023) — parseTaskParam đọc mảng của useSearchParams().getAll: rỗng / chuỗi trắng / **gửi lặp** (`?task=a&task=b`) → null, cùng luật "gửi lặp là yêu cầu không rõ ràng" của các API route và parseDocKindParam; selectedTaskId trả null khi id không có trong dữ liệu trang đang hiển thị (từ T029 chế độ configured đọc công việc từ API nên id thật từ DB mở được drawer; không notFound()); TASK_QUERY_PARAM **nhập lại** từ modules/search/services/search-entries.ts (nơi dựng href /tasks?task=<id>) và re-export, một nguồn duy nhất quyết tên tham số. tasks-view.tsx đọc tham số đó để mở drawer chi tiết khi hộp thoại tìm kiếm Ctrl+K chọn một công việc, và khi đóng drawer thì **xoá ?task= khỏi URL** (searchWithout + internalLocation của shared/utils/google/drive-notice.ts, cùng guard đường dẫn nội bộ với ?drive=) — để tham số lại thì chọn đúng công việc đó lần nữa từ hộp thoại sẽ không mở lại được; `?task=` **không** nằm trong key của TasksBoard, nếu không mỗi lần mở drawer là remount mất bộ lọc. T030: task-calendar-section.tsx công tắc "Đẩy hạn chót lên Google Calendar" trong drawer (Suspense riêng vì useViewer; không lạc quan, khoá khi đang gửi; 403 calendar_events_not_connected → router.refresh()) + form connectGoogleCalendarEvents khi chưa cấp quyền; task-calendar-state.ts taskCalendarControl → connect / no_due / pending / ready, khoá "chưa có hạn chót" chỉ ở configured. T033: task-files-section.tsx phần "Tài liệu liên kết" của drawer ở configured (Suspense riêng, key theo id công việc): danh sách file đã gắn mở tab mới, nút X bỏ gắn, ô chọn file Drive của không gian (useDriveFiles, bỏ file đã gắn theo driveTargetId ở shared/utils/google/drive-files.ts), nút "Chọn từ Google Drive" (Picker → POST /api/tasks/[id]/files, không tạo lối tắt), lời mời kết nối Drive khi chưa cấp quyền (vẫn xem / bỏ gắn được); task-files-api.ts gọi GET / POST / DELETE /api/tasks/[id]/files (T066: hạn chờ 15 s / 20 s / 20 s; GET quá hạn không thử lại — `shouldRetryApiQuery` — mà hiện khối lỗi + Thử lại, lỗi mạng / 5xx vẫn thử lại 1 lần); task-files-state.ts trạng thái + câu lỗi theo mã; task-files-query.ts khoá ["task-files", id]; use-task-files.ts useTaskFiles / usePickTaskFile — xong (cả khi lỗi) huỷ GET đang chạy rồi invalidate khoá task-files (T066) + workspaceKeysToInvalidate("task-files"), 403 drive_not_connected → router.refresh(). Demo vẫn dùng LinkedFiles cũ (capabilities.taskFileLinks = true)

### modules/spaces

- **`modules/spaces/services/server/spaces.ts`** — Truy vấn không gian, luôn lọc theo userId
- **`modules/spaces/services/space-record.ts`** — Bản ghi DB → Space phía client

### modules/projects

- **`modules/projects/services/server/projects.ts`** — Truy vấn dự án: lọc userId, kiểm không gian thuộc user, trùng tên không phân biệt hoa thường; tạo dự án + activity project_created trong một transaction

### modules/docs

- **`modules/docs/services/server/files/drive-files.ts`** — listFiles: file Drive trong thư mục không gian / dự án của user (lọc userId, chia khối parents, lọc trong bộ nhớ cho Tài liệu gần đây) · createFile: tạo Doc/Sheet/Slide trong thư mục dự án / không gian, tạo bù thư mục khi còn null · attachFile: gắn file Drive có sẵn bằng lối tắt trong thư mục đó (T018) · T035: listFiles có phạm vi đặt targetMissing cho lối tắt mất file gốc (import động google/drive-shortcut-targets) · unlinkFile: bỏ gắn lối tắt nằm trong thư mục không gian / dự án của user (lọc userId)
- **`modules/docs/services/server/shortcuts/drive-shortcuts.ts`** — attachDriveShortcut: đọc file đích, kiểm đã gắn, tạo lối tắt Drive (appProperties taskeoTargetKind); hạn 10 s, không ném (T018) · unlinkDriveShortcut: kiểm là lối tắt trong thư mục được phép rồi files.update trashed: true (T035)
- **`modules/docs/services/server/shortcuts/drive-shortcut-targets.ts`** — checkShortcutTargets: files.get id,trashed cho id đích của nhiều lối tắt, tối đa 5 song song, hạn 5 s → ok / missing / unknown, log một dòng tóm tắt, không ném (T035)
- **`modules/docs/services/server/shortcuts/drive-target.ts`** — checkTarget (tách từ drive-shortcuts.ts ở T028, dùng chung): đọc file đích, 404 / 403 quyền → invalid_target, 403 rate limit → lỗi · resolveDriveTarget: kiểm drive.file trước khi nạp googleapis, id lối tắt → id file đích (hai files.get trong một hạn 10 s), log an toàn kèm step get / target, không ném (T028)
- **`modules/docs/services/server/picker-token.ts`** — getPickerAccessToken: access token cho Google Picker trên trình duyệt, kiểm drive.file trước, luôn refresh nên không trả token đã bị thu hồi (T059), không log token (T018)
- **`modules/shell/services/revoked-grant.ts`**, **`modules/shell/components/revoked-grant-notice.tsx`** — revokedGrantKind (403 + drive/calendar_not_connected, chỉ khi phiên báo đã kết nối), forgetDisconnected, và toast một lần mỗi loại khi query cache báo quyền Google bị thu hồi; Picker lấy token qua `fetchQuery` (key riêng, `gcTime: 0`, xoá khỏi cache ngay) nên 403 của Picker cũng đi qua đây (T059, T060). Chuỗi toast ở `shared/constants/labels.ts`
- **`shared/components/ui/replace-route.tsx`** — ReplaceRoute: router.replace khi trang chi tiết mất thực thể đang xoá (T059 · R26 của T029)
- **`shared/hooks/use-delete-redirect.ts`**, **`shared/utils/delete-redirect.ts`** — useDeleteRedirect(target, exists): cờ "đang xoá" dùng chung cho trang không gian / dự án (idle / deleting / failed; quyết định điều hướng chỉ theo `exists` hiện hành, không timer: DELETE lỗi mà thực thể đã mất → điều hướng; giữ đích tới khi người dùng xoá lại, nên sau một lần xoá lỗi mà thực thể còn, nếu nó bị xoá ở tab khác thì trang điều hướng thay vì 404) (T060)
- **`shared/utils/concurrency.ts`** — mapWithConcurrency: chạy song song có giới hạn, giữ thứ tự, hỗ trợ abort (T060)
- **`core/http/rate-limit.ts`** — createSlidingWindowLimiter: bộ đếm cửa sổ trượt trong bộ nhớ theo khoá (đuổi O(1) theo thứ tự chèn khi đầy `maxKeys`); dùng cho picker-token (10/phút) và `/api/files/counts` (30/phút), **theo từng instance** (không chia sẻ giữa các instance serverless) (T060)
- **`app/api/files/counts/`**, **`modules/docs/services/server/files/drive-file-counts.ts`** — số tài liệu theo không gian / dự án cho cả app trong một request, không kiểm file đích của lối tắt (T060)
- **`modules/docs/services/server/drive-storage.ts`** — getDriveStorageQuota: Drive `about.get` (`fields=storageQuota`), cùng khuôn kiểm scope / hạn 10 s / log an toàn như drive-files.ts
- **`modules/docs/services/server/files/google-drive-files.ts`** — listDriveFiles: files.list song song theo từng q · createDriveFile: files.create file Google trống trong một thư mục; cả hai kiểm scope trước, hạn tổng 10 s, log an toàn
- **`modules/docs/services/storage/drive-storage.ts`** — parseStorageQuota (int64 dạng chuỗi → byte), storagePercent, storageLevel (75 % / 90 %), formatBytes / formatStorageUsage kiểu vi-VN
- **Giao diện** (`views/`, `components/`, `hooks/`, `services/`) — drive-files-api.ts gọi /api/files, use-drive-files.ts hook TanStack Query, drive-files-state.ts chọn trạng thái demo / connect / loading / error / empty / list, drive-files-states.tsx lời mời kết nối Drive / khung chờ / khối lỗi; T034: scoped-drive-files-state.ts (DriveFileScope, scopedDriveFilesParams → { spaceId | projectId, limit: 100 }, scopedFileSubtitle; T060: countLabel / scopedCountLabel → số / "N+" / "–" cho số đếm từ /api/files/counts) + scoped-drive-files.tsx (ScopedDriveFiles: danh sách 6 trạng thái + nút Tạo / Gắn, layout panel | aside, không tự vẽ card) (T035: dòng lối tắt có nút "Bỏ gắn" cạnh dòng — use-unlink-drive-file.ts useMutation gọi DELETE /api/files/[id], khoá theo từng id, xong / 404 await invalidateDriveFileLists (T037: cả ["search","files"]); unlink-drive-file-state.ts câu lỗi theo mã; file-row.tsx nhận action đặt ngoài <a> và nhãn "File gốc đã bị xoá" khi targetMissing) + scoped-doc-count.tsx (ScopedDocCount: demo → số store, configured → số từ `GET /api/files/counts` qua drive-file-counts-api.ts, `select` theo không gian / dự án) dùng ở spaces/space-detail.tsx (tab Tài liệu, badge, thẻ thống kê) và projects/project-detail.tsx (khối Tài liệu dự án, badge, header) — mỗi chỗ rẽ demo / configured trong <Suspense> riêng vì useViewer(); số đếm dùng khoá `[...DRIVE_FILES_QUERY_KEY, "counts"]` (dưới cùng tiền tố nên cùng được invalidate sau khi tạo / gắn / xoá); useDriveFileList trả thêm total (trước khi lọc tìm kiếm); attach-drive-button.tsx + attach-entry.ts nút "Gắn file từ Drive": demo mở hộp thoại dán liên kết, configured mở hộp thoại Picker; docs-params.ts parseDocKindParam / docsPageTitle / DOCS_LIBRARY_TITLE — parser `?type=` và tiêu đề trang, hàm thuần có test, dùng chung cho server (generateMetadata ở app/(workspace)/docs/page.tsx đọc searchParams ra string | string[]) và client (docs-view.tsx đọc useSearchParams().getAll) để <title> không lệch <h1>, nên không "use client" cũng không server-only **T130**: số đếm cũng được làm mới sau khi tạo không gian / dự án.

### modules/calendar

- **`modules/calendar/services/server/calendar-events.ts`** — getTodayCalendarEvents (một ngày, maxResults 20) và getCalendarEventsInRange (một khoảng bất kỳ, maxResults 250/trang, theo nextPageToken tối đa 8 trang + cờ truncated, T021/T038) — cùng đi qua readCalendarEvents: Calendar `events.list` lịch `primary` (singleEvents + orderBy=startTime), kiểm scope `calendar.readonly` trước khi nạp googleapis, hạn 10 s, log an toàn, không bao giờ ném; chỉ trang đầu (lịch quá dày mất các ngày cuối cửa sổ); chỉ `import type` từ googleapis
- **`modules/calendar/services/calendar-grid.ts`** — calendarCells (ô ngày + inCurrentMonth + isToday), eventsByDay (sự kiện nhiều ngày xuất hiện ở mọi ô nó phủ trong cửa sổ, sự kiện có giờ kéo nhiều ngày vào mỗi ô bằng bản sao theo eventOnDay; thứ tự toàn phần theo compareDayEvents: cả ngày (theo title) > kết thúc trong ngày (theo giờ kết thúc) > giờ bắt đầu, hoà thì title > id), CELL_EVENT_LIMIT = 3 + hiddenCount, EMPTY_DAY_EVENTS (Map không có key cho ngày trống)
- **Giao diện** (`views/`, `components/`, `hooks/`, `services/`) — trang Lịch làm việc (T021) — calendar-params.ts parseCalendarViewParam / parseCalendarDateParam / calendarPageTitle / calendarHref (hàm thuần có test, dùng chung server + client như docs-params.ts; calendarPageTitle **không đọc đồng hồ** nên <title> không lệch <h1>), calendar-events-api.ts gọi /api/calendar/events, calendar-events-query.ts khoá ["calendar-range", { tz, from, to }] (không mang view), calendar-events-state.ts chọn trạng thái demo / connect / loading / error / empty / list, use-calendar-events.ts hai hook (useCalendarWindow đọc URL — ngoài Suspense; useCalendarEvents gọi useViewer — trong Suspense), calendar-toolbar.tsx Trước / Sau / Hôm nay + Tuần ⇄ Tháng toàn bằng <Link>, calendar-states.tsx khung chờ / khối lỗi / lời mời / dòng cửa sổ trống, event-chip.tsx + day-cell.tsx + week-grid.tsx + month-grid.tsx lưới thuần trình bày, calendar-view.tsx Từ T087: cách xem theo ngày (`?view=day`, `day-view.tsx` liệt kê mọi sự kiện, `DAY_VIEW_EVENT_LIMIT`), `+N` ở `day-cell.tsx` là liên kết tới cách xem theo ngày của ô đó, `event-chip.tsx` là liên kết tab mới tới Google Calendar khi có `htmlLink` (`safeCalendarLink` ở `shared/utils/dates/calendar-events.ts`).

### modules/search

- **`modules/search/services/named-options.ts`** — Parser namedOptionsFromBody cho GET /api/spaces + /api/projects của hộp thoại tìm kiếm (T065): { data: [{ id, name, description? }] } → NamedOption[] (kiểu ở shared/types), sai hình dạng → null; description thiếu / sai kiểu → ""
- **`modules/search/services/search-entries.ts`** — Dữ liệu nghiệp vụ → SearchEntry + đích nhảy tới (T023): TASK_QUERY_PARAM (nguồn duy nhất, modules/tasks/services/task-param.ts nhập lại), href encode id, searchEntriesFromWorkspace / searchEntriesFromApi. File chỉ mở được khi url là liên kết Drive https hợp lệ (isDriveUrl của validation.ts), ngược lại target "none" kèm lý do đọc được để hộp thoại notify. Kiểu SearchNamedRecord khai theo **cấu trúc** ở đây vì NamedOption thuộc modules/docs và phần thuần này không phụ thuộc module đó

### modules/legal

- **Giao diện** (`views/`, `components/`, `hooks/`, `services/`) — privacy-policy.tsx nội dung trang /privacy (T050), terms-of-service.tsx nội dung trang /terms (T061), legal-parts.tsx phần trình bày và email liên hệ dùng chung; server component tĩnh. Đổi scope / dữ liệu lưu / cách ngắt kết nối thì sửa hai trang (nếu bị ảnh hưởng) và ngày hiệu lực

### test

- **`test/setup-jsdom.ts`** — (T024) setupFiles của project `jsdom`: jest-dom, cleanup(), stub `scrollIntoView` khi jsdom chưa có
- **`test/render.tsx`** — (T024) renderInShell: QueryClientProvider ngoài → UIContext trong → Suspense, đúng thứ tự AppShell; đặt được isDemo / driveConnected; trả spy notify / openCreate / openSearch / router
- **`test/task-drawer.tsx`** — dữ liệu mẫu, stub API và harness dùng chung của các file `task-*.hook.test.tsx` (nằm ở đây vì module không được import `@/test/render` ngoài file test)
- **`test/next-navigation.ts`** — (T024) factory mock `next/navigation` (useRouter() thật **ném** nếu không có AppRouterContext); `vi.mock` phải khai ở **từng file test**, không ở setupFiles
- **`test/jsdom-env.test.tsx`** — (T024) test khói của project `jsdom`: chạy đúng môi trường, matcher jest-dom, cleanup(), stub `scrollIntoView` / `fetch`
- **`test/time-zone-pin.test.ts`**, **`test/time-zone-pin.dom.test.tsx`** — (T064) giữ việc `vitest.config.mts` ghim `TZ=Asia/Tokyo` ở cả hai project (xem [07](07-workflow.md#hai-tầng-test-từ-t024))
- **`test/server-only-stub.ts`** — Có **từ trước T024**: stub rỗng mà `vitest.config.mts` alias gói `server-only` về, để test node import được file trong `server/`

### scripts

- **`check-migrations.mjs`** — `npm run db:check`: kiểm mọi prisma/migrations/*/migration.sql (thêm trước, xoá sau), không chạm DB; thoát 1 khi có câu lệnh bị chặn — docs/03-database.md
- **`vercel-build.mjs`** — Build Command của Vercel (vercel.json): production thì kiểm migration → prisma migrate deploy → next build, còn lại chỉ next build (T049)
- **`rotate-token-key.mjs`** — Mã hoá lại token Google bằng khoá mới khi đổi TOKEN_ENCRYPTION_KEY (dry-run mặc định, `--apply --expect-host=<host>` để ghi; thoát mã 2 khi còn việc, 1 khi lỗi cấu hình / kết nối; được chạy trên production) — docs/08-deploy.md mục 8
