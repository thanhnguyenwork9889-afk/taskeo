# T040 · Server ghi Activity `task_updated` khi sửa công việc

| | |
|---|---|
| Nhánh | `feat/T040-task-updated-activity` |
| Tạo từ | `develop` @ `0c1498d` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T102** "Server ghi Activity task_updated khi sửa công việc (khớp chế độ demo)".

## 1. Docs – yêu cầu

**Bối cảnh:** chế độ demo (`domain/workspace-actions.ts` → `updateTask`) ghi một `task_updated` cho **mỗi**
lần sửa công việc (kèm `task_done` khi chuyển sang `DONE`), với câu mô tả do nơi gọi truyền vào ("Cập nhật
tên công việc", "Đặt ưu tiên: Cao", "Chuyển sang đang làm"…). Server (T008) chỉ ghi `task_created` /
`task_done` / `project_created`; `PATCH /api/tasks/[id]` sửa tiêu đề, mô tả, ưu tiên, hạn chót, dự án hay
đổi trạng thái không phải sang `DONE` thì không để lại dấu vết, nên lịch sử trong drawer công việc ở
configured trống. Client configured không gửi `message` (`workspace-api-provider.tsx` bỏ qua tham số này),
và **không** nên gửi: câu mô tả phải do server dựng từ chính các trường đã ghi.

**Mục tiêu:** `PATCH /api/tasks/[id]` ghi `task_updated` trong cùng transaction với thay đổi, câu mô tả
khớp câu mà chế độ demo ghi cho cùng thao tác.

**Phạm vi:**
- Hàm thuần trong `domain/` dựng câu mô tả `task_updated` từ các trường của PATCH: một trường → câu riêng
  khớp demo (tiêu đề, mô tả, ưu tiên `Đặt ưu tiên: <nhãn>`, hạn chót, dự án `Chuyển đến dự án <tên>` /
  `Bỏ gắn dự án`, trạng thái `Chuyển sang <nhãn thường>`); nhiều trường → câu chung
  `ACTIVITY_MESSAGE.task_updated` ("Cập nhật công việc").
- Câu mô tả dùng chung một nguồn giữa demo (drawer / `setTaskStatus`) và server, để hai bên không lệch.
- `server/tasks.ts` `updateTask`: khi có dữ liệu thực sự được ghi (`data` không rỗng), ghi `task_updated`
  (+ `task_done` như cũ khi chuyển sang `DONE`), cùng `now`, trong cùng `$transaction`. Đổi dự án thì lấy
  tên dự án từ chính truy vấn kiểm dự án (không thêm truy vấn).
- Cập nhật docs 03, 04, 06 (bỏ dòng "`task_updated` để sau").

**Ngoài phạm vi:**
- `PUT` / `DELETE /api/tasks/[id]/calendar` (demo ghi `task_updated` khi bật / tắt lịch) và
  `POST` / `DELETE /api/tasks/[id]/files` (demo ghi khi liên kết / bỏ liên kết file): vẫn không ghi
  Activity; ghi lại là việc để sau.
- So từng trường với giá trị cũ để bỏ qua lần sửa "không đổi gì" (vd gửi lại đúng tiêu đề cũ): vẫn ghi
  `task_updated` như demo. Riêng PATCH chỉ gửi `status` trùng status hiện tại (đã bỏ qua ghi DB từ T008)
  thì không ghi gì — khác demo (demo vẫn ghi "Chuyển sang …"), chấp nhận.
- Đổi giao diện thẻ Hoạt động / thống kê (chỉ đếm `task_done`, không đổi).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] PATCH một trường (title / description / priority / dueDate / projectId / status) → đúng 1 dòng
      `task_updated` với `meta.message` bằng câu demo ghi cho thao tác đó (test `server/tasks.test.ts`).
- [x] PATCH status khác `DONE` → `DONE` ghi `task_updated` **và** `task_done`, cùng `createdAt`, trong cùng
      transaction; PATCH nhiều trường ghi câu "Cập nhật công việc".
- [x] PATCH bị từ chối (400 / 404, dự án lạ, công việc của người khác) hoặc chỉ gửi status trùng status cũ →
      không ghi activity nào; ghi activity lỗi → thay đổi công việc bị rollback (test transaction).
- [x] Hàm thuần dựng câu mô tả có unit test cho từng trường, nhiều trường, `projectId: null`; demo dùng cùng
      nguồn câu (test `workspace-actions` vẫn xanh, không đổi câu đang có).
