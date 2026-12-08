# T030 · Đẩy hạn chót công việc lên Google Calendar (calendar.events)

| | |
|---|---|
| Nhánh | `feat/T030-calendar-task-deadline` |
| Tạo từ | `develop` @ `8f849b3` |
| Trạng thái | done |
| Ngày tạo | 2026-12-08 |

Nguồn: sheet nhiệm vụ, dòng **T39** "(Tuỳ chọn) Đẩy hạn chót task lên Calendar (calendar.events)" (backlog B8).

## 1. Docs – yêu cầu

**Mục tiêu:** Ở chế độ `configured`, người dùng bật công tắc "Đẩy hạn chót lên Google Calendar" trong drawer công việc thì Taskeo tạo một sự kiện cả ngày trên lịch `primary` vào đúng ngày hạn chót; tắt thì xoá sự kiện. Sửa tên / hạn chót hoặc xoá công việc thì sự kiện đi theo. Quyền ghi lịch (`calendar.events`) xin thêm theo từng bước, chỉ khi người dùng cần.

**Hiện trạng (develop @ `8f849b3`):**
- `Task.calendarEventId String?` đã có trong schema và migration `init` — **không cần migration**. `taskFromRecord` suy `addToCalendar = calendarEventId !== null`.
- `GOOGLE_SCOPES.calendarEvents` đã khai ở `src/server/google/scopes.ts` nhưng chưa dùng ở đâu. `getGoogleConnections` chỉ trả `driveConnected` / `calendarConnected` (`calendar.readonly`).
- Drawer (`src/features/tasks/task-drawer.tsx`) có `CalendarToggle` chỉ hiện khi `capabilities.taskCalendar`; demo = `true` (chỉ lưu cờ trong localStorage), configured = `false` (T029 ẩn đi vì API chưa có). `PATCH /api/tasks/[id]` strict, không nhận `addToCalendar`.
- Đọc lịch (T020 / T021) đi qua `src/server/google/calendar-events.ts`: kiểm scope trước khi nạp `googleapis`, hạn 10 s, log an toàn, phân loại lỗi bằng `classifyDriveError`.

**Phạm vi:**
- Scope `calendar.events` xin theo từng bước: server action mới (cùng khuôn `connectGoogleCalendar`, gộp cả `calendar.readonly` để đọc lịch vẫn chạy); `getGoogleConnections` / `getViewer()` / `ViewerInfo` phía client thêm cờ `calendarEventsConnected` (chỉ boolean).
- Hàm Google mới ở `src/server/google/` (vd. `calendar-task-events.ts`): tạo / sửa / xoá sự kiện cả ngày trên lịch `primary` (`events.insert` / `events.patch` / `events.delete`), kiểm scope trước khi nạp `googleapis`, hạn 10 s, log một dòng an toàn, không log tiêu đề công việc.
- Hàm thuần ở `src/domain/` dựng body sự kiện từ công việc: `summary` = tên công việc, `start.date` = hạn chót, `end.date` = hạn chót + 1 ngày (Google exclusive), `extendedProperties.private.taskeoTaskId` = id công việc, `transparency: "transparent"` (không chặn lịch rảnh / bận).
- Route mới `PUT /api/tasks/[id]/calendar` (bật: chưa có sự kiện → tạo, đã có → cập nhật; trả `Task`) và `DELETE /api/tasks/[id]/calendar` (tắt: xoá sự kiện, `calendarEventId = null`; trả `Task`). Lỗi: 401 · 404 · 409 `code: "no_due_date"` công việc chưa có hạn chót · 403 `code: "calendar_events_not_connected"` chưa cấp quyền (gồm token bị thu hồi như T026) · 502 Google lỗi / quá hạn · 503 demo. Ghi DB có điều kiện để hai request đồng thời không tạo hai sự kiện cho một công việc (thua đua → xoá sự kiện thừa, best-effort).
- Đồng bộ khi sửa / xoá công việc đã có `calendarEventId` (best-effort, sau khi DB ghi xong, **không** làm PATCH / DELETE công việc thất bại): đổi `title` / `dueDate` → `events.patch`; `dueDate → null` → xoá sự kiện + `calendarEventId = null`; xoá công việc → xoá sự kiện. Sự kiện đã bị xoá phía Google (404 / 410, hoặc `events.patch` trả `status: "cancelled"`) → coi như đã tắt (`calendarEventId = null`); `PUT` khi sự kiện cũ đã mất thì tạo lại.
- Giao diện configured: `capabilities.taskCalendar = true`; `WorkspaceActions` thêm thao tác `setTaskCalendar(id, enabled)` (configured gọi PUT / DELETE, demo đổi cờ như cũ). Drawer: chưa cấp `calendar.events` → lời mời kết nối thay cho công tắc; chưa có hạn chót → công tắc bị khoá kèm câu "Đặt hạn chót trước"; đang gửi → khoá; lỗi → toast theo mã lỗi, công tắc về trạng thái server. Bỏ câu "Giai đoạn 4 mới tạo sự kiện thật…" ở configured.
- Demo giữ hành vi cũ (chỉ cờ cục bộ, không gọi API), câu chú thích nói rõ là demo.

