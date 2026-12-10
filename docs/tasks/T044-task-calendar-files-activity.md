# T044 · Server ghi Activity khi bật / tắt lịch và gắn / bỏ gắn file Drive vào công việc

| | |
|---|---|
| Nhánh | `feat/T044-task-calendar-files-activity` |
| Tạo từ | `develop` @ `1f2b917` |
| Trạng thái | done |
| Ngày tạo | 2026-12-10 |

Nguồn: sheet nhiệm vụ, dòng **T112** "Server ghi Activity task_updated khi bật / tắt lịch và gắn / bỏ gắn file Drive vào công việc (khớp chế độ demo)".

## 1. Docs – yêu cầu

**Bối cảnh:** T040 cho `PATCH /api/tasks/[id]` ghi `task_updated`, nhưng để ngoài phạm vi bốn route ghi
khác của công việc. Chế độ demo ghi `task_updated` cho cả bốn thao tác:
- bật / tắt lịch: `TASK_CALENDAR_ACTIVITY_MESSAGE` ("Bật đồng bộ lịch" / "Tắt đồng bộ lịch"), hằng hiện nằm ở
  `src/store/workspace-context.ts` (server không import được từ `store/`);
- liên kết / bỏ liên kết file: "Liên kết <tên file>" / "Bỏ liên kết <tên file>", chuỗi viết tay trong
  `src/features/tasks/task-drawer.tsx` (`LinkedFiles`).

Ở configured: `PUT` / `DELETE /api/tasks/[id]/calendar` (`server/task-calendar.ts` `enableTaskCalendar` /
`disableTaskCalendar`), `POST /api/tasks/[id]/files` và `DELETE /api/tasks/[id]/files/[driveFileId]`
(`server/task-files.ts` `attachTaskFile` / `detachTaskFile`) không ghi Activity, nên lịch sử trong drawer
thiếu các thao tác này. Thêm nữa, loại ghi `"task-files"` ở `components/layout/query-keys.ts` không
invalidate khoá activities, nên dù server có ghi, drawer / thẻ Hoạt động cũng không thấy ngay.

**Mục tiêu:** bốn route trên ghi `task_updated` trong cùng transaction với thay đổi DB, câu mô tả lấy từ
một nguồn chung với demo; client configured làm mới activities sau các thao tác đó.

**Phạm vi:**
- Đưa câu mô tả về `domain/` (một nguồn cho demo và server): hằng câu bật / tắt lịch và hàm dựng câu
  liên kết / bỏ liên kết theo tên file. Demo (`workspace-store.ts`, `task-drawer.tsx`) dùng nguồn này;
  câu hiện có không đổi một ký tự.
- `enableTaskCalendar`: khi ghi `calendarEventId` thành công (`updateMany` count > 0) → ghi `task_updated`
  "Bật đồng bộ lịch" trong cùng transaction với `updateMany`. Bật lại công việc đang bật (cập nhật sự kiện)
  vẫn ghi, như demo. Nhánh thua đua (count 0) → không ghi.
- `disableTaskCalendar`: chỉ ghi "Tắt đồng bộ lịch" khi thực sự bỏ được `calendarEventId` (có sự kiện và
  `updateMany` có điều kiện count > 0), trong cùng transaction. Công việc vốn đã tắt → 200, không ghi
  (khác demo, giống cách T040 bỏ qua status trùng).
- `attachTaskFile`: tạo `TaskFile` + ghi "Liên kết <tên file theo Drive>" trong cùng transaction.
- `detachTaskFile`: trong một transaction đọc tên file đang gắn (lọc `task.userId`), xoá, ghi
  "Bỏ liên kết <tên>" khi xoá được. Không gắn / của người khác → 404 như cũ, không ghi.
- Ghi activity lỗi → thay đổi DB của thao tác đó rollback và route trả 500 (như T040). Với bật lịch,
  sự kiện Google đã tạo thì dọn best-effort giống nhánh thua đua (P chi tiết ở mục 2).
- `workspaceKeysToInvalidate("task-files")` thêm `W.activities` và `API_ACTIVITIES_QUERY_KEY`.
- Cập nhật docs 03, 04, 06 (bỏ "Không ghi Activity" / "bật / tắt lịch, gắn file vẫn không ghi").

**Ngoài phạm vi:**
- `POST /api/files`, `POST /api/files/attach`, `DELETE /api/files/[id]` (file Drive của không gian / dự án,
  không gắn vào công việc): vẫn không ghi Activity.
- Đồng bộ lịch tự động sau PATCH (`syncTaskCalendarAfterUpdate`) và xoá sự kiện khi xoá công việc: không ghi
  thêm activity (PATCH đã ghi `task_updated` của nó).