- [x] `GET /api/activities` trả các dòng `task_updated` mới với `message` đúng (activityFromRecord đã hỗ trợ,
      không cần sửa) — drawer configured hiện lịch sử sửa.
- [x] typecheck, lint, test, build xanh; docs 03 / 04 / 06 cập nhật.

**Tài liệu bị ảnh hưởng:** 03 DB (danh sách type server ghi) · 04 kiến trúc (`tasks.ts`, `activity-record.ts`) · 06 API (mục Activity, PATCH)

## 2. Kế hoạch từng phần

**Thiết kế:**
- `src/domain/task-update-message.ts` (mới): `taskUpdateMessage(changes, { projectName? })`, `changes` =
  `Partial<Pick<Task, "title" | "description" | "status" | "priority" | "dueDate" | "projectId">>`. Đếm khoá
  khác `undefined` trong 6 trường (khoá lạ bỏ qua). Một khoá → câu riêng (khớp từng ký tự câu drawer /
  `setTaskStatus` hiện có); `projectId` chuỗi thiếu tên, 0 khoá hoặc ≥ 2 khoá → `ACTIVITY_MESSAGE.task_updated`.
- `activityRows(userId, entityId, types, now, messages = {})`: `meta.message = messages[type] ?? ACTIVITY_MESSAGE[type]`;
  chỗ gọi cũ không đổi.
- `server/tasks.ts`: `projectSpaceId` select thêm `name` (vẫn 1 truy vấn). `updateTask` dựng `changes` từ các
  trường **thực sự được ghi** (status chỉ khi khác status cũ); khi `data` không rỗng ghi
  `["task_updated", ...taskActivityTypes(...)]` trong cùng `$transaction`, cùng `now`, `task_updated` trước.
- Demo (`setTaskStatus`) và drawer (5 câu) gọi `taskUpdateMessage` thay chuỗi viết tay; chữ ký actions giữ nguyên.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Hàm `taskUpdateMessage` + kiểu | `src/domain/task-update-message.ts` (mới), `.test.ts` (mới) | `feature-builder` | Từng trường (description `""`, dueDate `null`, 4 ưu tiên, 4 trạng thái); `projectId` có tên / `null` / thiếu tên; ≥ 2 trường; `{}`; khoá `undefined` không đếm |
| P2 | `activityRows` nhận `messages` | `src/domain/activity-record.ts`, `.test.ts` | `feature-builder` | Không truyền → câu mặc định; `{ task_updated: "X" }` cho `[task_updated, task_done]` → đúng câu từng dòng, cùng `createdAt`, đúng thứ tự |
| P3 | Demo + drawer dùng `taskUpdateMessage` (sau P1) | `src/domain/workspace-actions.ts` (+ test), `src/features/tasks/task-drawer.tsx` | `feature-builder` | `setTaskStatus` / `toggleTaskDone` giữ đúng câu cũ (kèm / không kèm `task_done`); test drawer chạy lại xanh |
| P4 | Server `updateTask` ghi `task_updated` (sau P1, P2); kiểm lại route test | `src/server/tasks.ts`, `src/server/tasks.test.ts` | `api-builder` | Viết lại có chủ đích các test "không ghi activity" cũ; mỗi trường → 1 dòng đúng câu; dự án lấy tên từ `project.findFirst` gọi đúng 1 lần; non-DONE → DONE ghi `[task_updated, task_done]` 1 `createMany` sau `updateMany` trong tx; nhiều trường → câu chung; `{title, status cũ}` → câu tên; status trùng → không mở tx; not_found / invalid_project / P2003 / count 0 → không ghi; `createMany` reject → ném lỗi, không `getTask` |
| P5 | Docs 03 / 04 / 06 | `docs/03-database.md`, `docs/04-architecture.md`, `docs/06-api.md` | tự làm | — |

Song song: P1 ∥ P2; sau P1: P3 ∥ P4 (P4 cần cả P2); P5 bất kỳ lúc nào.

