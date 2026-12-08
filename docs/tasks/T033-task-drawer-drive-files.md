# T033 · UI gắn / bỏ gắn file Drive trong drawer công việc

| | |
|---|---|
| Nhánh | `feat/T033-task-drawer-drive-files` |
| Tạo từ | `develop` @ `b000c70` |
| Trạng thái | done |
| Ngày tạo | 2026-12-08 |

Nguồn: sheet nhiệm vụ, dòng **T82** "UI gắn / bỏ gắn file Drive trong drawer công việc" (giai đoạn 4 · Google Drive, phụ thuộc T60 = T028). Sheet chuyển `Chưa làm` → `Đang làm` khi khởi tạo.

## 1. Docs – yêu cầu

**Mục tiêu:** Ở chế độ `configured`, drawer công việc hiện phần **Tài liệu liên kết** dùng API `TaskFile` của T028: xem file Drive đã gắn, mở file ở tab mới, gắn thêm file (chọn từ danh sách file Drive của không gian công việc, hoặc chọn bất kỳ file nào bằng Google Picker), và bỏ gắn. Chế độ demo giữ nguyên hành vi hiện tại. Người dùng chọn hướng "danh sách + Picker" ngày 2026-12-08.

**Hiện trạng:**
- T028 có `GET/POST /api/tasks/[id]/files`, `DELETE /api/tasks/[id]/files/[driveFileId]` (docs 06); `Task.linkedFileIds` trả về id file đích.
- T029 ẩn phần tài liệu liên kết ở configured (`API_CAPABILITIES.taskFileLinks = false`); `LinkedFiles` trong `src/features/tasks/task-drawer.tsx` chỉ chạy với `files` của store demo và lưu qua `updateTask({ linkedFileIds })`.
- Luồng Picker có sẵn ở `src/components/layout/use-attach-doc.ts` (T018) nhưng gắn chặt vào `POST /api/files/attach` (tạo lối tắt trong thư mục không gian). Danh sách file Drive theo không gian: `useDriveFiles({ spaceId })` (`GET /api/files`), chỉ bật khi `!isDemo && driveConnected` (`useViewer()`, có thể suspend).

**Phạm vi:**
- Configured: phần Tài liệu liên kết trong drawer đọc `GET /api/tasks/[id]/files` (TanStack Query, khoá theo id công việc), hiện tên + biểu tượng loại, bấm tên mở `url` ở tab mới (`rel="noopener noreferrer"`; `url` null → không phải liên kết, chỉ hiện tên).
- Gắn từ danh sách: ô chọn liệt kê file Drive của không gian công việc (`GET /api/files?spaceId=`), bỏ các file đã gắn (so theo id file đích: file thường dùng `id`, lối tắt dùng id đích nếu suy được từ `url`, không thì vẫn liệt kê và để server trả 409). Chọn → `POST /api/tasks/[id]/files { driveFileId }`.
- Gắn bằng Picker: nút "Chọn từ Google Drive" mở Picker (dùng lại phần nạp script / lấy token / parse kết quả của T018), file chọn được gửi tới `POST /api/tasks/[id]/files` — **không** gọi `/api/files/attach`, không tạo lối tắt.
- Bỏ gắn: nút X → `DELETE /api/tasks/[id]/files/[driveFileId]`.
- Sau gắn / bỏ gắn: làm mới danh sách file của công việc và dữ liệu workspace để `Task.linkedFileIds` khớp server; thông báo ngắn (toast) khi thành công.
- Trạng thái: đang tải (khung chờ), lỗi tải (khối lỗi + Thử lại), rỗng, chưa kết nối Drive (vẫn xem và bỏ gắn được vì GET/DELETE chỉ đọc DB; phần gắn thay bằng lời mời kết nối Google Drive), đang gửi (khoá nút, `aria-busy`).
- Thông báo lỗi tiếng Việt theo mã: 409 `already_attached`, 409 `too_many_files` (50 file), 403 `drive_not_connected`, 404 công việc / `invalid_target`, 502, 503, 401, quá hạn.
- `capabilities.taskFileLinks` không còn dùng để ẩn phần này ở configured (bỏ cờ hoặc đổi nghĩa; demo vẫn dùng UI cũ).