**Ngoài phạm vi:**
- Sự kiện có giờ / nhắc nhở / chọn lịch khác `primary`.
- Đánh dấu sự kiện khi công việc xong (giữ nguyên sự kiện).
- Xoá sự kiện khi xoá **không gian / dự án** kéo theo công việc bị cascade (sự kiện mồ côi — ghi việc để sau).
- Đồng bộ ngược từ Google (người dùng sửa sự kiện trên Calendar).
- Bật lịch ngay trong hộp thoại tạo công việc; rate limit / cache (T73).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] `PUT /api/tasks/[id]/calendar` với công việc có hạn chót và đã cấp `calendar.events`: gọi `events.insert` lịch `primary` với sự kiện cả ngày `start.date = dueDate`, `end.date = dueDate + 1`, lưu `calendarEventId`, trả 200 `Task` có `addToCalendar: true` (unit test route + hàm server).
- [x] `PUT` khi đã có `calendarEventId` thì `events.patch`, không tạo sự kiện thứ hai; sự kiện cũ trả 404 / 410 thì tạo lại (test).
- [x] `DELETE /api/tasks/[id]/calendar` gọi `events.delete`, đặt `calendarEventId = null`, trả `addToCalendar: false`; sự kiện đã mất (404 / 410) vẫn 200 (test).
- [x] Lỗi: chưa có hạn chót → 409 `no_due_date` và **không** gọi Google; chưa cấp scope → 403 `calendar_events_not_connected` và **không** nạp `googleapis`; công việc của người khác / id sai → 404; Google lỗi / quá 10 s → 502 và DB không đổi; demo → 503 (test).
- [x] `PATCH /api/tasks/[id]` đổi `title` / `dueDate` của công việc đã bật lịch → `events.patch` với giá trị mới; `dueDate: null` → xoá sự kiện, `addToCalendar: false`; Google lỗi → PATCH vẫn 200 và log một dòng (test).
- [x] `DELETE /api/tasks/[id]` của công việc đã bật lịch → gọi `events.delete`; Google lỗi vẫn 204 (test).
- [x] `getViewer()` có `calendarEventsConnected`; server action kết nối gửi scope `calendar.readonly` + `calendar.events`, `redirectTo` chỉ nội bộ (test).
- [x] Drawer configured: chưa cấp quyền → nút "Kết nối Google Calendar" (không có công tắc); chưa có hạn chót → công tắc `disabled`; bật → gọi PUT, tắt → gọi DELETE; lỗi → toast và `aria-checked` theo server (test jsdom). Demo không gửi request nào (test).
- [x] Log không chứa tiêu đề công việc hay token (test khẳng định trường log).
- [x] 4 lệnh (typecheck, lint, test, build) xanh.
- [x] Kiểm thật trên dev (configured): bật công tắc → sự kiện xuất hiện trên Google Calendar đúng ngày; đổi hạn chót → sự kiện dời theo; tắt → sự kiện mất. (Cần thêm scope `calendar.events` vào consent screen — người dùng làm trên Google Cloud Console.)

