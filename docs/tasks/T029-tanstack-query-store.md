# T029 · Thay store demo bằng TanStack Query (đóng dòng T59)

| | |
|---|---|
| Nhánh | `feat/T029-tanstack-query-store` |
| Tạo từ | `develop` @ `7e173f1` |
| Trạng thái | done |
| Ngày tạo | 2026-12-02 |

Nguồn: sheet nhiệm vụ, dòng **T59** "Thay store demo bằng TanStack Query (giữ useWorkspace / updateWorkspace, giữ chế độ demo); đổi instantInsights về "warning"" (backlog B3).

## 1. Docs – yêu cầu

**Mục tiêu:** Ở chế độ `configured`, mọi màn hình đang đọc `useWorkspace()` (không gian, dự án, công việc, hoạt động) lấy dữ liệu thật từ API (`/api/spaces`, `/api/projects`, `/api/tasks`, `/api/activities`) qua TanStack Query, và mọi thao tác ghi (tạo / sửa / xoá không gian, dự án, công việc; đổi trạng thái, tick xong) gọi API tương ứng thay vì chỉ sửa localStorage. Chế độ `demo` giữ nguyên hành vi hiện tại (localStorage, dữ liệu mẫu).

Hiện trạng (develop @ `7e173f1`): `src/store/workspace-store.ts` là store `useSyncExternalStore` + localStorage cho mọi chế độ. 28 file trong `src/features` và `src/components/layout` đọc `useWorkspace()` / `useWorkspaceState()`; 16 chỗ ghi bằng `updateWorkspace(recipe)` với hàm thuần trong `domain/workspace-actions.ts`. API CRUD đã có từ T004–T006, T008 (Activity), nhưng giao diện chưa nối. Vì vậy ở `configured`, dữ liệu tạo trên giao diện không vào DB, và id thật từ DB (vd. qua Ctrl+K `?task=`) không mở được drawer.

**Phạm vi:**
- Lớp dữ liệu phía client: giữ tên `useWorkspace()` (đọc `WorkspaceState`) để các màn hình không đổi cách đọc; nguồn dữ liệu chọn theo chế độ (demo: store localStorage như cũ; configured: TanStack Query trên 4 route GET).
- Lớp ghi: mỗi thao tác ghi đang dùng `updateWorkspace(recipe)` có đường configured gọi đúng API (POST/PATCH/DELETE) rồi cập nhật / làm mới cache; demo vẫn chạy recipe trên store. Cách giữ chữ ký `updateWorkspace` (bọc theo chế độ hay thêm hook thao tác gọi chung) do bước 2 chọn, miễn mọi chỗ gọi đi qua một lớp duy nhất.
- Trạng thái tải / lỗi ở configured: AppShell (hoặc vùng dùng dữ liệu) hiện khung chờ khi chưa có dữ liệu, khối lỗi khi API lỗi (401 → theo luồng T026), không ném lỗi `useWorkspace phải được dùng…`.
- Thao tác ghi thất bại → thông báo lỗi bằng `notify` hiện có, dữ liệu trên màn hình trở lại đúng trạng thái server (không để lại bản lạc quan sai).
- Dùng lại khoá query đã có (`API_SPACES_QUERY_KEY`, `API_TASKS_QUERY_KEY`, `API_ACTIVITIES_QUERY_KEY`…) theo quy tắc ở docs 04: chỉ dùng chung khoá khi cùng `queryFn` và cùng lớp lỗi; ghi xong thì invalidate các khoá bị ảnh hưởng (kể cả thẻ Hoạt động T022, hộp thoại Ctrl+K T023).
- `next.config.ts`: `instantInsights.validationLevel` đổi về `"warning"`, sửa cảnh báo phát sinh nếu có (hoặc ghi lại lý do nếu chưa sửa được trong phạm vi).
- `docs/04-architecture.md`, `docs/06-api.md` (mục "việc còn thiếu"), ghi chú T59 trong `features/tasks/task-param.ts` / docs 04.