- Các mục của T113 (task_done trùng khi PATCH đồng thời) và T114 (LOW review T040).
- Đổi giao diện drawer / thẻ Hoạt động.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] `PUT /calendar` thành công (ghi id) → đúng 1 dòng `task_updated`, `entityId` = id công việc,
      `meta.message` = "Bật đồng bộ lịch", cùng transaction với `updateMany` (test `server/task-calendar.test.ts`).
- [x] `DELETE /calendar` bỏ được id → 1 dòng "Tắt đồng bộ lịch"; công việc chưa bật lịch, 404, 409, 403,
      502, thua đua → không ghi activity nào.
- [x] `POST /files` 201 → 1 dòng "Liên kết <tên Drive>" cùng transaction với `taskFile.create`;
      403 / 404 / 409 / 502 → không ghi. `DELETE /files/[driveFileId]` 204 → 1 dòng "Bỏ liên kết <tên>";
      404 → không ghi.
- [x] `createMany` activity reject → lỗi được ném lại (route 500), không trả kết quả thành công
      (test transaction ở mức mock, như T040).
- [x] Demo ghi đúng các câu cũ, lấy từ nguồn chung trong `domain/` (test `workspace-store` / drawer xanh);
      `src/server` không import `src/store`.
- [x] `workspaceKeysToInvalidate("task-files")` có khoá activities (test `query-keys.test.ts`).
- [x] typecheck, lint, test, build xanh; docs 03 / 04 / 06 cập nhật.

**Tài liệu bị ảnh hưởng:** 03 DB (danh sách thao tác server ghi Activity) · 04 kiến trúc (`task-calendar.ts`, `task-files.ts`, nguồn câu) · 06 API (4 route + mục Activity)

## 2. Kế hoạch từng phần

(Repo không có agent `planner`; kế hoạch do Claude lập từ code hiện có.)

**Thiết kế:**
- `src/domain/task-update-message.ts` thêm `TASK_CALENDAR_ACTIVITY_MESSAGE` (chuyển từ
  `store/workspace-context.ts`, store re-export hoặc import lại — không để hai bản), `taskFileLinkMessage(name)`
  → `Liên kết ${name}`, `taskFileUnlinkMessage(name)` → `Bỏ liên kết ${name}`.
- Server dùng `activityRows(userId, taskId, ["task_updated"], now, { task_updated: message })` (đã có từ T040).
- `enableTaskCalendar`: `updateMany` có điều kiện + `activity.createMany` (khi count > 0) trong một
  `prisma.$transaction(async (tx) => …)`. Transaction ném → xoá best-effort sự kiện vừa upsert **chỉ khi**
  `source.calendarEventId === null` (sự kiện mới tạo; sự kiện cũ được cập nhật thì giữ), rồi ném lại.
- `disableTaskCalendar`: sau khi xoá sự kiện, `updateMany` có điều kiện + `createMany` (khi count > 0) trong
  một transaction (helper mới, không đổi `clearEventIdIfUnchanged` dùng ở nhánh khác). Không có sự kiện
  (`eventId === null`) → không mở transaction, không ghi.
- `attachTaskFile`: `taskFile.create` + `activity.createMany` trong một transaction; giữ nguyên ánh xạ
  P2002 → `already_attached`, P2003 từ `taskFile.create` → `not_found`; P2003 từ `createMany` (user bị xoá)
  ném lại → 500 (bài học R1 của T040: phân biệt bước).
- `detachTaskFile`: transaction `taskFile.findFirst({ where: { taskId, driveFileId, task: { userId } }, select: { name } })`
  → không có thì `false`; có → `deleteMany` cùng điều kiện, count > 0 → `createMany`. Trả `boolean` như cũ.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Nguồn câu chung trong domain; demo dùng nó | `src/domain/task-update-message.ts` (+ `.test.ts`), `src/store/workspace-context.ts`, `src/store/workspace-store.ts`, `src/features/tasks/task-drawer.tsx` | `feature-builder` | `taskFileLinkMessage` / `taskFileUnlinkMessage` đúng câu (tên có dấu, emoji), hằng lịch đúng 2 câu; test demo / drawer cũ vẫn xanh, không đổi câu |
