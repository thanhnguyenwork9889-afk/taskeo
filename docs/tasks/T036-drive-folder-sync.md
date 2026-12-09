# T036 · Đồng bộ thư mục Drive khi đổi tên / xoá không gian, dự án + khôi phục thư mục trong thùng rác

| | |
|---|---|
| Nhánh | `feat/T036-drive-folder-sync` |
| Tạo từ | `develop` @ `89b7abb` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T84** "Đồng bộ thư mục Drive khi đổi tên / xoá không gian, dự án; xử lý thư mục nằm trong thùng rác" (từ ghi chú T31 = T013: "đổi tên / xoá thư mục khi sửa không gian, thư mục trong thùng rác").

## 1. Docs – yêu cầu

**Mục tiêu:** Ở chế độ `configured`, thư mục Drive của không gian / dự án (T013) đi theo vòng đời của nó trong Taskeo: đổi tên trong app thì thư mục đổi tên theo; xoá trong app thì thư mục **được giữ lại** (không mất dữ liệu) nhưng đổi tên để người dùng biết nó không còn gắn với Taskeo; và khi người dùng đã tự chuyển thư mục vào thùng rác Drive mà app cần ghi vào nó, app khôi phục thư mục thay vì tạo file / lối tắt / thư mục con vào thùng rác.

**Hiện trạng (`develop` @ `89b7abb`):**
- `updateSpace` / `updateProject` chỉ sửa DB; `deleteSpace` / `deleteProject` chỉ xoá DB (`src/server/spaces.ts`, `src/server/projects.ts`). Docs 02 ghi rõ "Không đồng bộ khi sửa / xoá".
- `ensureSpaceFolderId` / `ensureProjectFolderId` (`src/server/drive-folder-sync.ts`) trả ngay `driveFolderId` đã lưu mà không kiểm thư mục còn sống. Ba nơi ghi vào thư mục đều đi qua đây: `createProject` (thư mục cha), `createFile` và `attachFile` (`src/server/drive-files.ts`). Thư mục đã vào thùng rác → file / lối tắt / thư mục con mới cũng nằm trong thùng rác (vô hình với người dùng); thư mục bị xoá vĩnh viễn → Google 404 → 502.
- `DriveFilesClient` đã có `files.get` và `files.update` (T035). Khuôn best-effort có sẵn: `runWithDeadline`, `classifyDriveError`, `driveErrorLogFields`, `isSilentDriveError`, `DRIVE_TOTAL_TIMEOUT_MS` (`drive-provision.ts`).
- Người dùng đã chọn (2026-12-09): xoá → giữ thư mục, đổi tên + gỡ appProperties; thư mục trong thùng rác → khôi phục, đã xoá vĩnh viễn → tạo thư mục mới.

**Phạm vi:**
- **Server Google** (module mới trong `src/server/google/`, `server-only`, cùng khuôn best-effort với `drive-provision.ts`: kiểm scope `drive.file` trước, không có → không gọi Google và không nạp `googleapis`; hạn tổng 10 s, có huỷ request; lỗi chỉ log một dòng an toàn; không ném):
  - `renameDriveFolder(userId, { folderId, name, kind })`: `files.update { name: toDriveFolderName(...) }`. 404 / thư mục không đọc được → im lặng bỏ qua (không log lỗi).
  - `detachDriveFolder(userId, { folderId, name, kind })` (khi xoá): `files.update` đổi tên thành `"<tên> (đã xoá khỏi Taskeo)"` (chuẩn hoá qua `toDriveFolderName`, hậu tố giữ nguyên khi tên dài — cắt phần tên) và đặt các khoá `taskeoRole` / `taskeoSpaceId` / `taskeoProjectId` trong `appProperties` về `null`. Không chuyển vào thùng rác, không xoá, không đụng nội dung.
  - `ensureDriveFolderUsable(drive, folderId)`: `files.get(fields: "id,trashed")` → `trashed: true` → `files.update { trashed: false }` → `"ok"`; còn sống → `"ok"`; 404 → `"gone"`; lỗi khác lan ra cho nơi gọi.