**Tài liệu bị ảnh hưởng:** 02 Google (scope `calendar.events`, consent screen, luồng kết nối) · 04 kiến trúc (file mới) · 06 API (route `/api/tasks/[id]/calendar`, mã lỗi mới, đồng bộ trong PATCH / DELETE) · 03 DB (ghi chú `calendarEventId` đã dùng).

## 2. Kế hoạch từng phần

Lập bởi `planner` (2026-12-08). Không phần nào chung file với phần khác.

| Phần | Việc | File | Agent | Test cần viết (ca chính · đột biến phải làm test đỏ) |
|---|---|---|---|---|
| P1 | Hàm thuần dựng body sự kiện cả ngày + mã lỗi; request PUT / DELETE lịch; bản lạc quan `dueDate: null` → `addToCalendar: false` | tạo `src/domain/calendar-task-event.ts` (`buildTaskCalendarEvent`, kiểu body không import googleapis, `NO_DUE_DATE_CODE`, `CALENDAR_EVENTS_NOT_CONNECTED_CODE`, `end` = `addIsoDays(+1)`); sửa `src/domain/workspace-sync.ts` (thêm `"PUT"`, `setTaskCalendarRequest`, `applyTaskChanges`, sửa comment cũ) | feature-builder | `calendar-task-event.test.ts`: summary / start / end / `transparency` / `taskeoTaskId`; qua năm, 29/02, 28/02→01/03; không mutate. Đột biến: `end = dueDate`, bỏ `transparency`. `workspace-sync.test.ts`: true → PUT, false → DELETE `/api/tasks/<id mã hoá>/calendar`, không body. Đột biến: đảo PUT/DELETE, bỏ `encodeURIComponent` |
| P2a | Cờ `calendarEventsConnected` + server action `connectGoogleCalendarEvents` (xin `calendar.readonly` + `calendar.events`) | sửa `src/server/google/granted-scopes.ts`, `src/server/auth/session.ts`, `src/server/auth/actions.ts` | google-integrator | `granted-scopes.test.ts` (chỉ events / read+events / scope `…/auth/calendar` → false / chuỗi con → false; đột biến: cờ đọc nhầm `calendarRead`); `session.test.ts` (7 trường, demo false); `actions.test.ts` (scope đủ, `redirectTo` ngoài → `/`, chưa đăng nhập → `/login`, demo → `/`, `connectGoogleCalendar` cũ không đổi; đột biến: bỏ readonly) |
| P2b | Hàm Google ghi sự kiện: kiểm scope trước khi nạp googleapis, một hạn 10 s cho cả patch → insert, không ném, log một dòng an toàn | tạo `src/server/google/calendar-task-events.ts` (`upsertTaskCalendarEvent`, `patchTaskCalendarEvent`, `deleteTaskCalendarEvent` → `ok \| gone \| not_connected \| error`; patch xin `fields: "id,status"`, `cancelled` = `gone`); sửa comment "chỉ đọc" ở `calendar-events.ts` | google-integrator | `calendar-task-events.test.ts`: chưa scope → không gọi client; insert lịch `primary` đúng body; có id → patch, không insert; patch 404 / 410 / `cancelled` → insert; delete 404 / 410 → `gone`; revoked → `not_connected` không log; 500 / quá hạn → `error` + log `{userId, op, error, status}` không có title / token. Đột biến: bỏ kiểm scope, 410 thành error, bỏ nhánh cancelled, log cả body |
| P3 | Điều phối DB + Google: bật, tắt, đồng bộ sau PATCH, xoá công việc kèm sự kiện; ghi có điều kiện, bù khi thua đua | tạo `src/server/task-calendar.ts` (`enableTaskCalendar`, `disableTaskCalendar`, `syncTaskCalendarAfterUpdate`, `deleteTaskWithCalendarEvent`; deps tiêm, mặc định import động); không sửa `tasks.ts` | api-builder | `task-calendar.test.ts`: not_found / no_due_date không gọi Google; not_connected / error không ghi DB; `updateMany` có `calendarEventId: null \| cũ` + `dueDate: {not: null}`; thua đua → xoá sự kiện mới; disable ok / gone → null, error → DB giữ; sync chỉ khi đổi title / dueDate, dùng giá trị đọc lại, dueDate null → xoá + null, lỗi → trả Task, không ném; delete Google lỗi vẫn true. Đột biến: bỏ điều kiện `calendarEventId`, bỏ xoá bù, sync trả task cũ |
| P4 | Route `PUT` / `DELETE /api/tasks/[id]/calendar`; nối sync vào `PATCH` và xoá vào `DELETE /api/tasks/[id]` | tạo `src/app/api/tasks/[id]/calendar/route.ts` (+ test); sửa `src/app/api/tasks/[id]/route.ts` (+ test) | api-builder | 401; 503 demo không import server; id sai / not_found → 404; 409 `no_due_date`; 403 `calendar_events_not_connected`; 502; 200 Task. PATCH trả kết quả sync, không sync khi 400 / 404; DELETE qua hàm mới. Đột biến: PATCH trả `result.task`, đảo 403 ↔ 502 |
| P5 | Store: `setTaskCalendar(id, enabled)`, configured bật `taskCalendar` | sửa `src/store/workspace-context.ts`, `workspace-api-provider.tsx` (`serialKey: task:<id>`, không lạc quan), `workspace-store.ts` / provider demo | api-builder | `workspace-provider.hook.test.tsx`: true → PUT, false → DELETE, trả Task; 409 → `{ok:false, status, code}`, `onError` một lần; xếp hàng sau PATCH cùng công việc; demo không fetch. Đột biến: bỏ `serialKey`, demo gọi fetch |
| P6 | Drawer: lời mời kết nối, khoá khi chưa có hạn chót / đang gửi, `aria-checked` theo server, chú thích demo | sửa `src/components/layout/ui-context.tsx` (`ViewerInfo`), `src/test/render.tsx`, 4 fixture test có ViewerInfo, `calendar-connect-prompt.tsx` (câu "không tạo sự kiện" chỉ đúng với readonly); tạo `src/features/tasks/task-calendar-state.ts`, `task-calendar-section.tsx`; sửa `task-drawer.tsx` | feature-builder | `task-calendar-state.test.ts`: demo luôn ready; configured chưa cấp → connect (trước no_due); không hạn → no_due; pending. `task-drawer.hook.test.tsx`: tách ca cũ (lịch hiện, tài liệu liên kết vẫn ẩn); nút kết nối, `disabled` + "Đặt hạn chót trước", PUT / DELETE, lỗi → toast một lần + `aria-checked` theo server, demo không request. Đột biến: bỏ `disabled`, `aria-checked` lạc quan, drawer notify thêm |
| P7 | Tài liệu 02, 03, 04, 06 | `docs/` | tự làm | — |

