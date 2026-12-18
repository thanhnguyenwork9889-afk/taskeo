# T066 · Hạn chờ (timeout) thống nhất

| | |
|---|---|
| Nhánh | `fix/T066-unified-timeouts` |
| Tạo từ | `develop` @ `12b7f00` |
| Trạng thái | done |
| Ngày tạo | 2026-12-17 |

Nguồn: sheet nhiệm vụ, dòng **T80** "Hạn chờ (timeout) thống nhất: hạn tổng phía server, fetch phía client, request ghi; truyền request.signal xuống lời gọi Google" (gộp ghi chú T32, T38, T41, T59).

## 1. Docs – yêu cầu

**Mục tiêu:** không request nào của app được treo vô hạn hoặc chạy không giới hạn: trình duyệt luôn có hạn chờ và thoát khỏi
trạng thái "đang tải / đang lưu"; server có hạn tổng cho phần gọi Google của mỗi request; người dùng bỏ request đọc thì
server huỷ luôn lời gọi Google đang chạy.

**Hiện trạng (khảo sát 2026-12-17):**
- Server: mỗi bước gọi Google đã có hạn riêng qua `runWithDeadline` (`src/core/google/deadline.ts`), nhưng một request nhiều
  bước (ví dụ `POST /api/files`: tạo bù thư mục rồi tạo file) cộng dồn các hạn, không có hạn tổng chung.
- Server: không route nào truyền `request.signal` xuống.
- Client: chỉ tạo / gắn tài liệu, Picker token và file của công việc có hạn chờ (`AbortSignal.timeout`, T017 / T018 / T042).
  `requestJson` (`src/core/http/api-envelope.ts`), các `fetch` đọc còn lại (lịch, thẻ Hoạt động, Drive, tìm kiếm, workspace)
  và `sendWorkspaceRequest` (request ghi) không có.

**Phạm vi:**
- Hạn chờ phía client mặc định cho mọi `fetch` tới API của app (đọc và ghi), đặt ở một chỗ; hằng số có tên, nơi cần hạn khác
  ghi đè.
- Request ghi quá hạn: báo câu tiếng Việt nói rõ thay đổi **có thể đã được lưu**, đồng bộ lại với server, không kẹt hàng đợi
  ghi (R28 của T029).
- Request đọc quá hạn: hiện khối lỗi + "Thử lại", không tự thử lại (như T042).
- Hạn tổng phía server cho phần gọi Google của mỗi API route; hạn phía client luôn lớn hơn hạn tổng phía server tương ứng.
- `request.signal` của route **đọc** (GET) được truyền xuống lời gọi Google.

**Ngoài phạm vi:**
- Request **ghi** không bị huỷ theo `request.signal`: huỷ giữa chừng có thể để Drive / Lịch lệch với DB. Chúng chỉ chịu hạn
  tổng phía server.
- Rate limit, cache (dòng sheet T73).
- Thứ tự ghi khi DB rất chậm: bỏ theo người dùng (2026-12-18): chỉ xảy ra khi DB treo quá 30 s; chặn được thì phải đặt
  `statement_timeout` trên Neon, ảnh hưởng mọi truy vấn kể cả migration.
- Hạn chờ của Auth.js, Sentry, Picker script (đã có hoặc do thư viện quản).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Mọi `fetch` từ client tới `/api/*` có hạn chờ; có test chứng minh request treo kết thúc bằng lỗi quá hạn cho từng lớp gọi.
- [x] Signal của TanStack Query vẫn huỷ được request (lỗi abort gốc, không biến thành lỗi quá hạn).
- [x] Request đọc quá hạn không được tự thử lại; giao diện hiện lỗi + "Thử lại".
- [x] Request ghi quá hạn hiện câu "có thể đã được lưu", tải lại dữ liệu từ server và write tiếp theo của cùng thực thể chạy được.
- [x] Mỗi API route gọi Google có hạn tổng; một request nhiều bước Google không vượt hạn đó (có test).
- [x] Route GET có gọi Google: abort `request.signal` thì signal của lời gọi Google bị abort và không có lời gọi mới.
- [x] Route ghi: abort `request.signal` không huỷ lời gọi Google (có test).
- [x] Có test kiểm hạn phía client lớn hơn hạn tổng phía server của route tương ứng.
- [x] Tạo / gắn / bỏ gắn file quá hạn thì danh sách file được tải lại; Ctrl+K báo quá hạn đúng câu, không báo "sai định dạng".
- [x] `typecheck`, `lint`, `test`, `build` xanh.