- **Hàm thuần** (`src/domain/drive-folder-name.ts`): dựng tên thư mục "đã xoá" (hậu tố cố định, tổng không quá giới hạn 200 code point, tên rỗng → tên mặc định).
- **Đổi tên:** `updateSpace` / `updateProject` khi input có `name` **khác** tên cũ và bản ghi có `driveFolderId` → sau khi DB ghi thành công gọi `renameDriveFolder`. Drive lỗi / quá hạn / chưa kết nối không đổi kết quả PATCH (vẫn 200, cùng hình dạng).
- **Xoá:** `deleteSpace` / `deleteProject` đọc `name` + `driveFolderId` trong cùng bước xoá (lọc `userId`), xoá DB, rồi nếu có `driveFolderId` gọi `detachDriveFolder`. Xoá không gian chỉ xử lý thư mục không gian (thư mục dự án con nằm bên trong, giữ nguyên). Drive lỗi không đổi kết quả DELETE.
- **Thư mục trong thùng rác:** `ensureSpaceFolderId` / `ensureProjectFolderId` khi đã có id lưu → kiểm bằng `ensureDriveFolderUsable` (dự án: bảo đảm thư mục không gian trước, rồi mới kiểm thư mục dự án). `"gone"` → xoá id cũ có điều kiện (`driveFolderId = <id cũ>`), tạo thư mục mới như đường tạo bù hiện có (ghi có điều kiện + đọc lại). Lỗi khi kiểm → dùng id cũ như trước T036 (fail-open; đổi ở bước 5 theo R3, trước đó là `null`). Chưa có scope → giữ hành vi cũ.
- **Giao diện:** hộp thoại xoá không gian / dự án ở `configured` thêm một câu: thư mục Google Drive được giữ lại và đổi tên thành "… (đã xoá khỏi Taskeo)". Demo không đổi.
- **Docs:** 02 (thay dòng "Không đồng bộ khi sửa / xoá" bằng hành vi mới, thêm khôi phục thùng rác), 04 (module mới), 06 (`PATCH` / `DELETE` không gian, dự án: tác dụng phụ Drive best-effort). Sửa TC14 nếu cần cho khớp ("Thư mục Drive không bị xoá, được đổi tên").

**Ngoài phạm vi:**
- Chuyển file trong thư mục dự án đã xoá về thư mục không gian (file đó sẽ không còn hiện trong app vì thư mục dự án không còn trong DB) — ghi vào việc để sau.
- Đồng bộ ngược từ Drive (người dùng đổi tên thư mục trên Drive → tên trong app) và đồng bộ tên file (T85).
- Khôi phục khi chỉ **đọc** danh sách file (`GET /api/files`) — chỉ khôi phục khi app cần ghi.
- Thư mục gốc "Taskeo" trong thùng rác (đã xử lý ở T013: tạo thư mục gốc mới).
- Hàng đợi / thử lại khi Drive lỗi lúc đổi tên / xoá; rate limit (T73).
- Chuyển thư mục khi đổi không gian của dự án (API hiện không cho đổi `spaceId`).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Test hàm thuần tên "đã xoá": tên thường, tên dài sát giới hạn (hậu tố còn nguyên, tổng ≤ 200 code point), tên rỗng.
- [x] Test module Drive với client giả: đổi tên gọi `files.update` đúng `fileId` + tên chuẩn hoá; detach gọi `update` với tên "đã xoá" và `appProperties` các khoá Taskeo = `null`, **không** gửi `trashed`; chưa có scope → không gọi Google; 404 → im lặng; lỗi khác / quá hạn → không ném, log một dòng không có token / URL.
- [x] Test `ensureDriveFolderUsable`: còn sống → không gọi `update`; trong thùng rác → `update { trashed: false }`; 404 → `"gone"`.
- [x] Test `updateSpace` / `updateProject`: đổi tên có `driveFolderId` → gọi đổi tên Drive; không đổi tên / tên giống cũ / không có `driveFolderId` / không thấy bản ghi → không gọi; Drive lỗi → kết quả như cũ.
- [x] Test `deleteSpace` / `deleteProject`: có `driveFolderId` → gọi detach với tên cũ; không có → không gọi; bản ghi của user khác → `false`, không gọi Drive; Drive lỗi → vẫn `true`.
- [x] Test `ensureSpaceFolderId` / `ensureProjectFolderId`: thư mục trong thùng rác → khôi phục, trả id cũ; `"gone"` → tạo thư mục mới, ghi có điều kiện thay id cũ, trả id mới; dự án: kiểm thư mục không gian trước; kiểm lỗi → id cũ (R3). Test cũ của `createFile` / `attachFile` / `createProject` còn xanh.
- [x] Route `PATCH` / `DELETE` `/api/spaces/[id]` và `/api/projects/[id]` giữ nguyên mã trạng thái và hình dạng phản hồi (test route có sẵn xanh).
- [x] Hộp thoại xoá không gian / dự án ở `configured` có câu về thư mục Drive (test jsdom); demo không có câu này.
- [x] Chế độ demo không đổi; 4 lệnh typecheck / lint / test / build xanh.
- [x] Docs 02, 04, 06 cập nhật.