Rủi ro / phụ thuộc:
- Mock `$transaction` không rollback thật: "rollback" chỉ kiểm được ở mức lỗi `createMany` được ném lại, thứ tự gọi trong cùng callback (đã kiểm DB thật ở T008).
- `task_updated` và `task_done` cùng `createdAt`; `GET /api/activities` sắp `createdAt` rồi `id` giảm dần nên thứ tự hai dòng trong drawer phụ thuộc id — chấp nhận, ghi docs.
- Câu đổi dự án lấy tên từ DB (server) / state client (drawer); dự án vừa đổi tên ở tab khác thì lệch — chấp nhận. Tên dài được cắt 200 ký tự khi đọc.
- Test `createTask` assert `select: { spaceId: true }` cũng phải sửa.

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-09) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `1e58613` | `task-update-message.test.ts` (22): từng trường, 4 ưu tiên, 4 trạng thái, dự án có tên / null / thiếu tên, nhiều trường, `{}`, khoá undefined / khoá lạ, không mutate. Thấy đỏ trước (module chưa có) | ✅ | ✅ | ✅ | ✅ |
| P2 | `4c910e8` | `activity-record.test.ts` +4: `messages` thay câu theo type, `""` giữ nguyên, undefined → mặc định, không mutate. Thấy đỏ 2 test trước khi sửa | ✅ | ✅ | ✅ 4406 | ✅ |
| P3 | `043409e` | `workspace-actions.test.ts` +3 (câu `setTaskStatus` / `toggleTaskDone` không đổi, `task_updated` trước `task_done`); `task-drawer.hook.test.tsx` +1 (câu bỏ gắn / đổi dự án / ưu tiên gửi `updateTask`). Thay cách dựng câu, không đổi hành vi nên không có bước đỏ | ✅ | ✅ | ✅ | ✅ |
| P4 | `59ab840` | `tasks.test.ts`: viết lại khối activity (các ca "không ghi" cũ nay ghi câu tương ứng), `it.each` từng trường, dự án lấy tên với 1 lần `findFirst`, non-DONE → DONE ghi `[task_updated, task_done]` cùng `now` sau `updateMany`, status trùng / count 0 / P2003 / not_found / invalid_project không ghi, `createMany` reject ném lại không `getTask`. Thấy đỏ 17 test trước khi sửa. Route test mock `@/server/tasks`, không sửa | ✅ | ✅ | ✅ 4420 | ✅ |
| P5 | `f892e6d` | — (docs 03 / 04 / 06) | — | — | — | — |

## 4. Review code