**Ngoài phạm vi:**
- UI drawer gắn / bỏ gắn file Drive vào công việc (để sau từ T028; có thể làm ngay sau T029).
- `files` của `WorkspaceState` ở configured: file Drive đã đi qua các hook riêng (`use-drive-files`, T015/T017/T018); ở configured `files` để rỗng hoặc giữ nguyên các đường đã có, không thêm API mới.
- Render dữ liệu phía server (RSC + Prisma trực tiếp), phân trang, đồng bộ thời gian thực giữa các tab ở configured.
- Thay đổi API route hay schema Prisma (trừ khi bước 2 phát hiện thiếu trường bắt buộc — khi đó ghi rõ ở mục 2).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Chế độ demo: mọi màn hình và thao tác chạy như trước (test hiện có xanh; localStorage `workspace-next:v1` vẫn được đọc / ghi; không request nào tới `/api/spaces|projects|tasks|activities`).
- [x] Configured: tải trang Tổng quan / Không gian / Dự án / Công việc hiển thị dữ liệu từ DB (kiểm trên `next dev` với tài khoản thật: không gian tạo qua API hiện ở sidebar và danh sách).
- [x] Configured: tạo, sửa, xoá không gian và dự án; tạo công việc (form tạo nhanh, thêm trong dự án, hộp thoại tạo mới), sửa trong drawer, đổi trạng thái (select, kanban), tick xong → mỗi thao tác gửi đúng request, dữ liệu còn sau khi tải lại trang.
- [x] Configured: thao tác ghi bị API từ chối (vd. 409 trùng tên dự án, 400) → hiện thông báo lỗi, màn hình khớp lại dữ liệu server.
- [x] Configured: khi đang tải có khung chờ, khi GET lỗi có khối lỗi; không còn lỗi ném từ `useWorkspace()` ở configured.
- [x] Configured: chọn công việc từ Ctrl+K mở được drawer của công việc thật (`?task=<id DB>`).
- [x] Sau khi ghi, thẻ Hoạt động (T022) và kết quả Ctrl+K (T023) phản ánh thay đổi (invalidate đúng khoá).
- [x] `next.config.ts` dùng `validationLevel: "warning"`; `npm run build` không có lỗi mới.
- [x] Có test: hàm thuần chọn nguồn / map lỗi / dựng request ở `.test.ts`; hook dữ liệu + ít nhất một luồng ghi thành công và một luồng ghi lỗi ở `.test.tsx`; typecheck / lint / test / build xanh.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc · 06 API (mục việc còn thiếu)

## 2. Kế hoạch từng phần

Lập bởi agent `Plan` (repo không có agent `planner`), 2026-12-02.

**Thiết kế:** hook `useWorkspaceActions()` có thao tác đặt tên (`createSpace`, `updateSpace`, `deleteSpace`, `createProject`, `updateProject`, `deleteProject`, `createTask`, `updateTask`, `setTaskStatus`, `toggleTaskDone`, `createDemoFile`), mỗi thao tác trả `Promise<{ ok: true, data } | { ok: false, message }>`. Context store `{ state, actions, capabilities }`; `useWorkspace()` giữ nguyên tên, đọc `state`. Hai provider: `DemoWorkspaceProvider` chạy recipe qua `updateWorkspace` (không import `useQuery`, không fetch) và `ApiWorkspaceProvider` (`useQueries` 4 route GET + mutation). Demo không bao giờ mount provider API.
Không bọc `updateWorkspace(recipe)` theo chế độ vì recipe là closure mờ: không suy ra request được, diff state trước/sau thì mong manh, và không trả Promise để dialog chờ lỗi 409. `updateWorkspace` vẫn còn, chỉ dùng trong provider demo và test.
Ghi lỗi → `onError(message)` (AppShell truyền `notify`) + invalidate để khớp lại server; 401 → `onUnauthorized` (về `/login`). Lạc quan chỉ cho `setTaskStatus` / `toggleTaskDone` (`cancelQueries` rồi `setQueryData`); thao tác khác chờ server rồi invalidate. Khoá riêng `["workspace", "spaces"|"projects"|"tasks"|"activities"]` (khác `queryFn` / lớp lỗi với `API_TASKS_QUERY_KEY`); ghi xong invalidate khoá workspace + `API_TASKS_QUERY_KEY`, `API_ACTIVITIES_QUERY_KEY` (T022), `["search"]` (T023), `API_SPACES_QUERY_KEY`.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Hàm thuần: `assembleWorkspaceState` (`files: []`), `workspaceSourceFor(viewer)` → `demo` / `api` / `signed-out`, dựng request từng thao tác (PATCH bỏ `addToCalendar`, `linkedFileIds`), `applyTaskStatus` dùng `completedAtFor`. Chuyển `taskReadSchema` sang `domain/validation.ts` | `src/domain/workspace-sync.ts`, `src/domain/validation.ts`, `src/features/dashboard/activity-card-api.ts` | feature-builder | `workspace-sync.test.ts` |
| P2 | Chuyển `API_TASKS_QUERY_KEY` / `API_ACTIVITIES_QUERY_KEY` vào `query-keys.ts` (activity-card-query re-export); thêm `WORKSPACE_QUERY_KEYS`, `workspaceKeysToInvalidate(kind)` | `src/components/layout/query-keys.ts`, `src/features/dashboard/activity-card-query.ts` | feature-builder | `query-keys.test.ts` (bổ sung) |
| P3 | Lớp API workspace: fetch 4 danh sách + mutation POST/PATCH/DELETE qua `requestJson` / `ApiEnvelopeError` / `shouldRetryApiQuery`; query options | `src/store/workspace-api.ts` | api-builder | `workspace-api.test.ts` (mock fetch: URL, method, body, 409 → `ApiEnvelopeError`, JSON hỏng) |
| P4 | Context + `useWorkspace` / `useWorkspaceActions`; `DemoWorkspaceProvider`; `ApiWorkspaceProvider` (loading / error / ready, lạc quan đổi trạng thái, onError, onUnauthorized, invalidate). Giữ `useWorkspaceState`, `updateWorkspace`, `useSessionStart` | `src/store/workspace-context.ts`, `src/store/workspace-store.ts`, `src/store/workspace-api-provider.tsx` | api-builder | `workspace-provider.hook.test.tsx`: demo không fetch + ghi localStorage; configured đủ 4 GET; POST thành công; PATCH 409 → onError + cache khớp server |
| P5 | AppShell: `QueryProvider` ra ngoài cùng → `UIContext` → `<Suspense fallback={ShellSkeleton}>` → `WorkspaceGate` (`use(viewerPromise)` chọn provider). Configured đang tải → khung chờ; GET lỗi → khối lỗi + "Thử lại"; 401 → `/login` | `src/components/layout/app-shell.tsx`, `src/test/render.tsx` | feature-builder | `app-shell.test.tsx`: configured tải / lỗi / 401; demo không gọi API |
| P6 | Chỗ ghi công việc → actions: `task-drawer` (ẩn công tắc lịch + liên kết file theo `capabilities`), `task-list-row`, `task-kanban`, `task-table`, `my-tasks-card`, `project-tasks`; sửa ghi chú T59 ở `task-param.ts` | `src/features/tasks/*`, `src/features/dashboard/my-tasks-card.tsx`, `src/features/projects/project-tasks.tsx` | feature-builder | `task-drawer.hook.test.tsx` hoặc `task-kanban.hook.test.tsx`: configured gửi PATCH đúng body |
| P7 | Chỗ ghi không gian / dự án / tạo mới: `space-edit` / `space-delete`, `project-edit` / `project-delete` / `project-detail`, `create-dialog` (chờ kết quả, chỉ đóng khi thành công, `router.push` sau). `attach-drive-dialog` dùng `createDemoFile` (chỉ demo). Grep: không còn `updateWorkspace` ngoài `store/` và test | `src/features/spaces/*`, `src/features/projects/*`, `src/components/layout/create-dialog.tsx` | feature-builder | `create-dialog.hook.test.tsx`: configured 409 → notify, dialog còn mở |
| P8 | `next.config.ts` `validationLevel: "warning"`; build, sửa cảnh báo hoặc ghi lý do (đọc docs instantInsights trong `node_modules/next/dist/docs` trước) | `next.config.ts`, `src/app/(app)/layout.tsx` | feature-builder | không (build) |
| P9 | Docs 04 (store / provider / khoá, gỡ ghi chú T59), 06 (việc còn thiếu: `addToCalendar` / `linkedFileIds` chưa có API, message activity tự do) | `docs/04-architecture.md`, `docs/06-api.md` | tự làm | không |