**Ngoài phạm vi:**
- Đồng bộ tên khi đổi tên trên Drive (T85), dọn `TaskFile` khi file gốc bị xoá (T83), phân trang > 50 / > 100 file (T86).
- Ghi Activity khi gắn / bỏ gắn (server không ghi, T028 quyết định).
- Đổi API T028 hay schema Prisma.
- Làm mới danh sách Ctrl+K sau khi gắn (T87).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Configured, công việc có file đã gắn: drawer hiện đủ file theo `GET /api/tasks/[id]/files`, bấm tên mở đúng `url` ở tab mới (test jsdom với fetch giả).
- [x] Chọn một file trong ô danh sách không gian → đúng một `POST /api/tasks/[id]/files` với `{ driveFileId }`, sau đó file xuất hiện trong danh sách đã gắn và biến khỏi ô chọn (test jsdom).
- [x] Picker trả file → `POST /api/tasks/[id]/files` (không gọi `/api/files/attach`); Picker hủy → không gửi gì (test hàm thuần / hook với Picker giả).
- [x] Bấm X → đúng một `DELETE /api/tasks/[id]/files/<id file đích>`, file biến khỏi danh sách (test jsdom).
- [x] Mỗi mã lỗi ở phạm vi (409 ×2, 403, 404, 502, 503, 401, timeout) ra một câu tiếng Việt riêng, không lộ chữ kỹ thuật (test `.test.ts`).
- [x] Chưa kết nối Drive: danh sách đã gắn và nút X vẫn chạy, ô chọn / nút Picker thay bằng lời mời kết nối; không gọi `GET /api/files` (test jsdom).
- [x] Chế độ demo: phần Tài liệu liên kết giữ hành vi cũ, không gọi `/api/tasks/*/files` (test hiện có của drawer vẫn xanh + một ca khẳng định không fetch).
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 04 (file mới trong `src/features/tasks`, chỗ dùng chung phần Picker), 06 (ghi chú `linkedFileIds` / drawer: bỏ câu "drawer ở configured ẩn phần tài liệu liên kết").

## 2. Kế hoạch từng phần

