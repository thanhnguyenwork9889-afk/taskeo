# T028 · Gắn file Drive vào công việc (TaskFile)

| | |
|---|---|
| Nhánh | `feat/T028-task-drive-files` |
| Tạo từ | `develop` @ `3e07097` |
| Trạng thái | done |
| Ngày tạo | 2026-12-02 |

Nguồn: sheet nhiệm vụ, dòng **T60** "Gắn file Drive vào công việc (bảng TaskFile, trong drawer task)" (giai đoạn 4 · Google Drive, phụ thuộc T34 = T018). Sheet đã ở `Đang làm` khi khởi tạo, giữ nguyên.

## 1. Docs – yêu cầu

**Mục tiêu:** Ở chế độ `configured`, server lưu được việc gắn file Google Docs / Sheets / Slides vào một công việc (bảng `TaskFile` đã có từ migration `init`) và trả lại danh sách đó qua API. Phạm vi **chỉ server + API** (người dùng chọn ngày 2026-12-02): trang Công việc và drawer vẫn đọc store demo cho tới T59, nên giao diện chưa đổi.

**Hiện trạng:**
- `TaskFile { taskId, driveFileId, name, mimeType, createdAt }`, khoá `(taskId, driveFileId)`, `onDelete: Cascade` theo `Task`. Chưa có code nào đọc / ghi.
- `Task.linkedFileIds` ở phản hồi `/api/tasks*` luôn `[]` (`docs/06`, T006).
- T018 đã có cách đọc file đích bằng scope `drive.file` (`checkTarget` trong `src/server/google/drive-shortcuts.ts`: 404 / 403 quyền → `invalid_target`, 403 rate limit → lỗi, thùng rác / không phải 3 loại → `invalid_target`).
- `GET /api/files` trả lối tắt Taskeo với `id` là **id lối tắt**; Picker trả **id file đích**.

**Phạm vi:**
- `GET /api/tasks/[id]/files` → 200 `{ files: TaskFileItem[] }` (`driveFileId, name, kind, url, createdAt`), mới gắn nhất trước, chỉ đọc DB (không gọi Google, không cần Drive đã kết nối) · 401 · 404 công việc không có / của người khác / id sai · 503.
- `POST /api/tasks/[id]/files { driveFileId }` (strict, `driveFileIdSchema`) → 201 `{ file: TaskFileItem }`:
  - Kiểm công việc thuộc user **trước** khi gọi Google (404 không có code).
  - Đọc metadata file qua Drive (`files.get`, scope `drive.file`, hạn 10 s, log an toàn như T018). `driveFileId` là lối tắt Taskeo / lối tắt Drive → quy về file đích (`shortcutDetails.targetId`, `targetMimeType`). **Lưu id file đích**, `name` và `mimeType` lấy từ Drive, không lấy từ client.
  - 403 `drive_not_connected` (chưa có scope / chưa kết nối / token bị thu hồi) · 404 `invalid_target` (không đọc được bằng app, thùng rác, không phải Docs / Sheets / Slides, lối tắt trỏ tới đích như vậy) · 409 `already_attached` (đã gắn file đích này vào công việc; bắt `P2002` khi hai request đồng thời) · 409 `code: "too_many_files"` khi công việc đã có `MAX_FILES_PER_TASK` = 50 file · 502 Google lỗi / quá hạn · 400 body sai · 401 · 503.
- `DELETE /api/tasks/[id]/files/[driveFileId]` → 204 · 404 công việc lạ hoặc file chưa gắn (không phân biệt) · 401 · 503. Chỉ xoá dòng `TaskFile`, không đụng Drive.
- `Task.linkedFileIds` ở `GET/POST/PATCH /api/tasks*` trả đúng danh sách `driveFileId` của `TaskFile` (thay cho `[]`).
- Không ghi Activity (như `/api/files*`; `task_updated` vẫn để sau).