**Tài liệu bị ảnh hưởng:** 02 Google · 04 kiến trúc · 06 API.

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Domain: `DriveFolderKind = "space" \| "project"`, `defaultDriveFolderName(kind)`, `DETACHED_FOLDER_SUFFIX = " (đã xoá khỏi Taskeo)"`, `toDetachedDriveFolderName(raw, kind)` (chuẩn hoá bằng `toDriveFolderName`, cắt phần tên theo code point để tổng ≤ 200, nối hậu tố) | `src/domain/drive-folder-name.ts` (+ `.test.ts`) | feature-builder | tên thường; tên 200 code point có emoji ở chỗ cắt (hậu tố nguyên, ≤ 200, không nửa surrogate); rỗng / vô hình → tên mặc định theo kind. Đột biến: bỏ trừ độ dài hậu tố; cắt bằng `.slice` |
| P2a | `src/server/google/drive-folder-lifecycle.ts`: `renameDriveFolder(userId, { folderId, name, kind }, deps)` và `detachDriveFolder(...)` (`files.update` tên "đã xoá" + `appProperties` 3 khoá Taskeo = `null`, không `trashed`). Khuôn best-effort của `drive-provision` (kiểm scope → hạn 10 s → 404 / 403 quyền im lặng → lỗi khác log 1 dòng `{ userId, op, ...driveErrorLogFields }`), không ném. Sửa comment `update` ở `DriveFilesClient` | `drive-folder-lifecycle.ts` (+ `.test.ts`), `drive-folders.ts` (comment) | google-integrator | client giả: đúng `fileId` + tên chuẩn hoá; detach không có `trashed`; thiếu scope → không `getDrive`; chưa kết nối / 404 / 403 → không log; 500 gaxios → 1 dòng log không token / URL / id; quá hạn → resolve, signal abort. Đột biến: bỏ kiểm scope; thêm `trashed`; bỏ nhánh 404; log lỗi gốc |
| P2b | `src/server/google/drive-folder-trash.ts`: `ensureDriveFolderUsable(drive, folderId, { signal })` → `"ok" \| "gone"` (`get id,trashed`; trashed → `update { trashed: false }`; chỉ 404 → `"gone"`; khác lan ra). Bọc theo user: `checkDriveFolderUsable(userId, folderId, deps)` → `"ok" \| "gone" \| "not_connected" \| "error"`, không ném, log 1 dòng có `step` | `drive-folder-trash.ts` (+ `.test.ts`) | google-integrator | còn sống → không `update`; trashed → `update { trashed: false }`; 404 → `"gone"`; 403 / 500 → lan ra; signal huỷ → không `get`; wrapper: thiếu scope / chưa kết nối → `"not_connected"`; 500 / quá hạn → `"error"` + log an toàn. Đột biến: `!trashed`; dùng `isDriveFileUnavailable` (403 → gone); nuốt lỗi thành `"gone"` |
| P3 | `spaces.ts`: `updateSpace` đọc tên cũ khi có `name`, sau update nếu tên đổi và có `driveFolderId` → `renameDriveFolder`. `deleteSpace` dùng `prisma.space.delete({ where: { id, userId }, select: { name, driveFolderId } })`, `P2025` → `false`, có id → `detachDriveFolder` với tên cũ. Comment route | `src/server/spaces.ts`, `spaces.test.ts`, `src/app/api/spaces/[id]/route.ts` (comment) | api-builder | đổi tên → rename tên mới; không `name` / tên giống / không id / `count 0` → không gọi; xoá → detach tên cũ; `P2025` → `false`, không Drive; lỗi DB khác ném; `where` có `userId`. Đột biến: bỏ so tên; truyền tên mới vào detach; bỏ `userId` |
| P4 | `projects.ts`: như P3 cho `updateProject` (đọc trước thêm `name`, `driveFolderId`; nhánh `conflict` / `P2002` không gọi Drive) và `deleteProject`. Comment route | `src/server/projects.ts`, `projects.test.ts`, `src/app/api/projects/[id]/route.ts` (comment) | api-builder | như P3 + `conflict` / `P2002` → không rename; mock `checkDriveFolderUsable` = `"ok"` trong `beforeEach`; test `createProject` cũ xanh. Đột biến: rename trước `updateMany`; bỏ kiểm `driveFolderId` |
| P5 | `drive-folder-sync.ts`: đã có id → `checkDriveFolderUsable`: `ok` / `not_connected` → id cũ; `error` → `null`; `gone` → xoá có điều kiện (`driveFolderId = oldId`) rồi tạo bù như cũ. Dự án: bảo đảm thư mục không gian **trước**, rồi kiểm thư mục dự án. Thêm mock module mới vào `drive-files.test.ts` | `src/server/drive-folder-sync.ts`, `drive-folder-sync.test.ts`, `drive-files.test.ts` (mock) | api-builder | 4 nhánh trạng thái; thứ tự xoá < provision < ghi < đọc; không gian kiểm trước dự án; không gian `error` → không kiểm dự án; dự án `gone` → provision đúng `parentFolderId`; `userId` trong mọi `where`; test `createFile` / `attachFile` / `createProject` xanh. Đột biến: bỏ `driveFolderId: oldId`; đảo thứ tự; coi `not_connected` như `error` |
| P6 | Hộp thoại xoá không gian / dự án: `!isDemo` → thêm câu "Thư mục Google Drive … được giữ lại và đổi tên thành “… (đã xoá khỏi Taskeo)”" | `space-delete-dialog.tsx`, `project-delete-dialog.tsx`, `*.hook.test.tsx` | feature-builder | configured có câu, demo không; kiểm `tsc --listFilesOnly` có file test. Đột biến: bỏ `!isDemo`; bỏ câu |
| P7 | Docs 02 (thay "Không đồng bộ khi sửa / xoá"), 04 (2 module mới, bước kiểm ở `drive-folder-sync`), 06 (PATCH / DELETE: tác dụng phụ Drive best-effort, mã không đổi, trễ tới 10 s) | `docs/02-google-cloud.md`, `docs/04-architecture.md`, `docs/06-api.md` | tự làm | 4 lệnh |

