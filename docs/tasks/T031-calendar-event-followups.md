# T031 · Sự kiện hạn chót trên Google Calendar: chống trùng, xoá theo không gian, sửa race

| | |
|---|---|
| Nhánh | `fix/T031-calendar-event-followups` |
| Tạo từ | `develop` @ `8f0114f` |
| Trạng thái | done |
| Ngày tạo | 2026-12-08 |

Nguồn: không có dòng trong sheet (người dùng đề nghị làm luôn các "Việc để sau" của T030).

## 1. Docs – yêu cầu

**Mục tiêu:** Đóng các lỗ còn lại của T030 (đẩy hạn chót công việc lên Google Calendar): bấm lại sau khi tạo sự kiện quá hạn không được sinh sự kiện thứ hai; xoá không gian không để lại sự kiện mồ côi; hai race N2 / R8; dọn cờ chết R10.

**Phạm vi:**
- **R1 – id sự kiện xác định theo công việc.** Thay id ngẫu nhiên mỗi lần gọi bằng id suy ra từ `(userId, taskId)` (SHA-256 → 16 byte đầu → base32hex 26 ký tự, qua `calendarEventIdFromBytes`). Khi bật lịch (`upsertTaskCalendarEvent`):
  - có id đã lưu → `events.patch` id đó như cũ; mất (404 / 410 / `cancelled`) → sang bước dưới;
  - với id xác định: `events.patch` kèm `status: "confirmed"` (khôi phục sự kiện đã huỷ của chính công việc này và cập nhật body); 404 / 410 → `events.insert` với id đó; insert 409 (lần gọi trước đã tạo, hoặc request song song) → patch-khôi phục lại một lần.
  - Đồng bộ sau PATCH công việc (`patchTaskCalendarEvent`) **không** gửi `status` → sự kiện người dùng tự xoá trên Google vẫn là `gone`, không bị hồi sinh.
- **Xoá không gian:** `DELETE /api/spaces/[id]` đọc trước các công việc của không gian có `calendarEventId`, xoá không gian (cascade), rồi xoá sự kiện best-effort: song song theo lô nhỏ, mỗi lời gọi hạn `CALENDAR_SYNC_TIMEOUT_MS`, tổng ngân sách có giới hạn; phần không kịp / lỗi → log một dòng (số lượng), không làm hỏng việc xoá. Kết quả route không đổi (204 / 404).
- **N2:** `enableTaskCalendar` thua đua vì hạn chót bị xoá đồng thời mà DB vẫn trỏ đúng sự kiện → xoá sự kiện (best-effort) và bỏ `calendarEventId` có điều kiện, trả `no_due_date`.
- **R8:** sau khi `enableTaskCalendar` ghi id thành công, nếu tên / hạn chót đọc lại khác giá trị đã gửi Google → `patchEvent` thêm một lần (hạn `CALENDAR_SYNC_TIMEOUT_MS`, best-effort; hạn chót đã thành `null` → xử lý như N2).
- **R10:** bỏ `capabilities.taskCalendar` (luôn `true` ở cả hai chế độ); drawer luôn hiện `TaskCalendarSection`.

**Ngoài phạm vi:**
- Xoá dự án: công việc giữ lại với `projectId = null` (`onDelete: SetNull`) nên sự kiện vẫn đúng — không cần sửa (ghi chú T030 nói "dự án" là sai).
- R9 (hạn chót năm 9999 → 502): không tái hiện được, input API đã chặn năm ngoài 1900–2100 (`projectDueDateSchema`). Chỉ dữ liệu cũ trong DB mới có thể chạm — bỏ qua.
- Granular consent (`calendar.events` không kèm `calendar.readonly`), gộp nút kết nối ở trang chủ, rate limit (T73), giảm log.
- Xoá tài khoản người dùng (cascade) — không có luồng trong app.
- Đổi lược đồ DB: không cần (id xác định không phải lưu trước).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Id sự kiện cho cùng `(userId, taskId)` luôn giống nhau, khác nhau giữa hai công việc / hai user, hợp lệ theo `isCalendarEventId` (test thuần).
- [x] Bật lịch khi chưa có id lưu: insert lần đầu "đã tới Google nhưng quá hạn" rồi bật lại → lần sau patch-khôi phục cùng id, **không** insert id khác (test module Google).
- [x] Patch-khôi phục gửi `status: "confirmed"`; patch đồng bộ không gửi `status` và vẫn trả `gone` cho sự kiện `cancelled` (test).
- [x] Insert 409 → patch-khôi phục lại một lần; vẫn lỗi → `error` (test).
- [x] Xoá không gian xoá sự kiện của mọi công việc trong đó có `calendarEventId`; Google lỗi / quá hạn / chưa kết nối không làm route lỗi; vượt ngân sách → dừng gọi và log số còn lại (test).
- [x] N2 và R8 có test tái hiện (fail trước khi sửa).
- [x] Không còn `capabilities.taskCalendar`; test drawer vẫn xanh.
- [x] typecheck · lint · test · build xanh.
- [x] Kiểm thật trên dev (configured): bật → tắt → bật lại cùng một công việc → sự kiện xuất hiện lại với **cùng id**; xoá không gian chứa công việc bật lịch → sự kiện mất trên Google.