**Ngoài phạm vi:**
- Giao diện drawer chế độ configured (nút gắn / Picker / danh sách file) — làm cùng hoặc sau T59.
- Đồng bộ tên file khi đổi tên trên Drive; dọn `TaskFile` khi file bị xoá trên Drive.
- Kiểm file nằm trong thư mục Taskeo của không gian công việc (bất kỳ file app đọc được bằng `drive.file` đều gắn được).
- Rate limit (T73).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] `GET /api/tasks/[id]/files` trả file của công việc theo `createdAt` giảm dần; công việc của user khác / id sai → 404; chưa đăng nhập → 401; demo → 503 (test route).
- [x] `POST` với id file Docs/Sheets/Slides hợp lệ → 201, dòng `TaskFile` lưu id file đích + tên + mimeType từ Drive (test server với Drive giả).
- [x] `POST` với id lối tắt → lưu id **file đích**; gắn lại cùng đích (qua id gốc hoặc lối tắt) → 409 `already_attached` (test).
- [x] `POST` khi chưa có scope `drive.file` → 403 `drive_not_connected` và **không** gọi `getDrive`; công việc của người khác → 404 và **không** gọi Drive (test).
- [x] `POST` file thùng rác / mime lạ / Drive 404 / 403 quyền → 404 `invalid_target`; 403 rate limit / lỗi khác / quá hạn → 502, log một dòng không có token / tên file (test).
- [x] Công việc đã có 50 file → 409 `too_many_files` (test).
- [x] `DELETE` → 204 và dòng bị xoá; file chưa gắn / công việc lạ → 404 (test).
- [x] `GET /api/tasks`, `GET/PATCH /api/tasks/[id]` trả `linkedFileIds` đúng thứ tự gắn (test `taskFromRecord` + server).
- [x] Mọi truy vấn `TaskFile` đi qua `Task` có `userId` (không có đường đọc / xoá `TaskFile` chỉ theo `taskId`).
- [x] Bốn lệnh typecheck / lint / test / build xanh.

**Tài liệu bị ảnh hưởng:** 04 (file mới ở `server/`, `domain/`), 06 (ba route mới, `linkedFileIds`, mã `too_many_files`), 03 nếu có ghi chú về `TaskFile`.

## 2. Kế hoạch từng phần

Không cần migration: `TaskFile` có từ `20261124072351_init` (khoá `(taskId, driveFileId)`, `ON DELETE CASCADE`).

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Domain thuần: kiểu `TaskFileItem { driveFileId, name, kind, url, createdAt }`, `TaskFilesResponse`, `AttachTaskFileResponse`; `task-files.ts` (`MAX_FILES_PER_TASK = 50`, `TOO_MANY_FILES_CODE`, `taskFileItemFromRecord` / `taskFileItemsFromRecords`, mime lạ → bỏ); `attachTaskFileInputSchema` (strict `{ driveFileId }`); `DRIVE_RESOLVE_FIELDS` (thêm `shortcutDetails`); `TaskRecord.files?` → `linkedFileIds` | mới `src/domain/task-files.ts` (+test); sửa `types.ts`, `validation.ts` (+test), `drive-files.ts`, `task-record.ts` (+test) | feature-builder | Viết trước: map 3 loại, mime lạ → null, url null khi id sai, createdAt ISO; schema strict / id sai; `linkedFileIds` giữ thứ tự, thiếu `files` → `[]`. Đột biến: `linkedFileIds` trả `[]` |
| P2 | Google: tách `checkTarget` sang `drive-target.ts` (tham số `fields`, mặc định giữ `DRIVE_TARGET_FIELDS`), `drive-shortcuts.ts` import lại; thêm `resolveDriveTarget(userId, fileId, deps)` → `ok {id,name,mimeType}` / `not_connected` / `invalid_target` / `error`: kiểm scope trước `getDrive`, lối tắt → kiểm `targetId` theo `DRIVE_FILE_ID_PATTERN` rồi `checkTarget(targetId)`, một hạn 10 s, log an toàn kèm `step`, không ném | mới `src/server/google/drive-target.ts` (+test); sửa `drive-shortcuts.ts` | google-integrator | Drive giả: file gốc; lối tắt → id/tên/mime đích; đích thùng rác / mime lạ / 404 → invalid_target; 403 quyền vs rate limit; quá hạn; không scope → không gọi `getDrive`; log không token / tên file. `drive-shortcuts.test.ts` xanh không sửa. Đột biến: bỏ quy lối tắt, bỏ kiểm scope |
| P3 | `server/tasks.ts`: `taskSelect.files = { select: { driveFileId }, orderBy: [createdAt asc, driveFileId asc] }` cho list / get / create / update | sửa `src/server/tasks.ts`, `tasks.test.ts` | api-builder | Sửa `TASK_SELECT`; ca có `files` → `linkedFileIds` đúng thứ tự. Đột biến: bỏ `orderBy` / bỏ `files` |
| P4 | `server/task-files.ts` (server-only, deps `{ resolveTarget }`, import động google): `listTaskFiles` (qua `task.findFirst({id,userId})`, `createdAt desc`), `attachTaskFile` (kiểm sở hữu + `_count` → `not_found` / `too_many_files` **trước** Google → resolve → create; `P2002` → `already_attached`, `P2003` → `not_found`), `detachTaskFile` (`deleteMany` có `task: { userId }`, count 0 → `not_found`) | mới `src/server/task-files.ts` (+test) | api-builder | Mock Prisma + deps: công việc lạ / đủ 50 → không gọi resolve; lối tắt lưu id đích; P2002; mọi `where` có userId; các nhánh lỗi. Đột biến: bỏ `task: { userId }`, đảo thứ tự kiểm–gọi Google |
| P5 | Route `api/tasks/[id]/files` (GET, POST) và `api/tasks/[id]/files/[driveFileId]` (DELETE), import động `@/server/task-files`, ánh xạ reason → status + code | mới hai `route.ts` + hai `route.test.ts` | api-builder | Theo mẫu `files/attach/route.test.ts`: từng reason, 503 không nạp server, khoá lạ 400, id sai 404 không gọi server. Đột biến: bỏ nhánh 503 |
| P6 | Docs 03 / 04 / 06 | `docs/03-database.md`, `docs/04-architecture.md`, `docs/06-api.md` | tự làm | — |