Thứ tự: đợt 1 **P1 ∥ P2a** → đợt 2 **P2b ∥ P5** → đợt 3 **P3 ∥ P6** → đợt 4 **P4** → P7.

**Quyết định đã chốt trong kế hoạch** (người dùng có thể đổi khi duyệt):
- Đặt `dueDate = null` mà xoá sự kiện lỗi → vẫn `calendarEventId = null` (không để công việc "bật lịch" mà không có hạn); sự kiện có thể mồ côi, log một dòng.
- `DELETE /api/tasks/[id]/calendar` khi token bị thu hồi / mất scope → vẫn xoá `calendarEventId` và trả 200 (người dùng tắt được công tắc), sự kiện có thể còn trên Google, log một dòng. Google lỗi khác → 502, DB giữ nguyên.
- Khoá "chưa có hạn chót" chỉ áp ở configured; demo giữ hành vi cũ.
- Đồng bộ trong PATCH / DELETE công việc chạy `await` ngay trong route (dễ test, PATCH có thể chậm tới 10 s, UI lạc quan che được); không dùng `after()`.
- Tự sinh `id` sự kiện (base32hex) khi insert. *Thu hẹp sau review (R1):* id sinh mới mỗi lần gọi và không lưu trước insert, nên chỉ chống trùng khi cùng một id bị gửi lại; insert quá hạn nhưng đã tới Google rồi bấm lại vẫn có thể ra sự kiện thứ hai (việc để sau).