Quyết định chính (planner):
- **Tách Picker** khỏi `use-attach-doc.ts` sang `src/components/layout/use-drive-picker.ts` (session + pha `idle → loading → picking → attaching`, nhận `submit(picked)` và hàm thông báo lỗi). `useAttachDoc` giữ nguyên chữ ký nên `attach-doc-dialog.tsx` không đổi. Hiện chưa có test jsdom cho `useAttachDoc` → P1 viết test giữ hành vi, xanh trên code cũ, **rồi** mới tách.
- **Client API** `/api/tasks/[id]/files` đặt ở `src/features/tasks` (chỉ drawer dùng; demo lưu qua `updateTask({ linkedFileIds })` nên không thêm vào `WorkspaceActions`).
- **Query key** `["task-files", taskId]` trong feature; thêm loại ghi `"task-files"` vào `query-keys.ts` (invalidate `W.tasks` + `API_TASKS_QUERY_KEY`). Sau gắn / bỏ gắn invalidate cả hai nhóm trong `finally` (kể cả khi lỗi). Ô chọn dùng lại `useDriveFiles({ spaceId })`.
- **Lối tắt:** `driveTargetId(file)` ở `domain/drive-files.ts` (file thường → `id`; lối tắt → id trong `url` `/d/<id>/`; không suy được → `null`, vẫn liệt kê, server trả 409). Ô chọn bỏ file thuộc (`driveFileId` của GET) ∪ `task.linkedFileIds`.
- **Cờ `taskFileLinks`:** giữ tên và giá trị, đổi nghĩa thành "lưu qua `linkedFileIds` (demo)": drawer chạy `taskFileLinks ? <LinkedFiles/> : <TaskFilesSection/>`.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Test giữ hành vi `useAttachDoc` (xanh trên code cũ), rồi tách `use-drive-picker.ts`; `useAttachDoc` thành lớp bọc mỏng | mới `src/components/layout/use-drive-picker.ts`, `use-attach-doc.hook.test.tsx`, `use-drive-picker.hook.test.tsx`; sửa `use-attach-doc.ts` | feature-builder | Mock `./google-picker`: picked → 1 `POST /api/files/attach` + invalidate + notify + `onDone`; cancel → không gửi; invalid → `PICKER_INVALID_MESSAGE`; token 403 → câu lỗi; `cancel()` lúc loading; unmount → dispose + abort; bấm 2 lần → 1 lượt. Đột biến: bỏ `stop(null)` nhánh cancel; bỏ `session.end()` sau submit |
| P2 | `driveTargetId(file)` | sửa `src/domain/drive-files.ts` (+test) | feature-builder | File thường → id; lối tắt docs/sheets/slides → id đích; `url` null / sai mẫu → null. Đột biến: lối tắt trả `file.id` |
| P3 | Loại ghi `"task-files"` trong `WorkspaceWriteKind` / `KEYS_BY_KIND` | sửa `src/components/layout/query-keys.ts` (+test) | feature-builder | Có `W.tasks` + `API_TASKS_QUERY_KEY`, không có drive-files / activities, mảng mới mỗi lần. Đột biến: bỏ `W.tasks` |
| P4 | Client API: `taskFilesPath`, `fetchTaskFiles`, `postTaskFile` (hạn 45 s), `deleteTaskFile` (204 gọi fetch trực tiếp); guard `isTaskFileItem` | mới `src/features/tasks/task-files-api.ts` (+test) | feature-builder | URL encode; body đúng `{ driveFileId }`; 201 parse; 204 ok; 409 giữ `code`; sai hình dạng → lỗi; url lạ → null; quá hạn → status 0. Đột biến: DELETE qua `requestJson`; thêm khoá vào body |
| P5 | Logic thuần: `taskFilesListState`, `taskFileAttachState` (connect / no_space / busy / ready), `linkableDriveFiles`, `taskFileErrorMessage(error, { op, fileName })`, `taskFilesQueryKey` + options | mới `src/features/tasks/task-files-state.ts`, `task-files-query.ts`, `task-files-state.test.ts` | feature-builder | Mỗi mã một câu riêng (409 ×2, 403, 404 ×3, 502, 503 ×2, 401, timeout, PickerLoadError), không lộ chữ kỹ thuật; linkable với lối tắt; thứ tự ưu tiên state. Đột biến: `too_many_files` dùng câu `already_attached` |
| P6 | Hook `useTaskFiles(task)` (query, attach / detach, pending, invalidate trong `finally`, notify, 403 `drive_not_connected` → `router.refresh()`); `usePickTaskFile` dùng `useDrivePicker` với submit = `postTaskFile` | mới `src/features/tasks/use-task-files.ts`, `use-task-files.hook.test.tsx` | feature-builder | Picker giả → 1 `POST /api/tasks/t1/files`, 0 `/api/files/attach`; hủy → 0 POST; thành công → invalidate task-files + workspace tasks; 403 → refresh + notify. Đột biến: bỏ invalidate workspace tasks; submit gọi `postAttachFile` |
| P7 | `TaskFilesSection` (Suspense riêng, `key={task.id}`): danh sách + liên kết tab mới, X, ô chọn, nút Picker, khung chờ / lỗi + Thử lại / rỗng / lời mời kết nối / `aria-busy`; drawer chọn theo cờ | mới `src/features/tasks/task-files-section.tsx`; sửa `task-drawer.tsx`, `task-drawer.hook.test.tsx` | feature-builder | `fakeServer` thêm 4 route; đủ file, `href/target/rel`; chọn → 1 POST rồi file chuyển sang danh sách; X → 1 DELETE rồi biến mất; chưa kết nối → vẫn xem + X, có lời mời, 0 GET `/api/files`; GET 403 → khối lỗi + Thử lại; demo → 0 fetch `/api/tasks/*/files`. Đột biến: bỏ `rel`; bỏ điều kiện `driveConnected` ở `enabled` |
| P8 | JSDoc `WorkspaceCapabilities.taskFileLinks` theo nghĩa mới | sửa `src/store/workspace-context.ts` | api-builder | Không test mới; `workspace-provider.hook.test.tsx` giữ xanh |
| P9 | Docs 04 (file mới, `use-drive-picker.ts`), 06 dòng 50 (bỏ câu "drawer ở configured ẩn…") | `docs/04-architecture.md`, `docs/06-api.md` | tự làm | — |