Thứ tự: P1 → (P2 ∥ P3) → P4 → P5 → P6.

Rủi ro / phụ thuộc:
- P1 là phần duy nhất sửa `types.ts`, `validation.ts`, `domain/drive-files.ts`; phần sau không sửa lại.
- Tách `checkTarget` có thể làm hỏng T018: giữ `fields` mặc định và `FORBIDDEN_LOG_MESSAGE`; `drive-shortcuts.test.ts` phải xanh nguyên vẹn.
- Lối tắt tốn hai lời gọi Drive trong cùng hạn 10 s.
- Đếm rồi tạo không nguyên tử: hai POST đồng thời có thể vượt 50 một chút (chấp nhận, như `createTask`); trùng file bị `P2002` chặn chắc.
- `listTasks` đọc thêm tối đa 2000 × 50 id (nested select, chấp nhận).
- Mime lạ trong DB (lý thuyết) bị bỏ khỏi `GET .../files` nhưng vẫn có trong `linkedFileIds`; ghi ở docs 06.
- Route lồng có `params` dạng Promise (Next 16): đọc `node_modules/next/dist/docs/` trước P5.
- T027 (`fix/T027-token-decrypt-error`, đang `4-review`) chưa merge; dòng README của T027 và T028 nằm kề nhau → có thể xung đột nhỏ khi merge sau.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-02) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `4543de2` | `task-files.test.ts` (19 ca), `validation.test.ts` (attachTaskFileInputSchema), `task-record.test.ts` (3 ca linkedFileIds). Viết trước: 10 ca đỏ → xanh. Đột biến: `linkedFileIds: []` → 1 đỏ; bỏ lọc mime lạ → 6 đỏ; đã hoàn nguyên. Còn nợ: test giá trị `DRIVE_RESOLVE_FIELDS` (thêm ở P2) | ✅ | ✅ | ✅ 3254 | ✅ |
| P2 | `dd0163a` | `drive-target.test.ts` (32 ca: scope, file gốc, lối tắt, đích hỏng, 403 quyền / rate limit, hạn 10 s, log an toàn), `drive-files.test.ts` (giá trị `DRIVE_RESOLVE_FIELDS`). `drive-shortcuts.test.ts` xanh, 0 dòng sửa. Đột biến: tắt quy lối tắt → 5 đỏ; bỏ kiểm scope → 2 đỏ; đã hoàn nguyên | ✅ | ✅ | ✅ 3290 | ✅ |
| P3 | `19d0ec8` | `tasks.test.ts`: `TASK_SELECT` có `files` + 4 ca `linkedFileIds` (list / get / create / update). `taskSelect` đổi `as const` → `satisfies Prisma.TaskSelect`. Đột biến: bỏ `files` → 8 đỏ; bỏ `orderBy` → 8 đỏ; đã hoàn nguyên. Thứ tự thật do Postgres sắp, chỉ kiểm qua select (Prisma mock) | ✅ | ✅ | ✅ 3290 | ✅ |
| P4 | `ebae224` | `task-files.test.ts` (18 ca): kiểm sở hữu / đủ 50 file trước Google, lối tắt lưu id đích, P2002 / P2003, ánh xạ từng trạng thái resolve, mime lạ → `invalid_target` không ghi, mọi `where` có `userId`. Đột biến: bỏ `task: { userId }` khi xoá → 1 đỏ; gọi resolve trước kiểm sở hữu → 2 đỏ; đã hoàn nguyên | ✅ | ✅ | ⚠️ 3307/3308 — ca đỏ duy nhất là `global-error.test.tsx` do `src/app/global-error.tsx` bị sửa ngoài T028 (bỏ `lang="vi"`), không thuộc commit này | ✅ |
| P5 | `97b17be` | Hai `route.test.ts` (55 ca): 401 / 503 không nạp server, id sai → 404 không gọi server, body sai / khoá lạ / JSON hỏng → 400, từng reason → status + code, GET 200, DELETE 204 / 404, lỗi lạ → 500 không lộ message. Đột biến: bỏ nhánh 503 → 3 đỏ; bỏ kiểm viewer → 12 đỏ; đã hoàn nguyên. (`global-error.tsx` sửa ngoài T028 đã hoàn nguyên theo yêu cầu người dùng; ca đỏ ở P4 hết) | ✅ | ✅ | ✅ 3363 | ✅ |
| P6 | `feb3716` | chỉ docs (03 `TaskFile`, 04 file mới, 06 ba route + `too_many_files` + `linkedFileIds`) | — | — | — | — |