**Tài liệu bị ảnh hưởng:** 02 Google (id sự kiện, khôi phục, xoá theo không gian) · 04 kiến trúc · 06 API (`DELETE /api/spaces/[id]` xoá sự kiện).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | R1: id xác định + patch-khôi phục / insert / 409 trong `upsertTaskCalendarEvent`; dep `eventIdBytes(userId, taskId)` thay `randomEventIdBytes`; sửa comment domain | `src/server/google/calendar-task-events.ts` (+test), `src/domain/calendar-task-event.ts` (comment) | google-integrator | id xác định / khác nhau; patch-khôi phục trước insert; 409 → patch lại; sync không gửi `status` |
| P2 | N2, R8 trong `enableTaskCalendar`; `deleteSpaceWithCalendarEvents` (lô, ngân sách, log); route `DELETE /api/spaces/[id]` gọi hàm mới | `src/server/task-calendar.ts` (+test), `src/app/api/spaces/[id]/route.ts` (+test) | api-builder | N2, R8 tái hiện; xoá không gian gọi delete cho từng id, lỗi không ném, vượt ngân sách dừng; route vẫn 204 / 404 |
| P3 | R10: bỏ `capabilities.taskCalendar` | `src/store/workspace-context.ts`, `src/features/tasks/task-drawer.tsx`, test liên quan | feature-builder | test drawer / provider cập nhật |
| P4 | Tài liệu 02 / 04 / 06 | `docs/` | tự làm | — |

P1, P2, P3 khác file nhau, chữ ký `TaskCalendarDeps` không đổi → giao song song.

Rủi ro / phụ thuộc:
- Hành vi Google khi patch sự kiện đã xoá với `status: "confirmed"` (khôi phục) và insert id đã xoá (409) cần kiểm thật trên dev (tiêu chí cuối).
- Sự kiện cũ (id ngẫu nhiên đã lưu) vẫn dùng id cũ; chỉ khi mất mới chuyển sang id xác định.

Duyệt kế hoạch: ☐ chờ · ☐ người dùng đã duyệt (ngày) · ☑ bỏ qua — người dùng nói "làm luôn" (2026-12-08)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P3 | `8ed3017` | sửa 2 kỳ vọng capabilities (workspace-provider.hook) | ✓ | ✓ | ✓ (119 test vùng store / tasks) | — (chạy chung cuối bước) |
| P1 | `84fa5e4` | calendar-task-events.test.ts 36 → 45 (id xác định, khôi phục trước insert, 409 → khôi phục lại, kịch bản quá hạn rồi bấm lại, sync không gửi `status`); 8 mutation đều bị bắt | ✓ | ✓ | ✓ | — |
| P2 | `d757a49` | task-calendar.test.ts +18 (N2 5, R8 8, xoá không gian 7 + wiring), spaces route test; đỏ trước khi sửa, 17 mutation đều bị bắt | ✓ | ✓ | ✓ | ✓ |
| P4 | `4a749e6` | — (docs 02 / 04 / 06) | | | | |

Sau P1–P3: typecheck ✓ · lint ✓ · test 140 file / 3777 ✓ · build ✓.

Kiểm thật sớm (2026-12-08, `next dev` configured, công việc "T030 thử lịch", hạn chót 17/12) để chặn rủi ro lớn nhất trước review: bật → Google có sự kiện id `rcsj77…` (id xác định); tắt → hết sự kiện; bật lại → sự kiện xuất hiện lại với **cùng id** (patch-khôi phục `status: "confirmed"` chạy được trên Google thật); PUT / DELETE đều 200, log server không có cảnh báo.

## 4. Review code