| P2 | Server lịch ghi activity (sau P1) | `src/server/task-calendar.ts`, `src/server/task-calendar.test.ts` | `api-builder` | enable count > 0 → 1 dòng "Bật đồng bộ lịch" trong tx sau `updateMany`; bật lại (đã có id) vẫn ghi; count 0 / not_found / no_due_date / not_connected / error → không ghi; `createMany` reject → ném lại, sự kiện mới bị xoá best-effort, sự kiện cũ không xoá. disable có id + count > 0 → 1 dòng "Tắt…"; không có id / count 0 / error → không ghi; `createMany` reject → ném |
| P3 | Server file ghi activity (sau P1; song song P2) | `src/server/task-files.ts`, `src/server/task-files.test.ts` | `api-builder` | attach 201 → 1 dòng "Liên kết <tên Drive>" cùng tx; mọi nhánh lỗi không ghi; P2002 / P2003 ở `taskFile.create` giữ ánh xạ; `createMany` reject (cả P2003) → ném. detach → đọc tên, xoá, 1 dòng "Bỏ liên kết <tên>"; không tìm thấy → `false`, không xoá, không ghi; count 0 (đua) → không ghi; `createMany` reject → ném |
| P4 | Client làm mới activities sau gắn / bỏ gắn | `src/components/layout/query-keys.ts`, `query-keys.test.ts` | `feature-builder` | `"task-files"` có `W.activities` và `API_ACTIVITIES_QUERY_KEY`; test `use-task-files.hook` vẫn xanh |
| P5 | Docs 03 / 04 / 06 | `docs/03-database.md`, `docs/04-architecture.md`, `docs/06-api.md` | tự làm | — |

Song song: P1 ∥ P4; sau P1: P2 ∥ P3 (khác file); P5 cuối.

Rủi ro / phụ thuộc:
- Mock `$transaction` không rollback thật: rollback chỉ kiểm ở mức lỗi được ném lại và thứ tự gọi trong callback
  (đã kiểm DB thật ở T008).
- Bật lịch: Google đã ghi trước transaction, nên transaction lỗi có thể để lại sự kiện (dọn best-effort; xoá
  lỗi thì chỉ log, như các nhánh khác của `task-calendar.ts`).
- Tên file lấy từ Drive có thể dài; câu được cắt 200 ký tự khi đọc (`activityFromRecord`), không cắt khi ghi
  (cùng cách T040, T114 R5 để sau).
- Route test mock `@/server/task-*` nên không cần đổi; nếu đổi chữ ký hàm server thì phải sửa.

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-10) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `c36d43c` | `task-update-message.test.ts` +4 (hằng lịch, câu liên kết / bỏ liên kết với tên có dấu, emoji, khoảng trắng). Đỏ 4 test trước khi viết code | ✅ | ✅ | ✅ 4463 | ✅ |
| P4 | `bf2bac4` | `query-keys.test.ts`: `"task-files"` có hai khoá activities (thêm vào `LOGGED_KINDS`, danh sách chính xác, ca mảng mới). Đỏ 4 ca trước khi sửa | ✅ | ✅ | ✅ | ✅ |
| P3 | `2502b36` | `task-files.test.ts`: tách mock `db` / `tx`; attach ghi 1 dòng "Liên kết <tên Drive>" sau `create`; mọi nhánh lỗi không mở tx / không ghi; `createMany` reject (P1001, P2003, P2002) ném lại; detach findFirst → deleteMany → createMany, không tìm thấy / count 0 không ghi, reject ném. Đỏ 14 test trước khi sửa | ✅ | ✅ | ✅ | ✅ |
| P2 | `9d5b460` | `task-calendar.test.ts` +15: enable ghi "Bật đồng bộ lịch" trong tx sau `updateMany`, bật lại vẫn ghi, count 0 / not_found / no_due_date / not_connected / error không ghi; tx ném → xoá sự kiện mới (không xoá sự kiện cũ), xoá bù lỗi vẫn ném lỗi gốc; disable ghi "Tắt…" khi bỏ được id, không id / count 0 / delete error không ghi, tx ném → ném. Đỏ 10 test trước khi sửa | ✅ | ✅ | ✅ 4485 | ✅ |
| P5 | (commit này) | — (docs 03 / 04 / 06) | — | — | — | — |

Ghi chú: lần chạy `npm test` sau P1 + P4 có 1 test đỏ ở `project-detail-docs.hook.test.tsx` (không liên quan); chạy riêng 3 lần và trên code cũ đều xanh, chạy lại cả bộ xanh 4463/4463 — test chập chờn có sẵn. Agent P3 cũng gặp `calendar-events.test.ts` đỏ một lần khi chạy song song, chạy riêng xanh; lần chạy cả bộ sau P2 xanh 4485/4485.

## 4. Review code