Thứ tự: P1, P2, P3, P4, P8 độc lập (song song được) → P5 (cần P2, P4) → P6 (cần P1, P3, P4, P5) → P7 → P9.

Rủi ro / phụ thuộc:
- Tách Picker không có lưới an toàn sẵn → test P1 phải xanh trên code cũ trước khi refactor; `vi.mock` phải trỏ đúng `google-picker.ts`.
- Hai lớp lỗi: danh sách Drive ném `ApiRequestError` (dùng `driveFilesViewState`), task files / picker token ném `ApiEnvelopeError` (dùng `taskFileErrorMessage`).
- Invalidate `W.tasks` từ feature đi vòng hàng đợi ghi lạc quan của provider → có thể nháy ngắn khi trùng lúc đổi trạng thái; nếu reviewer không chấp nhận thì chuyển thành action ở store (api-builder).
- Công việc không có không gian → chỉ có Picker (`no_space`).
- POST quá hạn / 502: file có thể đã gắn; câu báo nhắc kiểm lại, invalidate ở `finally` kéo trạng thái đúng.
- GET trả 50 file muộn nhất, `linkedFileIds` 50 file sớm nhất → lọc ô chọn bằng hợp hai tập; > 50 để T86.
- `useViewer()` suspend → test dùng `renderSuspendedInShell`; không dùng 5xx trong test jsdom (retry).
- Esc khi Picker mở có thể đóng drawer → dispose Picker (an toàn, kiểm tay).

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-08) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `4cbc2ec` | `use-attach-doc.hook.test.tsx` (13 ca, viết trước và xanh trên code cũ rồi mới tách), `use-drive-picker.hook.test.tsx` (10 ca), helper `src/test/fake-picker.ts`. Đột biến: bỏ `stop(null)` nhánh cancel → 2 đỏ; bỏ `session.end()` sau submit → 2 đỏ; đã hoàn nguyên | ✅ | ✅ | ✅ 3866 | ✅ |
| P2 | `ec7b686` | `drive-files.test.ts` +22 ca `driveTargetId` (host giả, http, forms, id sai, `javascript:`, freeze). Đột biến: lối tắt trả `file.id` → 21 đỏ | ✅ | ✅ | ✅ 3866 | ✅ |
| P3 | `b60014f` | `query-keys.test.ts` +4 ca; tách ca "mọi loại làm mới hoạt động" thành `LOGGED_KINDS` (task-files cố ý không làm mới Activity). Đột biến: bỏ `W.tasks` → 2 đỏ | ✅ | ✅ | ✅ 3866 | ✅ |
| P4 | `f65d5c5` | `task-files-api.test.ts` (22 ca). Đột biến: DELETE qua `requestJson` → 1 đỏ; thêm khoá vào body → 1 đỏ | ✅ | ✅ | ✅ 3866 | ✅ |
| P5 | `633c36a` | `task-files-state.test.ts` (46 ca: thứ tự state, linkable với lối tắt, 16 câu lỗi riêng không lộ chữ kỹ thuật), `task-files-query.test.ts` (3 ca). Đột biến: `too_many_files` dùng câu `already_attached` → 2 đỏ | ✅ | ✅ | ✅ 3915 | ✅ |
| P6 | `9e5f090` | `use-task-files.hook.test.tsx` (14 ca: POST đúng route, 0 `/api/files/attach`, invalidate cả khi lỗi / unmount, 403 `drive_not_connected` → refresh, chặn bấm chồng); nhãn `DETACHED_LABEL`. Đột biến: bỏ invalidate workspace → 7 đỏ; submit gọi `postAttachFile` → 2 đỏ; bỏ ref chặn → 2 đỏ; bỏ `router.refresh()` → 4 đỏ | ✅ | ✅ | ✅ 3929 | ✅ |
| P7 | `b1406c2` | `task-drawer.hook.test.tsx`: `fakeServer` thêm 4 route; 7 ca mới / sửa (hiện đủ file + `href/target/rel`, chọn → 1 POST, X → 1 DELETE, chưa kết nối → vẫn xem + X, 0 GET `/api/files`, GET 403 → khối lỗi + Thử lại, `/api/files` 403 → Picker vẫn bấm được, demo 0 fetch). 7 ca đỏ trước khi code. Đột biến: bỏ `rel` → 1 đỏ; bỏ điều kiện `driveConnected` ở `enabled` → 1 đỏ | ✅ | ✅ | ✅ 3935 | ✅ |
| P8 | `4343338` | Chỉ JSDoc; `src/store` 64 test giữ xanh | ✅ | ✅ | ✅ 3866 | ✅ |
| P9 | `c6894ca` | Docs 04 (file mới ở features/tasks, `use-drive-picker.ts`, sửa dòng store lỗi thời), 06 (bỏ câu "drawer ẩn…") | — | — | — | — |