**Tài liệu bị ảnh hưởng:** 02 Google · 04 kiến trúc · 06 API

## 2. Kế hoạch từng phần

### Thiết kế chung

**Server — một helper cho hạn tổng, dùng `AsyncLocalStorage`, ở `src/core/google/deadline.ts`:**
- `withGoogleDeadline(totalMs, signal | undefined, run)` đặt hạn tổng của request; lồng nhau thì lấy hạn sớm hơn và gộp signal.
  `remainingGoogleDeadlineMs()` trả phần còn lại.
- `runWithDeadline` (mọi lời gọi Google đã đi qua) tự đọc: hạn bước = `min(hạn bước, phần còn lại)`; hết hạn tổng hoặc signal cha
  đã abort thì trả `{ ok: false }` mà không gọi `work`; signal cha abort → `controller.abort(RequestAbortedError)`. Ngoài
  `withGoogleDeadline` giữ hành vi cũ.
- Route GET truyền `request.signal`; route ghi truyền `undefined`.
- Cập nhật sau review: `PATCH` / `DELETE` công việc và không gian, `PATCH` dự án không bọc cả service mà truyền `googlePhase`
  (hạn chỉ tính quanh phần Google, sau phần DB). Lời gọi xoá bù và đồng bộ lại sự kiện lịch chạy ngoài hạn tổng (4 s). Tạo /
  gắn file không gọi `files.create` khi còn dưới 3 s (gắn file tính cả hạn riêng 10 s của bước gắn). Workspace tải lại lần hai sau 10 s khi ghi quá hạn (`delayed-runs.ts`).
- Chọn ALS để không phải luồn `signal` qua khoảng 15 service và các object `deps`. `deadline.ts` chỉ import `server-only` và
  `node:async_hooks` nên route import tĩnh được, chế độ demo không khởi tạo Prisma.

**Client — một helper `withRequestTimeout(run, { timeoutMs, signal, message })` trong `src/core/http/api-envelope.ts`:**
- `setTimeout` + `AbortController` (fake timers giả được), gộp signal ngoài bằng `withEitherSignal`; bọc cả `fetch` và đọc body.
- Hết hạn → `ApiEnvelopeError(message, 0, "timeout")`; signal ngoài abort trước → lỗi abort gốc.
- `requestJson` dùng helper: mặc định theo method (GET = hạn đọc, khác = hạn ghi), có `timeoutMs` ghi đè.
- Thêm `isApiTimeoutError`; mọi predicate `retry` trả `false` với lỗi này.

### Hằng số (`src/shared/constants/timeouts.ts`)

| Hằng số | Giá trị |
|---|---|
| `API_READ_TIMEOUT_MS` | 15 000 |
| `API_WRITE_TIMEOUT_MS` (ghi chỉ chạm DB, ngoài workspace) | 20 000 |
| `WORKSPACE_WRITE_TIMEOUT_MS` (qua `sendWorkspaceRequest`) | 30 000 |
| `CLIENT_TIMEOUT_MARGIN_MS` | 10 000 |
| `API_TIMEOUT_CODE` | `"timeout"` |
| `API_READ_TIMEOUT_MESSAGE` | "Máy chủ phản hồi quá lâu" |
| `API_WRITE_TIMEOUT_MESSAGE` | "Máy chủ phản hồi quá lâu. Thay đổi có thể đã được lưu — dữ liệu đang được tải lại từ máy chủ." |

### Hạn theo route (server = phần Google)

| Route | Server | Client | Ghi chú |
|---|---|---|---|
| GET /api/files | 18 s | 28 s | list 10 s + kiểm đích 5 s + chỗ cho DB (R9, trước là 15 / 25); cả tìm kiếm Ctrl+K |
| POST /api/files | 25 s | 40 s (cũ 60) | ca xấu cũ ≈ 50 s |
| POST /api/files/attach | 25 s | 40 s (cũ 60) | |
| DELETE /api/files/[id] | 10 s | 20 s | |
| GET /api/files/counts · GET /api/drive/storage | 10 s | 20 s | |
| GET /api/drive/picker-token | 10 s | 20 s (cũ 15) | |
| GET /api/calendar/events · /today | 10 s | 20 s | |
| POST /api/tasks/[id]/files | 10 s | 20 s (cũ 45) | |
| PUT /api/tasks/[id]/calendar | 15 s | 30 s | ca xấu cũ 24 s, nay bị kẹp |
| DELETE /api/tasks/[id]/calendar | 10 s | 30 s | |
| PATCH · DELETE /api/tasks/[id] | 5 s | 30 s | đồng bộ 4 s |
| POST /api/spaces · PATCH /api/spaces/[id] | 10 s | 30 s | |
| DELETE /api/spaces/[id] | 18 s | 30 s | detach 10 s + xoá lịch hàng loạt 8 s |
| POST /api/spaces/[id]/projects | 20 s | 30 s | ca xấu cũ 30 s |
| PATCH /api/projects/[id] | 10 s | 30 s | |
| DELETE /api/projects/[id] | — | 30 s | dọn Drive chạy sau response (`after()`) |
| GET/DELETE /api/tasks/[id]/files; GET spaces/projects/tasks/activities | — | 15 s đọc / 20 s ghi | không gọi Google |