Reviewer đã chạy: `layer-reviewer` (không có phát hiện), vai typescript + security (agent `general-purpose`, vì repo không có `typescript-reviewer` / `security-reviewer`) trên `git diff develop...HEAD` @ `8e77a6d`. Không có CRITICAL / HIGH.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/server/task-calendar.ts:297` | Chỉ xoá bù khi `source.calendarEventId === null`; nhưng `upsertTaskCalendarEvent` (`google/calendar-task-events.ts:294`) khi id cũ E ≠ id cố định D mà patch E không được thì tạo / khôi phục D và trả D → transaction lỗi để D mồ côi. Đã kiểm lại trên code: đúng | typescript |
| R2 | LOW | `src/server/task-files.ts:115`, `:130` | TS thu hẹp `step` về `"file"` trong catch (gán trong closure không được tính); chạy đúng, nhưng viết `step === "activity"` sau này sẽ lỗi "no overlap" | typescript |
| R3 | LOW | `src/server/task-calendar.ts:333` | Tắt lịch: Google đã xoá sự kiện mà transaction lỗi → 500, DB giữ id; thử lại tự lành (`gone`). Có từ trước | typescript |
| R4 | LOW | `src/server/task-calendar.ts` nhánh xoá bù | Commit thật ra thành công nhưng client nhận lỗi → xoá nhầm sự kiện DB đang trỏ; lần đồng bộ sau `gone` bỏ id, tự lành | typescript |
| R5 | LOW | `src/domain/task-update-message.ts` | Tên file ≤ 200 ký tự + tiền tố → bị cắt đuôi khi đọc (200). Không rủi ro bảo mật (tên đã làm sạch Cc/Cf, React escape). Đã nêu ở mục 2 (T114 R5) | security |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: điều kiện xoá bù đổi thành `eventId !== source.calendarEventId`; test mới (OLD_EVENT, upsert trả NEW_EVENT, `createMany` reject → xoá NEW_EVENT), đỏ trên code cũ; docs 04 / 06 sửa câu tương ứng | (commit này) |
| R2 | đã sửa: `let step = "file" as "file" \| "activity"` + comment lý do; không đổi hành vi | (commit này) |
| R3 | bỏ qua: tự lành khi thử lại (`gone` → bỏ id, ghi activity), có từ trước T044 | — |
| R4 | bỏ qua: tự lành ở lần đồng bộ sau; hiếm (đứt kết nối đúng lúc commit) | — |
| R5 | bỏ qua: để T114 (R5 của T040, cắt khi ghi) | — |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 4486 · build ✅

## 6. Review lại

Vòng 1 (`git diff 2ccec6d..HEAD`, cùng hai reviewer): `layer-reviewer` không có phát hiện; typescript + security: R1, R2 sửa đúng và đủ (đối chiếu đủ 4 ca trả về của `upsertTaskCalendarEvent`; test mới đỏ trên code cũ, ca giữ sự kiện có test riêng). Một LOW mới, gộp vào R4: khe đua khi transaction ném trong khi DB thật ra đã trỏ D (commit thành công nhưng mất kết nối, hoặc request bật đồng thời ghi D rồi transaction này lỗi DB) → xoá nhầm D; tự lành (`gone` bỏ id, bật lại khôi phục D). Không còn CRITICAL / HIGH → sang bước 7.

## 7. Final

**Tóm tắt:** Server ghi Activity `task_updated` cùng transaction với thay đổi DB khi bật lịch ("Bật đồng bộ lịch"), tắt lịch ("Tắt đồng bộ lịch", chỉ khi thật sự bỏ được id), gắn file ("Liên kết <tên theo Drive>") và bỏ gắn file ("Bỏ liên kết <tên>"). Câu lấy từ một nguồn chung trong `domain/task-update-message.ts`, demo dùng lại (không đổi chữ). Ghi activity lỗi → rollback, 500; bật lịch lỗi thì xoá best-effort sự kiện upsert trả về nếu khác id DB đang trỏ. Client làm mới activities sau khi gắn / bỏ gắn file.

**Tiêu chí nghiệm thu:** đạt cả 7 (đánh dấu ở mục 1). Kiểm bằng test tự động (mock Prisma / Google); chưa kiểm tay ở configured với tài khoản Google thật.

**Kiểm tra cuối:** typecheck ✅ · lint ✅ · test ✅ 4486 · build ✅ trên `74b54df` (sau đó chỉ đổi docs).

**Tài liệu đã cập nhật:** 03 (Activity), 04 (`task-calendar.ts`, `task-files.ts`, `task-update-message.ts`), 06 (4 route + mục Activity + đoạn configured).

**Merge vào develop:** commit `2f312a3`, 2026-12-10

**Sheet nhiệm vụ:** dòng T112 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- Kiểm tay ở configured: bật / tắt lịch, gắn / bỏ gắn file → drawer và thẻ Hoạt động hiện dòng mới.
- R3 / R4 (LOW, tự lành): tắt lịch khi transaction lỗi sau khi Google đã xoá; xoá nhầm sự kiện khi commit thành công nhưng báo lỗi hoặc đua bật đồng thời.
- R5: tên file dài bị cắt đuôi khi đọc (gộp vào T114).