Ghi chú bước 3: script kiểm đột biến của agent P5/P6/P7 treo ở `cp -i` (alias) và để lại đột biến trong `workspace-gate.tsx`, `create-dialog.tsx`, `use-pending.ts`, `my-tasks-card.tsx`; đã dừng tiến trình, khôi phục từ HEAD / bản sao sạch, kiểm lại bằng grep + verifier. P7 đổi điều hướng: tạo không gian → `/spaces/<id>`, tạo dự án → `/projects/<id>`.

Thứ tự: P1, P2 song song → P3 → P4 → P5 → P6, P7 song song (khác file) → P8 → P9.

Rủi ro / phụ thuộc:
- Id do server sinh: không lạc quan khi tạo; thao tác trả bản ghi để `create-dialog` điều hướng.
- Lạc quan đổi trạng thái phải `cancelQueries` trước `setQueryData`; lỗi thì invalidate, không tự hoàn tác.
- Chỗ thiếu khớp API: `updateTaskInputSchema` không nhận `addToCalendar` / `linkedFileIds` → ở configured ẩn hai phần này trong drawer; server chỉ ghi Activity khi tạo việc / đổi trạng thái, message tự do ("Cập nhật mô tả") mất ở configured. Ghi vào docs 06, không sửa API trong T029.
- POST không gian / dự án có thể tạo thư mục Drive (~10 s): nút submit cần trạng thái đang gửi, chặn gửi hai lần.
- Xoá không gian cascade: invalidate cả 4 khoá.
- `store/` import `components/layout/api-envelope`: lint cho phép nhưng ngược tầng, ghi vào docs 04.
- Prerender: `use(viewerPromise)` treo khi prerender → vẫn ra ShellSkeleton; demo server snapshot `null` → skeleton.
- Test cũ dựa vào store toàn cục: `render.tsx` cần tuỳ chọn bọc `DemoWorkspaceProvider`. Đường lỗi dùng 409 / 401. Tránh bẫy trùng tên `.test.ts` / `.test.tsx`.
- `validationLevel: "warning"` có thể vẫn báo "dropped" vì trang render ở client → ghi lý do ở P8, không mở rộng phạm vi.
- Lệch chữ với dòng sheet "giữ updateWorkspace": các màn hình chuyển sang `useWorkspaceActions()`; `updateWorkspace` vẫn còn cho demo.

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-02) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `505affe` | `workspace-sync.test.ts` (27); `spaceReadSchema` / `projectReadSchema` / `taskReadSchema` export ở `validation.ts` | ✅ | ✅ | ✅ 3421 | ✅ |
| P2 | `86798d4` | `query-keys.test.ts` (21, bổ sung) | ✅ | ✅ | ✅ 3421 | ✅ |
| P3 | `ad0ecf6` | `store/workspace-api.test.ts` (28; đột biến: DELETE 204 qua `requestJson` → đỏ) | ✅ | ✅ | ✅ 3449 | ✅ |
| P4 | `36f8bd4` | `store/workspace-provider.hook.test.tsx` (12; đột biến: bỏ `setQueryData` → ca 10 đỏ, bỏ invalidate khi lỗi → ca 8, bỏ effect 401 → ca 4, bỏ invalidate khi thành công → ca 6 + 10) | ✅ | ✅ | ✅ 3461 | ✅ |
| P5 | `37a7771` | `app-shell-workspace.test.tsx` (7; đột biến: demo mount ApiGate → ca 1 đỏ, `onUnauthorized` no-op → ca 6, `retry` no-op → ca 5, bỏ redirect signed-out → ca 7); `render.tsx` thêm tuỳ chọn `workspace` | ✅ | ✅ | ✅ 3468 | ✅ |
| P6 | `2483e23` | `task-drawer.hook.test.tsx` (7), `my-tasks-card.hook.test.tsx` (2), `project-tasks.hook.test.tsx` (3); đột biến: công tắc lịch bỏ qua capabilities, xoá ô nhập trước khi chờ, bỏ chặn gửi hai lần, `save` rỗng, kanban drop rỗng → đều đỏ đúng ca | ✅ | ✅ | ✅ 3500 | ✅ |
| P7 | `df45a2a` | `create-plan.test.ts` (13), `create-dialog.hook.test.tsx` (3), `project-delete-dialog.hook.test.tsx` (2), `space-edit-dialog.hook.test.tsx` (2), helper `test/fake-workspace-api.ts`; đột biến M1–M5 đỏ, M3b (chỉ bỏ ref guard của `usePending`) vẫn xanh vì nút `disabled` đã chặn | ✅ | ✅ | ✅ 3500 | ✅ |
| P8 | `f83ba88` | không (cấu hình). `validationLevel` "manual-warning" → "warning"; validation chỉ chạy ở `next dev` nên build không in cảnh báo. Dữ liệu vẫn render ở client (server chỉ ra ShellSkeleton) → `next dev` có thể báo segment `(app)` "dropped": cảnh báo đã biết, không chặn build, hết khi trang lấy dữ liệu từ server. Kiểm lại ở bước 7 | ✅ | ✅ | — | ✅ |
| P9 | `e7327c5` | không (docs 04, 06) | — | — | — | — |