### Các phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Hằng số; `GOOGLE_ROUTE_DEADLINE_MS` và `GOOGLE_ROUTE_CLIENT_TIMEOUT_MS` cùng bộ khoá dạng `"POST /api/files"` | `src/shared/constants/timeouts.ts` (+ `.test.ts`) | `feature-builder` | Hai bảng cùng khoá; client ≥ server + lề; route ghi workspace client = 30 s, server ≤ 20 s (TC8) |
| P2 | `withGoogleDeadline`, `remainingGoogleDeadlineMs`, `RequestAbortedError`; `keepAliveAfterResponse` chạy task ngoài ngữ cảnh hạn (`storage.exit`); `classifyDriveError` thêm loại `aborted` + `isRequestAbortedError`; chú thích `getGoogleAuth` (refresh không nhận signal) | `src/core/google/{deadline,after-response,drive-errors}.ts` (+ test), `client.ts` (chú thích) | `google-integrator` | Fake timers: 3 bước 10 s treo trong hạn 1 s → xong ở 1 s, bước sau không gọi `work` (TC5); abort signal cha → `work` bị abort, không có lời gọi mới (TC6); `undefined` → không bị abort (TC7); lồng hạn; không ALS → cũ; task `after()` không bị hạn request cắt |
| P3 | `deleteEventsInChunks` lấy `min(ngân sách, phần còn lại)` (lô bỏ = `skipped`); service đọc không log khi request bị abort; sửa chú thích "≈ 50 s" | `src/modules/tasks/services/server/task-calendar.ts`, `src/modules/docs/services/server/{google-drive-files,drive-shortcut-targets,drive-files,drive-file-counts,drive-storage,picker-token}.ts`, `src/modules/calendar/services/server/calendar-events.ts` (+ test) | `api-builder` | `createFile` treo → `drive_error` đúng 25 s, không gọi tạo file sau hạn; xoá không gian còn 3 s → `skipped`; abort → không `console.error` |
| P4a | Route GET có Google bọc `withGoogleDeadline(…, request.signal)`; thêm tham số `request` cho counts / storage / picker-token; `POST /api/files` (chung file) truyền `undefined` | `src/app/api/{files,files/counts,drive/storage,drive/picker-token,calendar/events,calendar/today}/route.ts` (+ test) | `api-builder` | Hạn đo được = bảng (TC5); abort `Request` → signal bị abort, bước sau không chạy (TC6); POST không bị abort (TC7); treo → 502 |
| P4b | Route ghi có Google bọc với signal `undefined`; `projects/[id]` DELETE chỉ chú thích | `src/app/api/{files/attach,files/[id],tasks/[id]/files,tasks/[id]/calendar,tasks/[id],spaces,spaces/[id],spaces/[id]/projects,projects/[id]}/route.ts` (+ test) | `api-builder` | Hạn = bảng (TC5); abort `request.signal` không huỷ Google (TC7) |
| P5 | `withRequestTimeout`, `API_TIMEOUT_CODE`, hai câu, `isApiTimeoutError`; `requestJson` hạn theo method; `shouldRetryApiQuery` không thử lại khi quá hạn | `src/core/http/api-envelope.ts` (+ `.test.ts` mới), `abort-signal.ts` nếu cần | `feature-builder` | treo → status 0 code `timeout` đúng 15 / 20 s, kể cả treo ở đọc body; abort ngoài → lỗi gốc; câu đọc / ghi; timer được dọn (TC1–3) |
| P6a | Module docs: thay hạn riêng bằng `timeoutMs` từ bảng; list / unlink / storage / counts dùng helper; predicate chặn quá hạn; **quá hạn khi tạo / gắn / bỏ gắn thì tải lại danh sách file**; câu bỏ gắn "File có thể đã được bỏ gắn…" | `src/modules/docs/services/{create-doc-api,attach-doc-api,drive-files-api,drive-storage-api,drive-file-counts-api,unlink-drive-file-state}.ts`, `hooks/{use-create-doc-submit,use-attach-doc}.ts` (+ test) | `feature-builder` | treo → quá hạn đúng bảng; abort → lỗi gốc; không retry; hook: câu "có thể đã…" + invalidate (TC1–4) |
| P6b | Module tasks: dùng `requestJson` + `timeoutMs`, bỏ `fetchWithTimeout` cục bộ, retry dùng `shouldRetryApiQuery`, câu bỏ gắn mới | `src/modules/tasks/services/{task-files-api,task-files-query,task-files-state}.ts` (+ test) | `feature-builder` | quá hạn / abort từng lời gọi; GET không retry (TC1–4); sửa test ghim 10 / 45 / 15 s |
| P7 | Calendar, dashboard, search dùng helper + predicate; `searchErrorInfo` thêm nhánh quá hạn (hiện báo nhầm "sai định dạng") | `src/modules/calendar/services/{calendar-events-api,calendar-events-state}.ts`, `dashboard/services/{today-calendar-api,activity-card-api}.ts`, `search/services/{search-api,search-state}.ts` (+ test) | `feature-builder` | treo / abort; predicate false; khối lỗi có "Thử lại"; `.test.tsx` lưới lịch: fetch gọi 1 lần (TC1–3) |
| P8 | Workspace: GET mặc định 15 s; `sendWorkspaceRequest` (cả nhánh 204) hạn 30 s + câu ghi | `src/modules/workspace/store/workspace-api.ts` (+ test), `workspace-api-provider.test.tsx`, `in-flight-writes.test.ts`; provider chỉ khi cần | `api-builder` | PATCH treo 30 s → toast "có thể đã được lưu", invalidate, PATCH sau cùng id được gửi (TC4) |
| P9 | Tài liệu (hai helper, ALS, bảng hạn, giới hạn Prisma / refresh / `after()`, ngoại lệ badge) + 4 lệnh | `docs/04-architecture.md`, `docs/06-api.md`, file này | tự làm | TC9 |
| P10 | Việc còn lại: ô "Thêm nhanh" giữ dòng lỗi (role="alert") khi ghi quá hạn (`useQuickAdd` dùng chung); xoá `isTimeoutSignal` không còn nơi gọi; nới `waitFor` lần đầu của test thẻ không gian | `src/modules/workspace/hooks/use-quick-add.ts`, `my-tasks-card.tsx`, `project-tasks.tsx`, `abort-signal.ts`, `spaces-card.hook.test.tsx`, `src/test/expire-at-once.ts` | tự làm | quá hạn → dòng lỗi giữ tới khi sửa ô; 403 không hiện |