Cần kiểm tay ở configured (bước 7): bố cục lời mời kết nối Drive và khung chờ trong drawer hẹp; luồng Picker thật (chữ chờ, Hủy, câu lỗi); Esc khi Picker mở; liên kết mở tab mới.

## 4. Review code

Reviewer đã chạy: `layer-reviewer`, `typescript-reviewer`, `security-reviewer` trên `git diff develop...HEAD` (26 file). Không có CRITICAL.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | HIGH | `src/features/tasks/task-files-section.tsx` (`TaskFilesBody`, `PickControl`, `SpaceFileSelect`, `AttachedRow`) | Pha Picker (`usePickTaskFile`) và `pending` của `useTaskFiles` không loại trừ nhau theo hai chiều: lúc Picker đang nạp / chọn / gắn, ô chọn và nút X vẫn bật → POST / DELETE chồng lên POST của Picker; `aria-busy` của section không phản ánh lượt Picker. Đã xác nhận bằng đọc code: phase chỉ nằm trong `PickControl` | typescript |
| R2 | MEDIUM | `src/features/tasks/use-task-files.ts` (`run`, `useInvalidateTaskFiles`) | `invalidateQueries` không được await, `setPending(false)` chạy trước khi refetch xong → một vòng mạng nút đã mở lại mà dữ liệu cũ: bấm X lần nữa ra DELETE thứ hai (404), chọn lại file vừa gắn ra 409 | typescript |
| R3 | MEDIUM | `src/features/tasks/task-files-api.ts:100-103` (`deleteTaskFile`) | DELETE không có hạn chờ; treo thì `pending` không nhả, khoá cả ô chọn và Picker. `taskFileErrorMessage` cũng chưa có câu quá hạn cho `detach` | typescript |
| R4 | MEDIUM | `task-files-section.tsx` (`driveTargetId(file) ?? file.id`) | Lối tắt không suy được id đích gửi id lối tắt; nghi server không trả 409 | typescript, layer |
| R5 | MEDIUM | `docs/04-architecture.md` (mục domain `drive-files.ts`) | Chưa ghi `driveTargetId` | layer |
| R6 | MEDIUM | `docs/04-architecture.md` | Chưa ghi helper test `src/test/fake-picker.ts` (nếu 04 liệt kê từng file `src/test/`) | layer |
| R7 | LOW | `task-files-api.ts:80` | POST 201 mà body sai hình dạng → báo "không gắn được" dù đã gắn (danh sách vẫn đúng nhờ invalidate) | typescript |
| R8 | LOW | `use-task-files.ts` (`useTaskFileError`), `use-drive-picker.ts` | Hàm tạo câu lỗi có tác dụng phụ `router.refresh()`, chạy cả sau unmount | typescript |
| R9 | LOW | `use-drive-picker.ts:5,31` | Hook dùng chung import `AttachPhase` / `PICKER_INVALID_MESSAGE` từ `attach-doc-state` của hộp thoại | typescript |
| R10 | LOW | `task-drawer.tsx:152` | Dòng ternary dài 141 ký tự | layer |
| R11 | LOW | `task-files-api.ts` | Dùng `CREATE_DOC_TIMEOUT_CODE` cho luồng gắn file, tên dễ hiểu nhầm | layer |
| R12 | LOW | `task-files-api.ts` (`isTaskFileItem`) | Không kiểm `DRIVE_FILE_ID_PATTERN` cho `driveFileId` ở client (đã encode, chỉ là phòng thủ nhiều lớp) | security |
| R13 | LOW | test | Thiếu ca `cancel()` rồi `choose()` ngay; thiếu ca lối tắt không suy được id ở tầng drawer | typescript |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: `usePickTaskFile` nâng lên `TaskFilesBody`, `busy = pending \|\| phase !== "idle"` khoá nút X, ô chọn, nút Picker, `aria-busy` section. Test drawer +2 ca; đột biến `busy = files.pending` → đỏ, Picker không khoá khi pending → đỏ | `225c225` |
| R2 | đã sửa: `await` invalidate trong `finally` trước khi nhả `pending` / `running` (cả submit Picker). Test hook +2 ca (lần render đầu `pending` / pha về idle thì dữ liệu đã mới); đột biến bỏ await → đỏ. Hệ quả: nút khoá tới khi danh sách công việc tải lại xong | `225c225` |
| R3 | đã sửa: `deleteTaskFile` hạn 15 s (`TASK_FILE_DETACH_TIMEOUT_MS`), quá hạn → status 0 code timeout; câu quá hạn riêng cho bỏ gắn. Test api +3 ca, state +2; đột biến bỏ signal / bỏ nhánh detach → đỏ | `225c225` |
| R4 | bỏ qua: không tái hiện được — server quy lối tắt về file đích trước khi lưu (`attachTaskFile` trong `src/server/task-files.ts` gọi `resolveDriveTarget` ở `src/server/google/drive-target.ts`; docs 06), nên gửi id lối tắt của file đã gắn trả 409 `already_attached` đúng như kế hoạch | — |
| R5 | đã sửa: docs 04 dòng domain `drive-files.ts` ghi `driveTargetId` | `225c225` |
| R6 | bỏ qua: docs 04 không liệt kê từng file `src/test/` | — |
| R7–R13 | LOW, để sau (ghi ở mục 7 · Việc để sau) | — |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 3944/3944 · build ✅