## 4. Review code

Reviewer đã chạy (trên `git diff develop...HEAD` @ `a58eb17`): `layer-reviewer`; review TypeScript và review bảo mật bằng agent `general-purpose` theo checklist của repo (máy này không có agent `typescript-reviewer` / `security-reviewer`). Không có CRITICAL / HIGH. Các phát hiện dưới đây đã đọc lại code để xác nhận.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `docs/tasks/T028-task-drive-files.md` mục 2 | Ba dòng log P4–P6 của mục 3 bị chèn nhầm vào bảng kế hoạch mục 2 (script ghi log tìm dòng `\| P3 \| \``, khớp cả dòng kế hoạch) | layer |
| R2 | LOW | `src/server/tasks.ts:28` · `src/server/task-files.ts:61` | `taskSelect.files` không có `take` trong khi `listTaskFiles` cắt ở 50; đếm-rồi-tạo không atomic có thể làm công việc vượt 50 file → `linkedFileIds` không có trần, hai danh sách lệch nhau | security + typescript |
| R3 | LOW | `src/server/tasks.ts` (`listTasks`) | `GET /api/tasks` có thể trả tới 2000 × 50 id (vài MB); chỉ ảnh hưởng dữ liệu của chính user, spec đã chấp nhận | security |
| R4 | LOW | `src/server/task-files.ts:21-23` | Khai lại `interface AttachTaskFileInput` trùng tên với type `z.infer` ở `domain/validation.ts:291` | typescript |
| R5 | LOW | `src/server/task-files.ts:97` | Công việc đủ 50 file gắn lại một file đã có → `too_many_files` thay vì `already_attached` (cùng 409, thứ tự chưa ghi trong docs) | typescript |
| R6 | LOW | `src/server/google/drive-target.ts:153` | Lối tắt đã vào thùng rác nhưng đích còn tốt vẫn được gắn (không kiểm `read.data.trashed` trước khi theo lối tắt) | typescript |
| R7 | LOW | `src/server/task-files.ts:40-47` | `isUniqueViolation` / `isForeignKeyViolation` chép nhau, ép kiểu `as { code?: unknown }`; `projects.ts:62` có bản sao tương tự | typescript |
| R8 | LOW | `docs/04-architecture.md` | Nghi thiếu hai `route.ts` mới trong docs 04 | layer |

## 5. Fix bug

Người dùng chọn sửa R2, R4, R6 (2026-12-02). Commit trước bước 5: `2e93954`.

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: chuyển ba dòng log P4–P6 từ mục 2 sang mục 3 (sửa trước khi ghi bảng mục 4) | `2e93954` |
| R2 | đã sửa: `taskSelect.files` thêm `take: MAX_FILES_PER_TASK`; comment ghi rõ khi vượt do đua thì `linkedFileIds` giữ 50 file sớm nhất, `GET .../files` trả 50 file muộn nhất. Test: `TASK_SELECT.files.take = 50`; đột biến bỏ `take` → 8 đỏ | `285456e` |
| R3 | để sau: spec đã chấp nhận tải lớn của `GET /api/tasks`; R2 đã đặt trần 50 id mỗi công việc | — |
| R4 | đã sửa: bỏ `interface AttachTaskFileInput`, dùng type từ `domain/validation.ts` (không file nào import từ `server/task-files`) | `285456e` |
| R5 | để sau: người dùng không chọn sửa; thứ tự `too_many_files` trước `already_attached` chưa ghi vào docs 06 | — |
| R6 | đã sửa: lối tắt `trashed` → `invalid_target`, chỉ một `files.get`. Test mới; đột biến bỏ dòng kiểm → 1 đỏ | `285456e` |
| R7 | để sau: gộp helper mã lỗi Prisma (`task-files.ts`, `projects.ts`) ở một nhiệm vụ dọn dẹp | — |
| R8 | bỏ qua: không tái hiện được — docs 04 không liệt kê từng `route.ts`, chỉ có mẫu chung (dòng 144) | — |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 3364/3364 · build ✅