Thứ tự: đợt 1 P1 ‖ P2b ‖ P6 → đợt 2 P2a → đợt 3 P3 ‖ P4 ‖ P5 → P7. Route test có sẵn không sửa, chỉ phải xanh.

Rủi ro / phụ thuộc:
- **Thư mục con bị trash theo cha** (`trashed: true`, `explicitlyTrashed: false`): `update { trashed: false }` lên con có thể không có tác dụng. Đề xuất (lệch nhỏ so với mục 1, cần duyệt): P2b xin `fields: "id,trashed"` trong phản hồi `update`, vẫn `trashed` → trả `"gone"` để tạo thư mục mới thay vì ghi vào thùng rác. Ca thư mục gốc "Taskeo" bị trash kéo theo thư mục không gian → rơi vào nhánh này.
- Chỉ 404 là `"gone"`; 403 lúc kiểm → `"error"` → 502 như cũ (tránh tạo thư mục mới khi chỉ dính rate limit).
- Đổi tên và xoá chạy đua: Drive có thể nhận tên thường sau khi detach; hai PATCH đồng thời có thể lệch tên. Chấp nhận (không có hàng đợi), lần đổi tên sau sửa lại.
- Đọc + xoá nguyên tử bằng `delete({ where: { id, userId }, select })` (Prisma 6.19), bắt `P2025` → 404 như cũ; mock test chuyển từ `deleteMany` sang `delete`. `DELETE /api/spaces/[id]` đi qua `deleteSpaceWithCalendarEvents` → `deleteSpace`, nên gắn ở `deleteSpace` là đủ.
- PATCH / DELETE `await` Drive (tối đa 10 s, như `createSpace`). Không dùng `after()` đợt này (cần request scope, khó test, `deleteSpace` còn được gọi qua `task-calendar.ts`); để sau nếu thấy chậm.
- Tạo file / gắn file / tạo dự án thêm 1–2 lần `files.get`; ca xấu nhất có thể > 30 s. Chấp nhận, ghi nhận.
- Demo không nạp `googleapis`: hai module mới chỉ `import type`, dùng `defaultDeps` của `drive-provision`.
- `appProperties: null` có thể không qua kiểu `Schema$File` → ép kiểu cục bộ có comment.
- Câu trong hộp thoại hiện ở mọi tài khoản `configured`, kể cả chưa kết nối Drive (client không có `driveFolderId` của dự án). Giữ đúng mục 1.
- TC14 chỉ có ở sheet (tab Test case): cập nhật ở bước 7.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-09), đồng ý cả đề xuất "khôi phục xong vẫn `trashed` → `"gone"`" ở P2b.

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `ec0830b` | 7 (`drive-folder-name`); đột biến: bỏ trừ độ dài hậu tố → 2 đỏ, `.slice` thay `Array.from` → 1 đỏ | ✅ | ✅ | ✅ 4226 | ✅ |
| P2b | `bad9b80` | 22 (`drive-folder-trash`); đột biến: `!trashed`, 403 → gone, nuốt lỗi thành gone, bỏ kiểm sau untrash → đều đỏ | ✅ | ✅ | ✅ 4226 | ✅ |
| P6 | `5941397` | 4 (2 hộp thoại × configured / demo, jsdom); đột biến: bỏ `!isDemo`, bỏ câu → đều đỏ | ✅ | ✅ | ✅ 4226 | ✅ |
| P2a | `b1d1521` | 24 (`drive-folder-lifecycle`); đột biến: bỏ kiểm scope, thêm `trashed`, bỏ nhánh 404/403, log lỗi gốc → đều đỏ | ✅ | ✅ | ✅ 4226 | ✅ |
| P3 | `2f732a8` | 10 (`spaces`); đột biến: bỏ so tên, sai tên khi detach, bỏ `userId` ở `delete` → đều đỏ | ✅ | ✅ | ✅ 4254 | ✅ |
| P4 | `8ca11ca` | 11 (`projects`); đột biến: rename trước `updateMany`, bỏ kiểm `driveFolderId`, sai tên detach, bỏ `userId` → đều đỏ | ✅ | ✅ | ✅ 4254 | ✅ |
| P5 | `0b231b4` | 13 (`drive-folder-sync`) + mock ở `drive-files.test.ts`; đột biến: bỏ `driveFolderId: oldId`, đảo thứ tự kiểm, coi `not_connected` như `error` → đều đỏ | ✅ | ✅ | ✅ 4254 | ✅ |
| P7 | `7afbe9a` | — (docs 02, 04, 06) | ✅ | ✅ | ✅ 4254 | ✅ |