## 6. Review lại

Vòng 1 (`git diff 61fbb99..HEAD`, cả ba reviewer): không có CRITICAL / HIGH; R1, R2, R3 sửa đúng hướng.

| # | Mức | File | Vấn đề | Reviewer | Xử lý |
|---|---|---|---|---|---|
| R14 | MEDIUM | `src/features/tasks/use-task-files.ts` (`run`, submit của `usePickTaskFile`) | Sau R2, nút chờ `invalidate()` (gồm cả khoá workspace) không có hạn chờ: GET treo / retry backoff / offline → khoá lâu, Picker pha `attaching` không có lối thoát; làm yếu R3 | cả ba | sửa ở vòng 2 |
| R15 | LOW | `use-task-files.ts` | `invalidate()` ném thì khoá không nhả (hiện thư viện không ném) | typescript | sửa cùng R14 |
| R16 | LOW | mục 5 dòng R4 | Dẫn chứng sai chỗ (`resolveDriveTarget` ở `server/google/drive-target.ts`) | layer | đã sửa |
| R17 | LOW | `use-task-files.ts:21` | Dòng comment ~170 ký tự | layer, typescript | sửa cùng R14 |
| R18 | LOW | `task-files-api.ts` | Đọc body lỗi ngoài `try` của timeout → `DOMException` thô (hiếm) | typescript | để sau |
| R19 | LOW | `use-task-files.ts` | Toast "Đã gắn" của Picker chạy sau refetch, `run()` trước refetch | typescript | để sau |
| R20 | LOW | `task-files-section.tsx` | Loại trừ R1 chỉ ở tầng UI, hai guard `running` không biết nhau | typescript | để sau |

Sửa vòng 2 (commit `84a7eff`): R14 chỉ chờ refetch khoá `["task-files", id]`, tối đa `TASK_FILES_REFRESH_WAIT_MS` = 5 s (`settleWithin`), khoá workspace invalidate chạy nền; R15 nhả khoá trong `finally` lồng; R17 ngắt dòng comment. Test hook +3 ca (GET treo → detach / Picker vẫn nhả khoá sau hạn; workspace treo không giữ khoá), cả 3 đỏ trên code trước; đột biến bỏ `Promise.race` → 2 đỏ, chờ cả khoá workspace → 1 đỏ. R15 không có test riêng (việc chờ không reject theo thiết kế). 4 lệnh: typecheck ✅ · lint ✅ · test ✅ 3947/3947 · build ✅