Thứ tự: (P1, P2) → (P3, P4a, P4b, P5) → (P6a, P6b, P7, P8) → P9. P3 / P4 cần P2; P4 / P5 cần P1; P6–P8 cần P5.

Rủi ro / phụ thuộc:
- **Prisma không huỷ được.** Hạn tổng chỉ chặn phần Google (thời gian DB giữa các bước trong hạn vẫn trừ vào đồng hồ; các route
  dùng `googlePhase` không tính phần DB trước đó). DB treo thì client báo quá hạn.
- **Refresh token không nhận signal** (google-auth-library), kể cả `getAccessToken()` của picker-token: route trả ngay, request
  refresh có thể còn chạy nền (10 s mỗi lần thử). Tiêu chí abort của picker-token chỉ kiểm được ở mức signal của `runWithDeadline`.
- **`after()` kế thừa ngữ cảnh ALS** → P2 bắt buộc thoát ngữ cảnh, có test.
- **Request ghi vẫn có thể bị cắt ở hạn tổng**, lời gọi đang bay có thể vẫn xong phía Google (rủi ro đã có từ T036). POST tạo /
  gắn file nay trả 502 ở 25 s thay vì ≈ 50 s.
- **`request.signal`:** docs Next không nói, nhưng code (`next-request.js`) abort khi socket đóng sớm; nền tảng không truyền thì
  vô hại. Không cần `maxDuration`.