Ghi chú: P1 / P2b / P6 / P2a kiểm chung một lần (4226 test), P3 / P4 / P5 / P7 kiểm chung một lần (4254 test, `src/server` chạy 2 lần không chập chờn). Agent `planner`, `typescript-reviewer`, `security-reviewer` không có trong phiên này: kế hoạch dùng agent `Plan`.

## 4. Review code

Reviewer đã chạy: `layer-reviewer`; TypeScript và bảo mật do agent `general-purpose` đóng vai (phiên này không có `typescript-reviewer` / `security-reviewer`). Bảo mật: không có CRITICAL / HIGH / MEDIUM.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | CRITICAL | `src/server/drive-files.ts:243-244` | `resolveTargetFolder` trả `driveFolderId` đã lưu ngay, không qua `ensure*` → `createFile` / `attachFile` không bao giờ kiểm / khôi phục thư mục trong thùng rác (ca thường gặp). Chỉ `createProject` được hưởng P5. Đã xác nhận bằng đọc code | typescript |
| R2 | HIGH | `src/server/drive-files.test.ts:32-35` | Mock `checkDriveFolderUsable` = `"ok"` và không ca nào kiểm nó được gọi khi đã có id → R1 lọt qua với test xanh | typescript |
| R3 | MEDIUM | `src/server/drive-folder-sync.ts` (`verifyStoredFolder`) | `"error"` (5xx / quá hạn / 403 rate limit thoáng qua) → `null`: trước đây id lưu dùng được ngay, nay `createProject` mất thư mục dự án và `createFile` / `attachFile` thành 502 | typescript |
| R4 | MEDIUM | `src/server/drive-files.ts:262-264` | Comment "tối đa ~30 s" đã cũ: thêm 1–2 lần kiểm, ca xấu ~50 s | typescript |
| R5 | MEDIUM | `src/server/task-calendar.ts:422`, `spaces.ts` | `DELETE` không gian chờ detach (≤ 10 s) rồi mới xoá sự kiện Calendar (ngân sách riêng) → trễ cộng dồn (~18 s) | typescript, security (LOW) |
| R6 | MEDIUM | `docs/tasks/README.md` | Commit `2a074ad` làm README rỗng | layer |
| R7 | LOW | `src/server/drive-folder-sync.ts` (nhánh `"gone"`) | Xoá id cũ lỗi → ghi có điều kiện không khớp → đọc lại trả id cũ đã biết là mất; thư mục mới thành mồ côi | typescript |
| R8 | LOW | `src/server/projects.ts:263-264` | `updateProject` đổi tên theo `driveFolderId` đọc **trước** update (không gian dùng id đọc sau) → có thể đổi tên thư mục cũ | typescript |
| R9 | LOW | `src/server/drive-folder-sync.ts:136-150, 185-199` | N request đồng thời cùng thấy `"gone"` → N thư mục được tạo, chỉ 1 được lưu (mồ côi rỗng, có giới hạn) | security |
| R10 | LOW | `src/server/google/drive-folder-trash.ts:57-66` | Thư mục người dùng cố ý bỏ vào thùng rác bị khôi phục tự động | security |
| R11 | LOW | `src/server/spaces.ts:131`, `projects.ts:69` | `isRecordNotFound` / `hasPrismaCode` lặp ở 2 file | layer, typescript |
| R12 | LOW | `src/server/spaces.ts:118-119` | Thêm một `findFirst` mỗi PATCH có `name`, kể cả không gian không có thư mục | typescript |
| R13 | LOW | `src/server/google/drive-folder-lifecycle.ts:108-112` | `as unknown as` bỏ kiểm kiểu toàn bộ object `appProperties` | typescript |
| R14 | LOW | `src/server/google/drive-folder-trash.ts:91-106` | `step` gán trong closure, TS thu hẹp thành `"get"` (chỉ ở mức kiểu) | typescript |
| R15 | LOW (có từ trước) | `src/server/http.ts:71` | `handleUnexpected` log `error.message` + `stack`; lỗi Prisma khác P2025 từ `delete*` đi tới đây | security |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: `resolveTargetFolder` luôn kiểm scope (thiếu → 403 như cũ, không gọi Google) rồi luôn gọi `ensure*` (tự trả id cũ khi dùng được, khôi phục / tạo lại khi cần) | (commit này) |
| R2 | đã sửa: 12 test mới cho `createFile` / `attachFile` có id lưu (thư mục mất → dùng id mới làm `parentId`; `ensure*` null → `drive_error`; thiếu scope → 403). Đột biến: trả lại early return → 14 test đỏ | (commit này) |
| R3 | đã sửa: kiểm lỗi → dùng id cũ (fail-open), chỉ `"gone"` mới tạo lại; mục 1, docs 02 cập nhật. Đột biến: coi `"error"` như tạo lại → 4 đỏ | (commit này) |
| R4 | đã sửa: JSDoc `createFile` và docs 02 ghi ca xấu ≈ 50 s | (commit này) |
| R5 | bỏ qua (chấp nhận): ghi độ trễ cộng dồn ~18 s vào docs 06; chạy song song detach / Calendar để sau | (commit này, docs) |
| R6 | đã sửa: khôi phục README từ `853ae0a` + dòng T036 | `b8640dd` |
| R7 | đã sửa: đọc lại ra đúng id đã mất → `null`. Đột biến: bỏ chặn → 2 đỏ | (commit này) |
| R8 | đã sửa: `updateProject` đổi tên theo `driveFolderId` đọc sau update (không lộ ra phản hồi). Đột biến: dùng id đọc trước → 3 đỏ | (commit này) |
| R9 | để sau (LOW): bỏ provision khi bước xoá id cũ `count === 0` | |
| R10 | bỏ qua: người dùng đã chọn khôi phục (2026-12-09) | |
| R11 | để sau (LOW): gom `isRecordNotFound` / `hasPrismaCode` vào một helper chung | |
| R12 | để sau (LOW) | |
| R13 | để sau (LOW) | |
| R14 | bỏ qua: chỉ ở mức kiểu, giá trị log đúng | |
| R15 | để sau (LOW, có từ trước T036): `handleUnexpected` chỉ nên log `error.name` + mã Prisma | |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 4268 · build ✅. Lần chạy đầu có 1 test jsdom ngoài diff lỗi (`project-detail-docs.hook.test.tsx`, `findByRole` quá hạn); chạy riêng 3 lần và chạy lại toàn bộ 2 lần đều xanh → chập chờn khi máy tải nặng, không do T036 (ghi vào việc để sau).