Vòng 2 (`git diff bf89e7a..84a7eff`, cả ba reviewer): không có CRITICAL / HIGH / MEDIUM. security, layer: không có phát hiện. typescript: 3 LOW — R15 không có test (lớp phòng thủ, việc chờ không reject theo thiết kế), `Promise.resolve().then` trong `invalidate` thiếu comment, refetch quá 5 s thì mở khoá trên danh sách cũ (bấm lại có thể ra 404 / 409; đánh đổi chấp nhận, R2 chỉ đảm bảo khi refetch xong trong 5 s). Để sau. → Sạch, sang bước 7.

## 7. Final

**Tóm tắt:** Ở chế độ `configured`, drawer công việc có phần "Tài liệu liên kết" (`task-files-section.tsx`) dùng ba route T028: xem file đã gắn (mở tab mới, `rel="noopener noreferrer"`, `url` chỉ nhận liên kết Drive HTTPS), bỏ gắn bằng nút X, gắn từ ô chọn file Drive của không gian (bỏ file đã gắn theo `driveTargetId`, kể cả lối tắt) hoặc bằng Google Picker (gửi thẳng `POST /api/tasks/[id]/files`, không tạo lối tắt). Đủ trạng thái tải / lỗi + Thử lại / rỗng / chưa kết nối Drive (vẫn xem và bỏ gắn được) / đang gửi (khoá chung Picker, ô chọn, nút X; `aria-busy`). Câu lỗi tiếng Việt riêng theo từng mã. Sau gắn / bỏ gắn chờ danh sách file tải lại (tối đa 5 s), dữ liệu workspace làm mới nền. Phần Picker của T018 được tách thành `use-drive-picker.ts` dùng chung, hộp thoại gắn file T018 không đổi hành vi (13 test giữ hành vi viết trước khi tách). Chế độ demo giữ `LinkedFiles` cũ.

**Tiêu chí nghiệm thu:** đạt cả 8 (đánh dấu ở mục 1), đều bằng test tự động. Chưa kiểm tay ở `configured` với tài khoản Google thật (xem Việc để sau).

**Tài liệu đã cập nhật:** 04 (file mới `features/tasks/task-files-*`, `use-task-files.ts`, `components/layout/use-drive-picker.ts`, `driveTargetId`, sửa dòng store lỗi thời về `capabilities`), 06 (ghi chú `linkedFileIds` / drawer). Không đổi 01, 02, 03 (không có biến môi trường, scope, schema mới).

**Merge vào develop:** commit `2451c20`, 2026-12-08

**Sheet nhiệm vụ:** dòng T82 chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo).

**Việc để sau:**
- Kiểm tay ở `configured`: bố cục lời mời kết nối Drive và khung chờ trong drawer hẹp; luồng Picker thật (chữ chờ, Hủy, câu lỗi); Esc khi Picker mở; liên kết mở tab mới; khoá nút khi đang gửi.
- LOW review: R7 (POST 201 sai hình dạng báo "không gắn được"), R8 (hàm tạo câu lỗi có tác dụng phụ `router.refresh()`), R9 (`use-drive-picker.ts` import `AttachPhase` / `PICKER_INVALID_MESSAGE` từ `attach-doc-state`), R10 (dòng ternary dài ở `task-drawer.tsx`), R11 (đổi tên `CREATE_DOC_TIMEOUT_CODE` thành mã timeout trung tính), R12 (kiểm `DRIVE_FILE_ID_PATTERN` ở `isTaskFileItem`), R13 (test `cancel()` rồi `choose()` ngay; test lối tắt không suy được id ở tầng drawer), R18 (đọc body lỗi DELETE ngoài `try` timeout), R19 (toast Picker sau refetch), R20 (loại trừ chỉ ở tầng UI), vòng 2: test cho R15, comment cho `Promise.resolve().then`.
- `GET /api/tasks/[id]/files` chưa có hạn chờ phía client (đang dựa vào hạn chờ 5 s khi chờ refetch).
- Ngoài phạm vi đã ghi: đồng bộ tên file (T85), dọn `TaskFile` khi file gốc bị xoá (T83), > 50 file (T86), làm mới Ctrl+K (T87).