- Test đang ghim 60 / 45 / 15 / 10 s (T017, T018, T042) phải sửa trong P6a / P6b.
- **Ngoại lệ tiêu chí "khối lỗi + Thử lại":** badge đếm tài liệu (`scoped-doc-count.tsx`) giữ "–" khi lỗi, chỉ tắt tự thử lại —
  người dùng duyệt 2026-12-17.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-17), gồm ngoại lệ badge đếm tài liệu giữ "–"

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `ce1a70d` | timeouts.test.ts | ✅ | ✅ | ✅ | ✅ |
| P2 | `c335dd9` | deadline / after-response / drive-errors; đột biến 15 chỗ, thêm 1 ca cho chỗ còn xanh và 1 ca "lý do đến trước thắng" (đỏ khi phá) | ✅ | ✅ | ✅ 5691 | ✅ |
| P3 | `96e1fa5` | 11 ca server + `drive-files.deadline.test.ts`; đột biến đỏ | ✅ | ✅ | ✅ 5779 | ✅ |
| P4a | `309baa3` | 14 ca route đọc; đột biến đỏ | ✅ | ✅ | ✅ 5779 | ✅ |
| P4b | `357f70f` | `google-write-routes.test.ts` 26 ca; đột biến đỏ | ✅ | ✅ | ✅ 5779 | ✅ |
| P5 | `4316e9b` | `api-envelope.test.ts` 26 ca; sửa 10 ca đòi đúng object signal | ✅ | ✅ | ✅ 5779 | ✅ |
| P6a | `26f1834` | `client-timeouts.test.ts` + ca hook / state; đột biến 19 chỗ đỏ | ✅ | ✅ | ✅ 5842 | ✅ |
| P6b | `7ec7b60` | quá hạn / abort từng lời gọi, tải lại danh sách; đột biến 10 chỗ đỏ (thêm `use-task-files.ts`: huỷ GET đang chạy trước khi tải lại) | ✅ | ✅ | ✅ 5842 | ✅ |
| P7 | `477300f` | treo / abort / predicate / khối lỗi; `calendar-view.test.tsx`; đột biến 6 chỗ đỏ | ✅ | ✅ | ✅ 5842 | ✅ |
| P8 | `de8dd2d` | `workspace-provider-timeout.hook.test.tsx`, `action-error.test.ts` (quá hạn giữ lỗi trong hộp thoại); đột biến đỏ | ✅ | ✅ | ✅ 5842 | ✅ |
| P10 | `4138695` | 4 ca quick-add (3 đỏ trước khi sửa; đột biến 4 chỗ đỏ). `spaces-card`: 15 lần chạy riêng xanh (~380 ms); chèn trễ 2 s vào số đếm → đỏ với 1 s mặc định, xanh với 4 s (chỉ chậm, không phải race) | ✅ | ✅ | ✅ 5841 | ✅ |

## 4. Review code