## 6. Review lại

Vòng 1 (`git diff f98034f..HEAD`, cùng ba reviewer): **không còn CRITICAL / HIGH**. R1, R2, R3, R4, R7, R8 xác nhận đã sửa đúng; `layer-reviewer` không có phát hiện; bảo mật chỉ có LOW (trùng R9, và 403 kéo dài bị coi là dùng được do fail-open — chấp nhận).

Phát hiện mới:

| # | Mức | Vấn đề | Xử lý |
|---|---|---|---|
| R16 | MEDIUM | Hạn client 45 s (`create-doc-api.ts`, `attach-doc-api.ts`) ngắn hơn ca xấu phía server ≈ 50 s sau R1 → client bỏ cuộc khi server vẫn tạo file (mồ côi / trùng khi thử lại); docs 02 dòng 122 còn ghi ~30 s / 45 s | đã sửa: hạn tạo / gắn file 60 s (test hằng số cập nhật), comment + docs 02 dòng 122. `task-files-api.ts` giữ 45 s (gắn file vào công việc không qua bước kiểm thư mục). Thay đổi chỉ là hằng số + chữ, không chạy vòng review thứ 2; `verifier` bước 7 phủ |
| R17 | LOW | Scope kiểm 3–5 lần mỗi lần tạo / gắn file | để sau |
| R18 | LOW | Mô tả "khôi phục thêm một lời gọi" chưa chính xác (get + untrash chung hạn 10 s) | đã sửa trong docs 02 dòng 122 |
| R19 | LOW | Untrash lỗi 5xx → fail-open trả id thư mục đang trong thùng rác (giống trước T036) | để sau |
| R20 | LOW | Mock `checkDriveFolderUsable` ở `drive-files.test.ts` có thể thừa | để sau |