## 6. Review lại

Vòng 1 (trên `git diff 2e93954..HEAD`, cùng ba reviewer ở bước 4):

- `layer-reviewer`: một phát hiện **R9 · LOW** · `docs/06-api.md` — dòng `linkedFileIds` chưa ghi trần 50 và chuyện lệch với `GET .../files` khi vượt do đua (mới chỉ có trong comment `server/tasks.ts`). Đã sửa ngay (chỉ docs, đúng phạm vi bước 7 mục 3), commit ở dòng dưới.
- Bảo mật: không có phát hiện (lọc `userId` giữ nguyên; `take` chỉ cắt dòng con; nhánh lối tắt trong thùng rác không log, không gọi Drive thêm; không scope / log mới).
- TypeScript: không có phát hiện (`satisfies Prisma.TaskSelect` vẫn đúng, comment 50 sớm nhất / 50 muộn nhất chính xác, test R2 / R6 đỏ được).

Không còn CRITICAL / HIGH → sang bước 7.

## 7. Final

**Tóm tắt:** Server lưu và trả file Google Docs / Sheets / Slides gắn vào công việc qua bảng `TaskFile` (không cần migration). Ba route mới `GET` / `POST /api/tasks/[id]/files` và `DELETE /api/tasks/[id]/files/[driveFileId]`; `POST` kiểm công việc thuộc user + trần 50 file trước khi gọi Google, quy id lối tắt về file đích (`resolveDriveTarget`, scope `drive.file`, hạn 10 s, log an toàn), lưu tên / mimeType lấy từ Drive. `linkedFileIds` của `/api/tasks*` trả danh sách thật (tối đa 50, theo thứ tự gắn). `checkTarget` tách sang `server/google/drive-target.ts`, hành vi T018 giữ nguyên. Giao diện chưa đổi: drawer vẫn đọc store demo tới T59.

**Tiêu chí nghiệm thu:** đạt cả 10 (đánh dấu ở mục 1). Verifier cuối: typecheck ✅ · lint ✅ · test ✅ 116 file / 3364 test · build ✅. Mọi ghi `TaskFile` chỉ có `create` (sau kiểm sở hữu) và `deleteMany` có `task: { userId }`.

**Tài liệu đã cập nhật:** 03 (`TaskFile`), 04 (`server/task-files.ts`, `server/google/drive-target.ts`, `domain/task-files.ts`, `tasks.ts`, `task-record.ts`), 06 (ba route, mã `too_many_files`, `linkedFileIds` + trần 50), `docs/tasks/README.md`.

**Merge vào develop:** commit `c015359`, 2026-12-02. Lần merge đầu xung đột ở `docs/tasks/README.md` (dòng T027 vừa merge và dòng T028 cùng thêm dưới T026) → huỷ, người dùng cho gộp lại giữ cả hai dòng; 4 lệnh xanh trên bản gộp trước khi commit (3382 test, gồm test của T027).

**Sheet nhiệm vụ:** dòng T60 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo).

**Việc để sau:**
- Giao diện drawer chế độ configured (danh sách file, gắn qua Picker / danh sách `/api/files`, bỏ gắn) — cùng hoặc sau T59.
- R3: tải lớn của `GET /api/tasks` (tối đa 2000 × 50 id).
- R5: ghi vào docs 06 rằng công việc đủ 50 file gắn lại file đã có trả `too_many_files` trước `already_attached`.
- R7: gộp helper mã lỗi Prisma (`task-files.ts`, `projects.ts`).
- Đồng bộ tên khi file đổi tên trên Drive; dọn `TaskFile` khi file bị xoá; kiểm thứ tự `linkedFileIds` trên DB thật (Prisma bị mock trong test).