Reviewer đã chạy: `layer-reviewer`, `typescript-reviewer`, `security-reviewer`

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | HIGH | `api/tasks/[id]/route.ts:113`, `api/spaces/[id]/route.ts:92` | Hạn tổng tính cả thời gian DB trước khi gọi Google: DB chậm thì sự kiện lịch không được xoá và mồ côi vĩnh viễn | TypeScript, bảo mật, layer |
| R2 | MEDIUM | `modules/tasks/hooks/use-task-files.ts:153` | Lỗi mở Picker (token quá hạn / 502) báo "file có thể đã được gắn" dù chưa gửi gì | TypeScript, layer |
| R3 | LOW | `tasks/services/server/task-calendar.ts:230,299` | Xoá bù sau khi bật lịch có thể không còn thời gian và không log | bảo mật, TypeScript |
| R4 | LOW | `docs/services/server/drive-files.ts:297` | `files.create` có thể bắt đầu khi gần hết hạn, Google tạo xong nhưng trả 502 | bảo mật |
| R5 | LOW | `core/google/client.ts:131` | Lưu token sau refresh không được giữ sống sau response | bảo mật |
| R6 | LOW | `workspace/store/workspace-api-provider.tsx:144` | Ghi quá hạn: tải lại có thể chạy trước khi server commit; ghi cũ có thể đè ghi mới khi DB rất chậm | TypeScript, bảo mật |
| R7 | LOW | `docs/services/unlink-drive-file-state.ts:32` | Bỏ gắn nhận 502 (kết quả chưa rõ) không tải lại danh sách | layer |
| R8 | LOW | `docs/services/invalidate-drive-files.ts:9` | Tải lại sau tạo / gắn quá hạn có thể dùng lại GET gửi trước khi ghi | TypeScript |
| R9 | LOW | `shared/constants/timeouts.ts:22` | `GET /api/files`: 15 s vừa đúng list 10 s + kiểm đích 5 s, không còn chỗ cho DB | TypeScript |
| R10 | LOW | `docs/04-architecture.md:228` | Còn ghi "api-envelope không import gì" | layer |
| R11 | LOW | `docs/06-api.md:25` | `PUT …/calendar` còn ghi "quá 10 s" | layer |
| R12 | LOW | `docs/04-architecture.md:270` | Ghi chú `useQuickAdd` nằm trong mục `modules/docs` | layer |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: hạn chỉ bắt đầu ở phần Google (`googlePhase`); thêm `PATCH` công việc / không gian / dự án cùng lỗi | `7c3fbda` |
| R2 | đã sửa: `taskFileOpenErrorMessage` | `7c3fbda` |
| R3 | đã sửa: xoá bù chạy ngoài hạn tổng, có log "may be orphaned" | `7c3fbda` |
| R4 | đã sửa: dưới 3 s không gọi `files.create` | `7c3fbda` |
| R5 | đã sửa: lưu token qua `keepAliveAfterResponse` | `7c3fbda` |
| R6 | phần tải lại: đã sửa (tải lại lần hai sau 10 s). Phần thứ tự ghi khi DB rất chậm: bỏ theo người dùng (2026-12-18): giới hạn chỉ lộ khi DB treo quá 30 s | `7c3fbda` |
| R7 | đã sửa: bỏ gắn nhận 502 thì tải lại | `7c3fbda` |
| R8 | đã sửa: huỷ GET đang chạy trước khi invalidate | `7c3fbda` |
| R9 | đã sửa: 18 s / 28 s | `7c3fbda` |
| R10 | đã sửa (04) | `7c3fbda` |
| R11 | đã sửa (06) | `7c3fbda` |
| R12 | đã sửa: chuyển sang mục `modules/workspace` | `7c3fbda` |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 5871/5871 · build ✅.

## 6. Review lại

Vòng 1 (`typescript-reviewer`, `layer-reviewer` trên diff sửa): không CRITICAL / HIGH. Đã sửa hết ở `819e087`:
- LOW: `PUT …/calendar` để DB chậm ăn mất patch bù → chạy ngoài hạn tổng (4 s).
- LOW: gắn file không có ngưỡng 3 s trước `files.create` (cả hạn tổng và hạn riêng của bước gắn).
- LOW: bỏ gắn nhận 502 báo sai nguyên nhân → câu riêng.
- MEDIUM: mục 2 của file này lệch code; LOW: `docs/06-api.md` nói sai điểm bắt đầu hạn; mục 7 ghi "không còn việc dở"; thiếu test `taskFileOpenErrorMessage`.

Vòng 2 (`typescript-reviewer` trên diff vòng 1): code sạch; 1 LOW về tài liệu (con số tệ nhất của `PUT …/calendar` là 14 s, không phải 19 s) đã sửa. Phần thứ tự ghi của R6: người dùng chấp nhận giới hạn (2026-12-18).

## 7. Final

**Tóm tắt:** mọi `fetch` từ trình duyệt tới `/api/*` có hạn chờ (đọc 15 s, ghi 20–30 s, route gọi Google 20–40 s). Request
đọc quá hạn hiện lỗi + "Thử lại", không tự thử lại; request ghi quá hạn báo "có thể đã…" và tải lại dữ liệu. Server có hạn
tổng cho phần gọi Google (5–25 s); chỉ route GET huỷ lời gọi Google theo `request.signal`. Sửa kèm: Ctrl+K không còn báo
quá hạn thành "sai định dạng", lỗi mở Picker không còn nói file "có thể đã được gắn", token refresh được lưu cả sau response.
Review ba reviewer + hai vòng review lại; 5878 test. Chưa xem giao diện trên trình duyệt (kiểm bằng test tự động).

**Tiêu chí nghiệm thu:** đạt cả (đánh dấu ở mục 1); ngoại lệ đã duyệt: badge đếm tài liệu giữ "–", không có nút thử lại.

**Tài liệu đã cập nhật:** 02 Google, 04 kiến trúc, 06 API.

**Pull Request:** điền khi mở PR · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** dòng T80 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo)

**Còn việc dở:** không (luật `.claude/rules/no-deferred-work.md`); thứ tự ghi khi DB rất chậm: bỏ theo người dùng (2026-12-18).