## 4. Review code

Reviewer đã chạy (2026-12-02, trên `git diff develop...HEAD`, 53 file): `layer-reviewer`; TypeScript / React và bảo mật do agent `general-purpose` đóng vai (repo không có `typescript-reviewer`, `security-reviewer`). Không có CRITICAL / HIGH. Diff không đụng `src/app/api`, `src/server`, `prisma/`.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/features/tasks/task-drawer.tsx:142`, `src/features/projects/project-detail.tsx:107` | Ô ngày (controlled) gửi PATCH không lạc quan ở mỗi `onChange`: gõ năm bằng bàn phím sinh 0002/0020/0202 → 3 lần 400 + toast, ô nhảy về giá trị cũ sau mỗi phím | TypeScript |
| R2 | MEDIUM | `src/features/tasks/task-drawer.tsx:57-80` | Tiêu đề / mô tả uncontrolled (key theo `task.id`): PATCH lỗi thì ô vẫn giữ chữ bị từ chối, mỗi lần blur gửi lại; mô tả không có `maxLength`, so sánh chưa trim nên blur gửi PATCH thừa. Vi phạm tiêu chí "màn hình khớp lại dữ liệu server" | TypeScript |
| R3 | MEDIUM | `src/components/layout/create-dialog.tsx:140-151`, `space-edit-dialog.tsx:86`, `project-edit-dialog.tsx:89` | Hủy / Esc vẫn bật khi đang gửi; request cũ trả về vẫn `onClose()` + `router.push` → đóng nhầm hộp thoại người dùng mở sau, điều hướng bất ngờ | TypeScript |
| R4 | MEDIUM | `src/features/tasks/task-drawer.tsx:86-92, 124-128`, `src/features/projects/project-detail.tsx:40` | Select (dự án, ưu tiên, trạng thái dự án) không lạc quan: hiện giá trị cũ suốt PATCH + refetch tới 9 khoá, người dùng chọn lại → PATCH trùng | TypeScript |
| R5 | MEDIUM | `src/components/layout/query-provider.tsx:16`, `src/server/auth/actions.ts:208`, `topbar.tsx:49` | Đăng xuất là điều hướng mềm, không `queryClient.clear()`; với `cacheComponents` trang cũ được giữ (`<Activity>`) → máy dùng chung: đăng xuất rồi Back có thể thấy lại toàn bộ workspace trong 60 s `staleTime`. Cần xác nhận trên trình duyệt | Bảo mật |
| R6 | MEDIUM | `docs/02-google-cloud.md:114, 122` | Còn ghi tab Tài liệu "đọc store demo tới T59", "ID store khác ID DB tới T59" — nay sai (configured: `files` rỗng, id là id DB) | Layer |
| R7 | MEDIUM | `docs/06-api.md:48` | "drawer chưa dùng — vẫn đọc store demo tới T59" — nay drawer ẩn phần này theo `capabilities.taskFileLinks` | Layer |
| R8 | LOW | `use-create-doc-data.ts:8`, `create-doc-dialog.tsx:20`, `create-doc-state.ts:24`, `search-dialog-parts.ts:83`, `search-query.test.ts` (comment `FOREIGN_KEYS`) | Comment nhắc T59 / khoá không import được đã lỗi thời | Layer, P2 |
| R9 | LOW | `src/components/layout/create-plan.ts:50-52` | `createdHref` không `encodeURIComponent` id (API URL thì có) | Bảo mật |
| R10 | LOW | `src/features/projects/project-edit-dialog.tsx:20, 65` | Định tuyến lỗi bằng so chuỗi `DUPLICATE_NAME` có dấu chấm, câu 409 của API không có → lỗi trùng tên hiện ở form thay vì ô Tên | TypeScript |
| R11 | LOW | `create-dialog.tsx`, `space-delete-dialog.tsx`, `project-delete-dialog.tsx`, `space-edit-dialog.tsx` | Lỗi ghi ở configured hiện hai lần (toast của provider + lỗi tại chỗ) | Layer |
| R12 | LOW | `src/store/workspace-store.ts` (fallback), `workspace-context.ts:~78` | Không có provider thì hook rơi về store demo; component tương lai đặt ngoài gate ở configured sẽ im lặng hiện dữ liệu mẫu. Comment "tới P5" lỗi thời | Layer, Bảo mật |
| R13 | LOW | `src/store/workspace-api-provider.tsx:78-166`, `workspace-store.ts` (`demoWorkspaceActions`) | Hàm ~88 / ~65 dòng, vượt ngưỡng 50 | Layer |
| R14 | LOW | `src/store/workspace-api-provider.tsx:100-105` | Đổi trạng thái liên tiếp cùng một công việc không tuần tự: refetch của lần đầu đè bản lạc quan của lần sau, request có thể tới server sai thứ tự | Layer, TypeScript |
| R15 | LOW | `use-pending.ts:14`, `create-dialog.hook.test.tsx:77` | Test không đỏ được khi bỏ ref guard; thiếu test hủy-khi-đang-gửi và PATCH lỗi reset ô | TypeScript |

## 5. Fix bug

Phía store giao `api-builder`, phía giao diện giao `feature-builder`, docs tự sửa. Một commit `fcaf442`.

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: `components/ui/date-draft-input.tsx` giữ bản nháp, chỉ gửi khi là ngày hợp lệ (`isValidCalendarDate` dùng lại `calendarDateSchema`, `dueDateDraftCommit` ở `domain/dates.ts`), rời ô khi dở thì về giá trị đang lưu; dùng ở drawer + trang dự án | `fcaf442` |
| R2 | đã sửa: `saveText` trong drawer so sánh sau trim, chờ kết quả, lỗi thì ô về giá trị server; thêm `maxLength` | `fcaf442` |
| R3 | đã sửa: `usePending` trả `active()` (false sau unmount); đang gửi thì khoá Hủy + `Modal dismissible={!pending}`; kết quả muộn không đóng / điều hướng / notify | `fcaf442` |
| R4 | đã sửa: `updateTask` / `updateProject` / `updateSpace` lạc quan qua `run(kind, send, { optimistic })`, helper thuần `applyEntityChanges` / `applySpaceChanges` / `applyTaskChanges` | `fcaf442` |
| R5 | đã sửa: `use-sign-out.ts` chờ `signOutAction()` (bắt lỗi redirect), `queryClient.clear()`, rồi `window.location.replace("/login")` (tải lại toàn trang). Kiểm Back trên trình duyệt ở bước 7 | `fcaf442` |
| R6, R7 | đã sửa: docs 02 (tab Tài liệu rỗng ở configured, hộp thoại tạo tài liệu vẫn gọi route riêng), docs 06 (drawer ẩn phần tài liệu liên kết) | `fcaf442` |
| R8 | đã sửa comment lỗi thời; `search-query.test.ts` import `API_TASKS_QUERY_KEY`. Thêm: gỡ toast Ctrl+K "Trang chi tiết hiện vẫn đọc dữ liệu demo…" (`searchNavigationNotice`) vì từ T029 đã sai | `fcaf442` |
| R9 | đã sửa: `createdHref` dùng `encodeURIComponent` | `fcaf442` |
| R10 | đã sửa: lỗi mang `status` / `code` (`WorkspaceActionFailure`); trùng tên định tuyến theo `status === 409` (demo cũng trả 409) | `fcaf442` |
| R11 | đã sửa phần lớn: `actionErrorPlacement` — 409 → ô Tên, không `status` → lỗi form, lỗi API khác chỉ toast. Còn: lỗi mạng (không `status`) vẫn hiện hai lần — để sau | `fcaf442` |
| R12 | đã sửa comment; giữ fallback (test cần), ghi rõ chỉ cho test / demo | `fcaf442` |
| R13 | đã sửa: tách `createApiWriter` + `apiSpaceActions` / `apiProjectActions` / `apiTaskActions`; demo tách 3 nhóm, mỗi hàm < 50 dòng | `fcaf442` |
| R14 | đã sửa: `store/in-flight-writes.ts` đếm write đang chạy theo khoá, chỉ invalidate khi về 0; tạo mới chèn bản ghi server trả vào cache ngay | `fcaf442` |
| R15 | đã sửa: test `usePending` cùng tick, hủy khi đang gửi / unmount, drawer PATCH 403 reset ô, ô ngày gõ dở không gửi, project-edit 409 theo status, đăng xuất xoá cache + điều hướng cứng | `fcaf442` |

Kiểm đột biến (từng cái, khôi phục và grep lại): store — tắt giữ invalidate (2 test đỏ), tắt ghi lạc quan (4 đỏ); giao diện — 10 đột biến (ref guard, `active()`, `dismissible`, reset ô, trim, `isValidCalendarDate`, định tuyến 409, lỗi tại chỗ, `queryClient.clear()`, try/catch quanh action) đều đỏ đúng ca. Sống sót: so với `current` chưa trim (tương đương vì server luôn trim).

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 132 file / 3546 test · build ✅.

**Vòng 2** (sau review lại vòng 1, commit `a4537e9`):

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R16 | đã sửa: `active()` chỉ chặn nhánh lỗi; xoá thành công luôn `router.replace` + notify. Test mới render hộp thoại trong `ProjectDetail` / `SpaceDetail` (API, refetch lệch tick; demo) — đột biến đặt lại guard → đỏ | `a4537e9` |
| R17 | đã sửa: chỉ lỗi điều hướng của Next (`unstable_rethrow` của `next/navigation`) là thành công; lỗi khác ở lại trang, giữ cache, notify "Đăng xuất không thành công, hãy thử lại." Sửa comment sai về `/login` | `a4537e9` |
| R18 | đã sửa: `createEntityWriteQueue()` gửi PATCH / DELETE cùng thực thể theo thứ tự gọi, lỗi không chặn lần sau; lạc quan vẫn áp ngay — đột biến bỏ hàng đợi → 2 test đỏ | `a4537e9` |
| R19 | đã sửa: `begin` + bước lạc quan trong `try`, `settle` đúng một lần trong `finally` | `a4537e9` |
| R20 | đã sửa: chỉ ghi lại ô khi ô vẫn giữ giá trị đã gửi | `a4537e9` |
| R21 | đã sửa: rời ô với `badInput` mà không ghi gì → xoá phần gõ dở | `a4537e9` |
| R22 | đã sửa: ref `busy` + `useFormStatus` khoá nút "Đang đăng xuất…". bfcache: kiểm Back ở bước 7 | `a4537e9` |
| R23 | bỏ qua: hàm dài có từ trước, tách component là refactor riêng (để sau) | — |
| R24 | đã sửa: `isValidCalendarDate` không dùng zod trong `dates.ts`, `validation.ts` dùng lại; test khẳng định `dates.ts` không import zod | `a4537e9` |
| R25 | ghi chú trong code: refetch do focus / reconnect có thể nháy giá trị cũ, không mất dữ liệu | `a4537e9` |

Kết quả 4 lệnh sau vòng 2: typecheck ✅ · lint ✅ · test ✅ 135 file / 3564 test · build ✅. Diff vòng 2: `2dfa079..a4537e9`.

## 6. Review lại

Vòng 1 (2026-12-02, `git diff 205dce3..HEAD`, cùng 3 reviewer như bước 4). R1–R4, R5, R9, R10, R12, R13 xác nhận đã xử lý. Còn lại:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R16 | HIGH | `src/features/projects/project-delete-dialog.tsx:43,50`, `src/features/spaces/space-delete-dialog.tsx:47,54` | `if (!active()) return` đặt trước `router.replace` + notify. Provider chờ refetch nên thực thể biến khỏi state trước, trang chi tiết `if (deleting) return null` unmount hộp thoại → `active()` false → không điều hướng, không toast, người dùng kẹt ở trang trống. Test hộp thoại render riêng nên không bắt được (đã xác nhận bằng đọc code) | TypeScript |
| R17 | MEDIUM | `src/components/layout/use-sign-out.ts:24-30` | `catch {}` nuốt mọi lỗi, không chỉ lỗi redirect: mất mạng / server lỗi thì cookie phiên còn nhưng vẫn về `/login`, người dùng tưởng đã đăng xuất. `/login` không kiểm phiên, `proxy.ts` bỏ qua `/login` (đã xác nhận) | Bảo mật, Layer |
| R18 | MEDIUM | `src/store/workspace-api-provider.tsx:121-147` | R14 mới sửa một nửa: PATCH đồng thời cùng thực thể vẫn song song, server áp sai thứ tự thì giá trị cuối người dùng chọn bị mất | TypeScript |
| R19 | LOW | `src/store/workspace-api-provider.tsx:125-131` | `writes.begin` + bước lạc quan nằm ngoài `try`; `settle` có thể chạy hai lần → bộ đếm lệch, khoá không bao giờ invalidate | TypeScript |
| R20 | LOW | `src/features/tasks/task-drawer.tsx:190` | Ghi lại `input.value` sau `await` đè chữ người dùng gõ tiếp trong lúc chờ | TypeScript, Layer |
| R21 | LOW | `src/components/ui/date-draft-input.tsx:57-59` | Chưa có ngày + gõ dở rồi rời ô: ô vẫn hiện ngày dở (không lưu) | TypeScript |
| R22 | LOW | `use-sign-out.ts`, `topbar.tsx` | Không chặn bấm đăng xuất hai lần; bfcache có thể khôi phục trang cũ — kiểm Back ở bước 7 | TypeScript, Bảo mật |
| R23 | LOW | `task-drawer.tsx:21-195`, `create-dialog.tsx:122-196` | `TaskDrawer` ~174 dòng, `StoreCreateDialog` ~75 dòng (đã dài từ trước) | Layer |
| R24 | LOW | `src/domain/dates.ts:2` | `dates` import `validation` → kéo zod vào mọi nơi dùng `dates` | Layer |
| R25 | LOW | `workspace-api-provider.tsx` | Refetch do focus / reconnect vẫn có thể đè giá trị lạc quan giữa chừng (nháy) | TypeScript |

Còn HIGH (R16) → quay lại bước 5, vòng 2.

Vòng 2 (2026-12-02, `git diff 2dfa079..HEAD -- src`, cùng 3 reviewer). **Không còn CRITICAL / HIGH.** R16–R22, R24 xác nhận đã sửa; diff không đụng `src/app/api`, `src/server`, `prisma/`. Còn lại (đều để sau, ghi ở mục 7):

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R26 | MEDIUM-thấp | `project-delete-dialog.tsx:43-48`, `space-delete-dialog.tsx:47-52` | Nhánh lỗi: DELETE báo lỗi nhưng thực thể đã mất (xoá ở tab khác / 5xx sau khi commit) → refetch gỡ thực thể, trang `null`, hộp thoại unmount trước `onDeletingChange(false)` → kẹt trang trống. Hướng sửa: trang chi tiết tự `router.replace` khi `deleting && !entity` | TypeScript |
| R27 | LOW | cùng chỗ, nhánh thành công | Xoá xong vẫn điều hướng dù người dùng đã bấm Back trong lúc chờ | TypeScript |
| R28 | LOW | `store/in-flight-writes.ts`, `workspace-api-provider.tsx` | Write không có timeout: một PATCH treo chặn mọi write sau của thực thể đó | TypeScript |
| R29 | LOW | `use-sign-out.ts` | Trang khôi phục từ bfcache: `busy` còn true, nút Đăng xuất không làm gì — gộp với kiểm Back ở bước 7 | TypeScript, Bảo mật |
| R30 | LOW | `date-draft-input.tsx:66` | Xoá ngày gõ dở dựa vào hành vi Blink; Safari / Firefox chưa kiểm | TypeScript |
| R31 | LOW | `workspace-api-provider.tsx`, `validation.ts` | `begin` trong `try` (lý thuyết), comment dài, re-export `isValidCalendarDate` hai đường | Layer |

## 7. Final

**Tóm tắt:** Ở chế độ `configured`, mọi màn hình đọc / ghi không gian, dự án, công việc, hoạt động qua API bằng TanStack Query thay cho store localStorage. Đọc vẫn qua `useWorkspace()`; ghi qua `useWorkspaceActions()` (11 thao tác có tên, trả `{ ok, data } | { ok: false, message, status?, code? }`). `WorkspaceGate` trong AppShell chọn `DemoWorkspaceProvider` (localStorage, không fetch) hoặc `ApiWorkspaceProvider` (4 query GET, ghi lạc quan cho mọi thao tác sửa, invalidate gộp theo bộ đếm write, PATCH / DELETE cùng thực thể gửi tuần tự, lỗi → toast + khớp lại server, 401 → `/login`). Hộp thoại chỉ đóng / điều hướng khi thành công, chặn gửi hai lần và hủy khi đang gửi; ô ngày giữ bản nháp; đăng xuất xoá cache và tải lại toàn trang. Drawer ẩn công tắc lịch và tài liệu liên kết ở configured (API chưa có). `instantInsights.validationLevel` về `"warning"`. Test 3382 (sau T028) → 3564 (135 file). Không đổi API route, server hay Prisma.

**Tiêu chí nghiệm thu:** cả 9 đạt (đánh dấu ở mục 1). Kiểm thật 2026-12-02 trên `next dev` cổng 3000 (configured, DB Neon branch `dev`, đã đăng nhập Google trong browser pane):
- Tải `/`: gọi đủ `GET /api/spaces`, `/api/projects`, `/api/tasks`, `/api/activities?limit=200` → 200; sidebar hiện 4 không gian thật của DB (không phải dữ liệu mẫu).
- Hộp thoại Tạo mới → công việc "T029 thử tạo công việc": toast "Đã tạo mới.", hiện ở thẻ Công việc của tôi. Tick xong → tải lại `/tasks` vẫn "Xong". Drawer: đổi dự án (cập nhật ngay trong danh sách), đặt hạn chót → DB có `projectId`, `spaceId` theo dự án, `dueDate: 2026-12-15`, `completedAt`.
- Thêm không gian "T029 thử không gian": nút "Đang tạo…" + Hủy bị khoá, tạo thư mục Drive, chuyển tới `/spaces/<id>`, sidebar cập nhật. + Dự án → chuyển tới `/projects/<id>`. Đổi trạng thái dự án → `ON_HOLD` trong DB. Sửa tên → DB + tiêu đề đổi, hộp thoại đóng. Xoá dự án → về `/spaces/<id>` kèm toast (R16 đạt trên app thật). Xoá không gian → về `/spaces`, toast, sidebar mất mục.
- Ctrl+K "T029": ra công việc thử, không còn không gian / dự án đã xoá; chọn → `/tasks?task=<id DB>` mở drawer đúng công việc. Drawer không có công tắc "Đẩy hạn chót lên Google Calendar" và không có "Tài liệu liên kết".
- Dọn: xoá công việc thử qua API (204); DB còn đúng 4 không gian `T013 test *`, 0 công việc "T029". **Còn thư mục Drive "T029 thử không gian"** (xoá không gian không xoá thư mục Drive — hành vi có từ T013).
- `next dev` báo trong console: segment `src/app/(app)/page.tsx` "dropped" (instant navigation) — đúng dự đoán P8, do dữ liệu render ở client; không chặn build.
- **Không kiểm thật được:** gõ ngày bằng bàn phím (browser pane không gõ được vào `<input type="date">`, kể cả ô trơn — dựa vào test R1 / R21); đăng xuất rồi bấm Back (không được đăng xuất phiên của người dùng trong pane — dựa vào test R5 / R17, cần người dùng thử tay); chế độ demo trên trình duyệt (không chạy được server demo song song với server có `.env.local` — dựa vào test, `app-shell-workspace.test.tsx` khẳng định demo không gọi 4 route); 409 thật từ API (client chặn trùng tên trước — dựa vào test).

**Tài liệu đã cập nhật:** `docs/04-architecture.md` (lớp `store/`, `WorkspaceGate`, query-keys, `create-plan`, `use-pending`, `action-error`, đăng xuất, `date-draft-input`, `in-flight-writes`), `docs/06-api.md` (giao diện configured gọi route nào, phần API còn thiếu), `docs/02-google-cloud.md` (tab Tài liệu, hộp thoại tạo tài liệu), `docs/tasks/README.md`.

**Merge vào develop:** commit `2b82f1c`, ngày 2026-12-02

**Sheet nhiệm vụ:** dòng T59 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- UI gắn / bỏ gắn file Drive trong drawer (T028), rồi bật `capabilities.taskFileLinks`; API `addToCalendar` (giai đoạn 4).
- Tab Tài liệu ở trang không gian / dự án rỗng ở configured: nối vào `GET /api/files?spaceId=` / `?projectId=`. Hộp thoại tạo tài liệu / gắn file chuyển sang `useWorkspace()`.
- R26: hộp thoại xoá kẹt trang trống khi DELETE lỗi nhưng thực thể đã mất (trang chi tiết tự điều hướng khi `deleting && !entity`); R27 điều hướng sau khi người dùng đã Back.
- R28 timeout cho write; R29 nút Đăng xuất khi trang khôi phục từ bfcache; R30 kiểm ô ngày trên Safari / Firefox; R11 lỗi mạng hiện hai lần; R23 tách `TaskDrawer` / `StoreCreateDialog`; R31 dọn nhỏ.
- Người dùng tự kiểm: đăng xuất rồi bấm Back; xoá thư mục Drive "T029 thử không gian" nếu muốn.
- Server chỉ ghi Activity khi tạo công việc / đổi trạng thái / tạo dự án — các dòng tự do của demo không lưu ở configured.
- Render dữ liệu phía server để hết cảnh báo instant navigation "dropped".