Rủi ro / phụ thuộc:
- `calendar.events` là scope nhạy cảm: người dùng phải thêm vào consent screen trên Google Cloud Console (app đang Testing) trước bước kiểm thật.
- Granular consent: bỏ tick `calendar.events` → drawer mời kết nối mãi; chỉ có events mà không có readonly → sidebar coi như chưa kết nối Calendar. Ghi việc để sau.
- Đua hai PUT: ghi có điều kiện + xoá bù ở server, `serialKey` ở client.
- Sự kiện cả ngày theo ngày UTC của cột `dueDate` (cùng quy ước `dueDateToDb` / `dueDateFromDb`), không gửi `timeZone`, không đọc đồng hồ.
- Toast hai lần: provider đã `onError → notify`, drawer chỉ rẽ nhánh theo `code`.

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-08, giữ nguyên các quyết định đã chốt) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `495edf8` | +21 (`calendar-task-event.test.ts` 17, `workspace-sync.test.ts` 4); đột biến M1–M8 (end = dueDate, bỏ transparency, đảo PUT/DELETE, bỏ encodeURIComponent, bỏ addToCalendar=false, thêm body, bỏ ký tự cuối base32hex, bỏ kiểm độ dài id) đều đỏ | ✅ | ✅ | ✅ 3605 | ✅ |
| P2a | `2001b11` | +20 (granted-scopes 8, session 2, actions 10); đột biến: cờ đọc nhầm `calendarRead`, bỏ readonly khỏi action mới, action cũ xin thêm events, getViewer bỏ cờ, demo bật cờ — đều đỏ | ✅ | ✅ | ✅ 3605 | ✅ |
| P2b | `161feca` | +36 (`calendar-task-events.test.ts`); đột biến: bỏ kiểm scope (4 đỏ), 410 thành error (3), bỏ nhánh cancelled (2), log `error.config.data` (4) | ✅ | ✅ | ✅ 3648 | ✅ |
| P5 | `c1189d1` | +7 (hook 5, api 2); đột biến: bỏ `serialKey`, demo gọi fetch, cập nhật lạc quan — đều đỏ. `API_CAPABILITIES.taskCalendar` tạm giữ `false`, P6 bật cùng drawer | ✅ | ✅ | ✅ 3648 | ✅ |
| P3 | `a489c0c` | +38 (`task-calendar.test.ts`); đột biến: bỏ `calendarEventId` khỏi where (2 đỏ), bỏ xoá bù (3), sync trả task cũ khi dueDate null (3), không bỏ id khi delete lỗi (1), disable coi not_connected là error (2) | ✅ | ✅ | ✅ 3704 | ✅ |
| P6 | `9e2a867` | +19 (`task-calendar-state.test.ts` 12, `task-drawer.hook.test.tsx` +7); đột biến: bỏ `disabled` khi không hạn, `aria-checked` lạc quan, drawer notify thêm, bỏ `router.refresh()` — đều đỏ. Bật `API_CAPABILITIES.taskCalendar` | ✅ | ✅ | ✅ 3704 | ✅ |
| P4 | `f683e8e` | +28 (`calendar/route.test.ts` 26, `[id]/route.test.ts` +2); đột biến: PATCH trả `result.task` (1 đỏ), đảo 403 ↔ 502 (3), DELETE gọi `deleteTask` cũ (4) | ✅ | ✅ | ✅ 3732 | ✅ |

P7 (tài liệu) làm ở bước 7 cùng các tài liệu đánh số.

Ghi chú môi trường (đợt 1): `node_modules/@testing-library` bị thiếu dù có trong lockfile → `npm install` (bỏ thay đổi metadata của `package-lock.json`); `prisma generate` ở postinstall lỗi EPERM vì một tiến trình node khác giữ engine, client đã sinh từ trước vẫn dùng được (schema không đổi).

## 4. Review code