## 7. Final

**Tóm tắt:** Ở chế độ `configured`, thư mục Drive của không gian / dự án đi theo vòng đời của nó. Đổi tên trong app → `renameDriveFolder` đổi tên thư mục. Xoá → đọc tên + id trong cùng câu `delete … select` (lọc `userId`), rồi `detachDriveFolder` giữ thư mục, đổi tên `"<tên> (đã xoá khỏi Taskeo)"`, gỡ `appProperties` Taskeo; hộp thoại xoá báo điều này. Trước khi ghi vào thư mục đã lưu (tạo dự án, tạo tài liệu, gắn file), `ensure*` gọi `checkDriveFolderUsable`: trong thùng rác → khôi phục; mất hẳn hoặc khôi phục không được (cha vẫn trong thùng rác) → tạo thư mục mới, thay id có điều kiện; kiểm lỗi → dùng id cũ (fail-open). Tất cả best-effort, không đổi mã trạng thái API; demo không đổi. Review bắt được 1 CRITICAL (tạo / gắn file bỏ qua bước kiểm khi đã có id) và đã sửa. Hạn client tạo / gắn file 45 → 60 s. Test: 4169 (develop) → 4268.

**Tiêu chí nghiệm thu:** 10/10 đạt (đánh dấu ở mục 1), tất cả bằng test tự động có kiểm đột biến. Chưa kiểm tay với tài khoản Google thật.