Reviewer đã chạy: `layer-reviewer`, `typescript-reviewer`, `security-reviewer` trên `git diff develop...HEAD` (@ `99aacd2`). Không có CRITICAL / HIGH.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/server/tasks.ts` `writeTaskUpdate` (catch) | `createMany` activity nay nằm trong cùng `try`; P2003 từ khoá ngoại `Activity.userId` (user bị xoá giữa chừng) bị báo nhầm thành `invalid_project` (400) | typescript |
| R2 | MEDIUM | `src/server/tasks.ts` `updateTask` | `current.status` đọc ngoài transaction: hai PATCH đồng thời sang DONE có thể ghi trùng `task_done` (nay kèm `task_updated`) | security, typescript (LOW) |
| R3 | LOW | `src/domain/task-update-message.ts` switch `priority` / `status` | Non-null assertion `changes.priority!` / `changes.status!`; TS không chứng minh được | typescript |
| R4 | LOW | `src/server/tasks.ts` `messageChanges` | Gửi lại đúng giá trị cũ vẫn ghi `task_updated` → user có thể tự làm đầy bảng Activity của mình | security |
| R5 | LOW | `src/domain/task-update-message.ts` câu dự án | `projectName` không cắt khi ghi (≤ ~223 ký tự vì tên dự án ≤ 200), có thể chứa ký tự bidi; chỉ chủ tài khoản thấy | security |
| R6 | LOW | `src/server/tasks.ts` `messageChanges` / `pickTaskFields` | Hai hàm cùng duyệt 4 trường, `messageChanges` nhận cả `input` lẫn `data` | typescript |
| R7 | LOW | `src/server/tasks.test.ts` | Đề nghị thêm ca `{ description: "" }` và `{ dueDate: null }` ở server | typescript |
| R8 | LOW | `docs/06-api.md` đoạn T040 | Câu "thứ tự trong danh sách theo `id`" chưa đối chiếu với `server/activities.ts` | layer |
| R9 | LOW | `src/features/tasks/task-drawer.tsx` ô dự án | Id dự án không có trong state → `projectId: null`, câu "Bỏ gắn dự án" (hành vi cũ) | typescript |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: biến `step` trong `writeTaskUpdate`, chỉ P2003 ở pha `updateMany` → `invalid_project`, P2003 từ `createMany` ném lại (→ 500). Test mới thấy đỏ trước khi sửa | `1a21d94` |
| R2 | bỏ qua: race đã có từ T008 (comment trong code đã nêu), sửa cần đổi điều kiện `updateMany` — ngoài phạm vi, để sau | — |
| R3 | đã sửa: destructure `priority` / `status`, kiểm `undefined` thay `!`; câu không đổi (22/22 test) | `1a21d94` |
| R4 | bỏ qua (LOW): đúng thiết kế, khớp demo (ghi ở mục 1 "ngoài phạm vi"); rate limit chung là việc khác | — |
| R5 | bỏ qua (LOW): tên dự án ≤ 200, đã cắt 200 khi đọc, render bằng text node React; để sau | — |
| R6 | bỏ qua (LOW): chỉ là cách viết, để sau | — |
| R7 | bỏ qua: không tái hiện được — `tasks.test.ts` đã có ca `{ description: "" }` và `{ dueDate: null }` trong `it.each` | — |
| R8 | bỏ qua: không tái hiện được — `server/activities.ts` sắp `[{ createdAt: "desc" }, { id: "desc" }]`, câu docs đúng | — |
| R9 | bỏ qua (LOW): hành vi cũ, không do T040 | — |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 4421/4421 (lần đầu 1 lỗi ở `project-detail-docs.hook.test.tsx` — file không liên quan, chạy riêng 3 lần và chạy lại toàn bộ đều xanh: test chập chờn khi máy tải nặng) · build ✅

## 6. Review lại

Vòng 1 (`git diff a0bbc0d..1a21d94`, cả 3 reviewer): sạch, không CRITICAL / HIGH / MEDIUM. Ghi nhận LOW, không sửa: `step` bị TS thu hẹp về `"task"` trong `catch` (chỉ đáng lo nếu sau này bật `no-unnecessary-condition`); hai nhánh guard `undefined` mới trong `taskUpdateMessage` không tới được nên không có test riêng; `handleUnexpected` log `error.message` của Prisma ở server (hành vi sẵn có).

## 7. Final

**Tóm tắt:** `PATCH /api/tasks/[id]` nay ghi `task_updated` (kèm `task_done` khi sang `DONE`) trong cùng transaction với thay đổi. Câu mô tả dựng ở server bằng hàm thuần `taskUpdateMessage` (`domain/task-update-message.ts`) từ các trường thực sự được ghi; demo (`setTaskStatus`) và drawer dùng cùng hàm nên câu hai chế độ khớp nhau, câu cũ không đổi. `activityRows` nhận `messages` tuỳ chọn; `projectSpaceId` đọc thêm `name` (không thêm truy vấn). Review: sửa R1 (P2003 từ `activity.createMany` không còn bị báo nhầm `invalid_project`) và R3 (bỏ non-null assertion).

**Tiêu chí nghiệm thu:** đạt cả 6 (đánh dấu ở mục 1). Tiêu chí 5 kiểm bằng code + test: `activityFromRecord` nhận `task_updated`, drawer đọc `activities` của workspace (configured lấy từ `GET /api/activities?limit=200`) lọc theo `entityId`; chưa bấm tay ở configured với tài khoản thật.

**Tài liệu đã cập nhật:** 03 (type server ghi), 04 (`tasks.ts`, `activity-record.ts`, `task-update-message.ts`), 06 (mục Activity, đoạn T029), `docs/tasks/README.md`.

**Merge vào develop:** commit `48b51ba`, 2026-12-09

**Sheet nhiệm vụ:** dòng T102 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- Ghi `task_updated` khi bật / tắt lịch (`PUT` / `DELETE /api/tasks/[id]/calendar`) và gắn / bỏ gắn file (`/api/tasks/[id]/files`) như demo.
- R2: đọc status ngoài transaction → hai PATCH đồng thời sang DONE có thể ghi trùng `task_done` (có từ T008).
- R4–R6 (LOW): PATCH gửi lại giá trị cũ vẫn ghi activity (rate limit / so giá trị cũ); cắt `projectName` khi ghi; gộp `messageChanges` với `pickTaskFields`.
- Kiểm tay ở configured: sửa từng trường trong drawer → lịch sử hiện câu đúng.
- `project-detail-docs.hook.test.tsx` chập chờn khi máy tải nặng (1 lần đỏ ở bước 5).