Reviewer đã chạy (2026-12-08, `git diff develop...HEAD` @ `116e225`): `layer-reviewer`, `typescript-reviewer`, `security-reviewer`. Không có CRITICAL / HIGH.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/server/google/calendar-task-events.ts` (`insertEvent`), comment `src/domain/calendar-task-event.ts:62`, quyết định ở mục 2 | Id sự kiện sinh mới **mỗi lần gọi** và không lưu trước `events.insert`: insert tới Google nhưng phản hồi quá 10 s → 502, người dùng bấm lại → sự kiện thứ hai, sự kiện đầu mồ côi. Comment và quyết định "quá hạn rồi thử lại không tạo hai sự kiện" sai với code | typescript |
| R2 | MEDIUM | `src/server/task-calendar.ts:130-137` (`enableTaskCalendar`) | Thua đua (`count 0`) vì hạn chót bị xoá ở tab khác → xoá bù rồi vẫn trả 200 với `addToCalendar: false`, không toast; công tắc lặng lẽ về tắt | typescript |
| R3 | MEDIUM | `src/app/api/tasks/[id]/route.ts` (PATCH) + `src/server/task-calendar.ts` (sync) | PATCH công việc đã bật lịch `await` Google tới 10 s; nhiều PATCH song song giữ worker 10 s mỗi cái — ghi DB rẻ nay có đuôi dài | security |
| R4 | LOW | `src/server/task-calendar.ts` (`syncStoredEvent`, nhánh patch) | `patchEvent` trả `not_connected` → trả task cũ, không ai log (module Google im với not_connected); sự kiện lệch mà không dấu vết | typescript, layer |
| R5 | LOW | `src/server/task-calendar.ts:216-226` (`deleteTaskWithCalendarEvent`) | Bỏ qua kết quả `deleteEvent`; `not_connected` → sự kiện mồ côi không log (disable thì có `logEventMaybeOrphaned`) | security |
| R6 | LOW | `src/server/task-calendar.ts:176-188` (sync, `dueDate = null`) | Xoá sự kiện trả `error` → DB bỏ id (đúng quyết định) nhưng không log ngữ cảnh mồ côi | security |
| R7 | LOW | `src/features/tasks/task-calendar-section.tsx:57-62` | `setPending(false)` không trong `finally`: action ném → công tắc khoá tới khi remount | typescript, layer |
| R8 | LOW | `src/server/task-calendar.ts:126, 184` | PUT dựng body từ title đọc trước khi gọi Google; PATCH đổi title chen giữa và patch xong trước → Google giữ title cũ | typescript |
| R9 | LOW | `src/domain/calendar-task-event.ts:39`, `src/domain/validation.ts:31` | `dueDate = 9999-12-31` → `end.date = 10000-01-01` → Google 400 → PUT luôn 502 không rõ lý do | typescript |
| R10 | LOW | `src/store/workspace-context.ts:94,100` | `capabilities.taskCalendar` nay `true` ở cả hai chế độ → cờ chết | layer |
| R11 | LOW | `src/features/tasks/task-calendar-section.tsx:19-27` | Chuỗi hiển thị khai cứng (không gắn enum) | layer |
| R12 | LOW | `src/app/api/tasks/[id]/calendar/route.ts` | PUT / DELETE không kiểm Origin — bằng khuôn route ghi sẵn có (cookie Lax, CORS cần preflight) | security |
| R13 | LOW | `src/server/auth/actions.ts` | `calendar.events` cho ghi mọi lịch, code chỉ ghi `primary`; đây là scope hẹp nhất cho việc cần làm | security |

## 5. Fix bug

Commit trước bước 5: `e92b3dc`.

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | sửa nhẹ: comment ở `calendar-task-events.ts` (`insertEvent`, `upsertTaskCalendarEvent`) và `calendar-task-event.ts` nói đúng giới hạn — 409 chỉ chống trùng khi cùng một id bị gửi lại; insert quá hạn nhưng đã tới Google rồi bấm lại vẫn có thể ra sự kiện thứ hai. Quyết định "tự sinh id … không tạo hai sự kiện" ở mục 2 được thu hẹp như vậy; sửa đủ (lưu id dự kiến trước insert) ghi vào việc để sau | `fb7955c` |
| R2 | đã sửa: thua đua mà công việc đọc lại không còn hạn chót → `no_due_date` (409, client toast); test + đột biến | `fb7955c` |
| R3 | đã sửa: đồng bộ best-effort (patch / xoá khi sửa công việc, xoá khi xoá công việc) dùng hạn `CALENDAR_SYNC_TIMEOUT_MS = 4000`; bật / tắt giữ 10 s | `fb7955c` |
| R4 | đã sửa: sync patch `not_connected` / `error` → một dòng warn `{userId, taskId, op: "sync"}` | `fb7955c` |
| R5 | đã sửa: xoá công việc mà xoá sự kiện `not_connected` / `error` → log mồ côi (rộng hơn đề xuất: cả `error`, để nhất quán với R6) | `fb7955c` |
| R6 | đã sửa: sync `dueDate = null` xoá lỗi → log mồ côi kèm `reason` | `fb7955c` |
| R7 | đã sửa: `try / finally` mở khoá công tắc, lỗi ném vẫn lan ra (khuôn `use-pending.ts`); test tạm thay listener `unhandledRejection` của process | `fb7955c` |
| R8 | để sau: PUT và PATCH đổi tên đua nhau → Google giữ tên cũ | — |
| R9 | để sau: `dueDate` năm 9999 → 502 | — |
| R10 | để sau: cờ `taskCalendar` nay luôn `true` (giữ vì `taskFileLinks` vẫn theo chế độ, cấu trúc capabilities còn dùng) | — |
| R11 | bỏ qua: chuỗi không gắn enum, không thuộc `domain/labels.ts` | — |
| R12 | bỏ qua: bằng khuôn route ghi sẵn có; kiểm Origin chung cho mọi route ghi là việc riêng | — |
| R13 | bỏ qua: scope hẹp nhất cho việc ghi `primary` | — |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 140 file / 3746 test (chạy 2 lần, không chập chờn) · build ✅. Test thêm: `task-calendar.test.ts` +13 (đột biến M1–M8 đều đỏ), `task-drawer.hook.test.tsx` +1 (bỏ `finally` / thêm `catch {}` đều đỏ).

## 6. Review lại

Vòng 1 (2026-12-08, `git diff e92b3dc..HEAD -- src`, commit `fb7955c`; cùng ba reviewer): R1–R7 xác nhận đã sửa đúng, R8–R13 khớp mục 5. Không có CRITICAL / HIGH.

| # | Mức | Vấn đề | Xử lý |
|---|---|---|---|
| N1 | MEDIUM | Mục 2 còn câu quyết định cũ về id sự kiện, lệch comment đã sửa | đã sửa chữ ở mục 2 (docs, bước 7) |
| N2 | MEDIUM | `enableTaskCalendar`: sự kiện đã có trong DB, tab khác xoá hạn chót đúng lúc PUT patch → `updateMany` 0, DB vẫn trỏ đúng id nên `discardLosingEvent` không xoá; trả `no_due_date` nhưng sự kiện + `calendarEventId` còn (bình thường sync của PATCH bên kia đã xoá; chỉ lệch khi sync đó lỗi) | để sau: đua hiếm, chỉ còn khi sync của PATCH bên kia cũng lỗi |
| N3 | LOW | Test R7 gỡ mọi listener `unhandledRejection` rồi khôi phục | bỏ qua: khôi phục trong `finally`, file test chạy worker riêng |
| N4 | LOW | Test R7: `waitFor` ~1 s có thể chậm trên máy yếu | bỏ qua: 2 lần chạy toàn bộ không chập chờn |

Sạch → `7-final`.

## 7. Final

**Tóm tắt:** Ở chế độ `configured`, drawer công việc có công tắc "Đẩy hạn chót lên Google Calendar". Bật thì `PUT /api/tasks/[id]/calendar` tạo một sự kiện cả ngày (`start.date` = hạn chót, `end.date` = hạn chót + 1, `transparency: transparent`, `extendedProperties.private.taskeoTaskId`) trên lịch chính, id sự kiện do server sinh (base32hex, 26 ký tự) và lưu vào `Task.calendarEventId`. Tắt thì `DELETE` xoá sự kiện; 404/410 từ Google coi như đã xoá. PATCH công việc đổi tên / hạn chót thì sửa sự kiện; bỏ hạn chót hoặc xoá công việc thì xoá sự kiện; đồng bộ này không bao giờ làm hỏng việc lưu công việc (timeout 4 s, ghi DB có điều kiện, xoá bù khi thua race). Quyền `calendar.events` xin tăng dần bằng `connectGoogleCalendarEvents` từ nút trong drawer; chưa có hạn chót thì công tắc bị khoá (API trả 409 `no_due_date`), chưa cấp quyền thì 403 `calendar_events_not_connected` và giao diện tải lại cờ quyền. Demo vẫn chỉ lưu cờ, không gọi API. Test 3564 (sau T029) → 3746 (140 file).

**Tiêu chí nghiệm thu:** cả 11 đạt (đánh dấu ở mục 1). Kiểm thật 2026-12-08 trên `next dev` cổng 3000 (configured, đã đăng nhập Google trong browser pane):
- Trước khi cấp quyền: drawer công việc "T030 thử lịch" hiện nút "Kết nối Google Calendar" kèm dòng cần quyền `calendar.events`. Nút "Kết nối Google Calendar" ở trang chủ chỉ xin `calendar.readonly` (đúng thiết kế) — sau lần đó `Account.scope` vẫn chưa có `calendar.events`. Bấm nút trong drawer → callback OAuth có `calendar.events`, `Account.scope` có scope mới, drawer đổi sang công tắc.
- Đặt hạn chót 2026-12-15, bật công tắc → `PUT …/calendar` 200 (1,7 s); DB có `calendarEventId` (26 ký tự); `GET /api/calendar/events` (đọc từ Google) trả sự kiện "T030 thử lịch", cả ngày, 2026-12-15.
- Đổi hạn chót sang 2026-12-17 → `PATCH` 200 (1,2 s); Google trả cùng id sự kiện, ngày 2026-12-17 (sửa tại chỗ, không tạo bản thứ hai).
- Tắt công tắc → Google không còn sự kiện nào "T030" trong tuần 14–20/12; DB `calendarEventId` = null; công tắc `aria-checked="false"`.
- Công việc thử "T030 thử lịch" còn lại trong DB (không có sự kiện lịch).
- **Không kiểm thật:** đổi tên công việc → tiêu đề sự kiện đổi, bỏ hạn chót / xoá công việc → sự kiện mất, quyền bị thu hồi (dựa vào test `task-calendar.test.ts`, `calendar/route.test.ts`); chế độ demo trên trình duyệt (dựa vào test drawer).

**Tài liệu đã cập nhật:** `docs/02-google-cloud.md` (scope `calendar.events`, mục "Đẩy hạn chót công việc lên Google Calendar (T030)"), `docs/03-database.md` (`Task.calendarEventId`), `docs/04-architecture.md` (task-calendar, calendar-task-events, calendar-task-event, actions, granted-scopes, route mới, `WorkspaceActions` 12 thao tác), `docs/06-api.md` (`PUT` / `DELETE /api/tasks/[id]/calendar`, đồng bộ khi PATCH / DELETE, mã lỗi), `docs/tasks/README.md`.

**Merge vào develop:** commit `85025a4`, ngày 2026-12-08

**Sheet nhiệm vụ:** dòng T39 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- R1: lưu id sự kiện dự kiến trước khi insert, để insert quá hạn rồi bấm lại không sinh sự kiện thứ hai.
- N2: race hiếm khi bỏ hạn chót đồng thời với bật lịch có thể để lại sự kiện.
- Xoá không gian / dự án (cascade) không xoá sự kiện của công việc bên trong.
- R8 race tiêu đề giữa PUT và PATCH; R9 hạn chót năm 9999 → 502; R10 cờ `capabilities.taskCalendar` giờ luôn true (dọn cờ chết).
- Granular consent: cấp `calendar.events` mà bỏ `calendar.readonly` thì sidebar báo chưa kết nối lịch.
- Rate limit cho route lịch (dòng T73); giảm log cảnh báo.
- Nút "Kết nối Google Calendar" ở trang chủ chỉ xin quyền đọc — cân nhắc gộp xin luôn `calendar.events` nếu người dùng thấy rối.