**Tài liệu đã cập nhật:** 02 (đổi tên / xoá / thùng rác, hạn ≈ 50 s, client 60 s), 04 (2 module mới, bước kiểm ở `drive-folder-sync`), 06 (PATCH / DELETE không gian, dự án).

**Merge vào develop:** commit `408dd1e`, 2026-12-09

**Sheet nhiệm vụ:** dòng T84 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- Kiểm tay ở `configured` với tài khoản thật: đổi tên / xoá không gian, dự án; bỏ thư mục vào thùng rác rồi tạo tài liệu; xoá vĩnh viễn rồi tạo tài liệu; xoá thư mục "Taskeo".
- TC14 ở tab Test case của sheet ghi "Thư mục Drive không bị xoá" → nên thành "được giữ lại và đổi tên … (đã xoá khỏi Taskeo)".
- File trong thư mục dự án đã xoá không còn hiện trong app (có thể chuyển về thư mục không gian).
- R5 / R17: chạy song song detach và xoá sự kiện Calendar; bớt kiểm scope lặp; cân nhắc `after()` cho PATCH / DELETE.
- R9: bỏ provision khi xoá id cũ không khớp (`count === 0`); R19: untrash lỗi 5xx đang fail-open.
- R11 / R12 / R13 / R20: gom helper lỗi Prisma, bớt `findFirst` thừa ở `updateSpace`, thu hẹp ép kiểu `appProperties`, bỏ mock thừa.
- R15 (có từ trước): `handleUnexpected` chỉ log `error.name` + mã Prisma.
- Test jsdom `project-detail-docs.hook.test.tsx` chập chờn khi máy tải nặng (`findByRole` quá hạn).