Reviewer đã chạy: `layer-reviewer`, `typescript-reviewer`, `security-reviewer` (song song trên `git diff develop...HEAD`). Không có CRITICAL / HIGH. Layer: import tĩnh `@/server/spaces` trong `task-calendar.ts` chấp nhận được (mọi route import `task-calendar` động; `spaces.ts` chỉ nạp `googleapis` động). Security: id xác định không khai thác được (id theo từng lịch, mọi lời gọi bằng token của chính user, `calendarEventId` không nhận từ input); phân quyền xoá không gian đúng; log không lộ tiêu đề / id / token.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/server/task-calendar.ts` `deleteEventsInChunks` | Ngân sách 8 s chỉ kiểm trước mỗi lô; lô bắt đầu ở 7,99 s còn chạy thêm tới 4 s → DELETE không gian ~12 s sau khi đã xoá DB; host giới hạn 10 s có thể cắt hàm, người dùng thấy lỗi dù đã xoá | typescript, layer (LOW) |
| R2 | LOW | `docs/04-architecture.md`, `docs/02` | "ngân sách 8 s" chưa nói rõ cách tính | layer |
| R3 | LOW | `src/server/task-calendar.ts` `deleteSpaceWithCalendarEvents` | Đọc rồi mới xoá, không atomic: công việc bật lịch trong khe giữa hai bước → sự kiện mồ côi | typescript, layer, security |
| R4 | LOW | `src/server/task-calendar.ts` `deleteEventQuietly` | `catch {}` nuốt lỗi ném, không log tên lỗi (đếm vào `failed` của dòng log tổng) | typescript |
| R5 | LOW | `deleteEventsInChunks` + `calendar-task-events.ts` `getCalendar` | 5 lời gọi song song, mỗi cái tự `getGoogleAuth` → token hết hạn thì tới 5 lần refresh / ghi token cùng lúc | typescript |
| R6 | LOW | `src/server/task-calendar.ts` `patchIfChangedSince` | R8 đọc ở T1, PATCH khác ghi + sync ở T2, patch của R8 gửi giá trị T1 → sự kiện lệch tới lần sửa sau; comment chưa nói | typescript |
| R7 | LOW | `src/server/google/calendar-task-events.ts` `restoreEvent` | Patch-khôi phục không kiểm `extendedProperties.private.taskeoTaskId` → người **đã có quyền sửa lịch** tạo sẵn sự kiện id D thì bị ghi đè khi bật (ảnh hưởng không đáng kể) | security |
| R8 | LOW | `calendar-task-events.ts` `eventIdBytes` | Chuỗi băm `prefix:userId:taskId` mơ hồ nếu id có `:` (cuid không có) | security |
| R9 | LOW | `src/server/task-calendar.test.ts` | Test ngân sách dùng đồng hồ giả chỉ tiến trong `deleteEvent` (không bắt vượt ngân sách thật); kiểm "không log id" bằng `not.toContain("event")` | typescript |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: trước mỗi lô tính ngân sách còn lại; dưới `CALENDAR_BULK_DELETE_MIN_CALL_MS` (1 s) → dừng; hạn mỗi lời gọi = min(`CALENDAR_SYNC_TIMEOUT_MS`, phần còn lại) → phần gọi Google không vượt 8 s. +2 test (hạn từng lời gọi `[4000×10, 3000, 3000]`; còn 0,5 s → bỏ lô), mỗi test bắt được mutation tương ứng | `b4dac52` |
| R2 | đã sửa: docs 02 / 04 nói rõ cách tính ngân sách | `b4dac52` |
| R6 | đã ghi khe còn lại vào comment `patchIfChangedSince` (chấp nhận, best-effort) | `b4dac52` |
| R3 | để sau: khe đọc → xoá không gian rất hẹp, best-effort | — |
| R4 | để sau: lời gọi deps không ném theo hợp đồng; lỗi ném vẫn được đếm vào `failed` của dòng log tổng | — |
| R5 | để sau: gom một client Calendar cho cả lần xoá không gian | — |
| R7 | để sau: chỉ người đã có quyền sửa lịch mới tạo được sự kiện id D; có thể đối chiếu `taskeoTaskId` | — |
| R8 | bỏ qua: id nội bộ dạng cuid không có `:` | — |
| R9 | bỏ qua: test hiện tại đã bắt mutation; R1 thêm test hạn từng lời gọi | — |

Kết quả 4 lệnh sau khi sửa: typecheck ✓ · lint ✓ · test 140 file / 3779 ✓ · build ✓.

## 6. Review lại

Vòng 1 (`git diff 49395d8..HEAD`, cùng 3 reviewer): **sạch**. Security: không hồi quy (phân quyền, log, giới hạn công việc). Layer: docs 02 / 04 khớp hằng số và cách tính ngân sách. TypeScript: R1 đã sửa đúng; LOW tuỳ chọn — chưa có test đúng biên `remainingMs === 1000`, đồng hồ giả tiến tuần tự trong khi lời gọi thật chạy song song (chỉ kiểm phép tính ngân sách), assert hằng số thừa. Không còn CRITICAL / HIGH → `7-final`.

## 7. Final

**Tóm tắt:** Đóng các "Việc để sau" chính của T030. (1) Id sự kiện Google Calendar xác định theo `(userId, taskId)` (SHA-256 → 16 byte → base32hex 26 ký tự): bật lịch patch-khôi phục id đó với `status: "confirmed"` → 404 / 410 / vẫn huỷ → insert → 409 → khôi phục thêm một lần, cùng một hạn 10 s; bấm lại sau khi insert quá hạn không còn sinh sự kiện thứ hai; đồng bộ sau PATCH không gửi `status` nên sự kiện người dùng tự xoá không bị hồi sinh. (2) `DELETE /api/spaces/[id]` xoá sự kiện của các công việc trong không gian (đọc trước, xoá cascade, rồi xoá best-effort theo lô 5, ngân sách 8 s với hạn mỗi lời gọi = min(4 s, phần còn lại)). (3) N2: hạn chót bị xoá đồng thời khi bật → xoá sự kiện, bỏ id, `no_due_date`. (4) R8: tên / hạn chót đổi trong lúc bật → patch thêm. (5) Bỏ cờ chết `capabilities.taskCalendar`. Không đổi lược đồ DB, không thêm scope. Test 3746 → 3779 (140 file).

**Tiêu chí nghiệm thu:** cả 9 đạt (đánh dấu ở mục 1). Kiểm thật 2026-12-08 trên `next dev` cổng 3000 (configured, Google Calendar thật):
- Bật → tắt → bật lại công việc "T030 thử lịch": sự kiện id `rcsj77…` (id xác định), mất khi tắt, **xuất hiện lại cùng id** khi bật lại; PUT / DELETE 200, không có cảnh báo trong log (chi tiết mục 3).
- Không gian thử "T031 thử không gian" + công việc "T031 thử xoá không gian" (hạn chót 16/12, công tắc khoá "Đặt hạn chót trước" khi chưa có hạn): bật → Google có sự kiện 16/12; xoá không gian (hộp thoại: 1 công việc) → `DELETE /api/spaces/<id>` 204 sau 1,5 s, sự kiện mất trên Google; sự kiện của công việc ở không gian khác vẫn còn.
- Dọn: tắt lịch "T030 thử lịch" → tuần 14–20/12 không còn sự kiện thử. **Còn lại:** công việc "T030 thử lịch" (không có sự kiện) trong không gian "T017 thử"; thư mục Drive "T031 thử không gian" (xoá không gian không xoá thư mục Drive, hành vi có từ T013).
- **Không kiểm thật:** quá hạn insert thật rồi bấm lại (dựa vào test với Google giả có trạng thái); vượt ngân sách xoá không gian; N2 / R8 (race, dựa vào test).

**Tài liệu đã cập nhật:** `docs/02-google-cloud.md` (id xác định, khôi phục, xoá theo không gian, ngân sách), `docs/04-architecture.md` (task-calendar, calendar-task-events, calendar-task-event), `docs/06-api.md` (`DELETE /api/spaces/[id]`, `PUT /api/tasks/[id]/calendar`), `docs/tasks/README.md`.

**Merge vào develop:** commit `7cfd996`, ngày 2026-12-08

**Sheet nhiệm vụ:** không có dòng

**Việc để sau:**
- R3: công việc bật lịch trong khe giữa lúc đọc và lúc xoá không gian → sự kiện mồ côi.
- R5: gom một client Calendar cho cả lần xoá không gian (tránh 5 lần refresh token song song).
- R7: patch-khôi phục đối chiếu `extendedProperties.private.taskeoTaskId` trước khi ghi đè.
- R4: log tên lỗi khi `deleteEvent` ném trong lúc xoá không gian.
- Test biên `remainingMs === 1000`.
- Còn từ T030: granular consent (`calendar.events` không kèm `calendar.readonly`), gộp nút kết nối ở trang chủ, rate limit (T73), giảm log.
