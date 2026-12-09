# T035 · Bỏ gắn file ở không gian / dự án + xử lý lối tắt khi file gốc bị xoá

| | |
|---|---|
| Nhánh | `feat/T035-project-file-unlink` |
| Tạo từ | `develop` @ `2c84920` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T83** "Bỏ gắn file ở dự án + xử lý lối tắt khi file gốc bị xoá" (từ ghi chú T34 = T018: "gỡ lối tắt (bỏ gắn)", "lối tắt có file gốc đã xoá / mất quyền vẫn hiện", R10 của T018).

## 1. Docs – yêu cầu

**Mục tiêu:** Ở chế độ `configured`, trong khối Tài liệu của trang dự án và tab Tài liệu của trang không gian (`ScopedDriveFiles`, T034), người dùng gỡ được một file đã **gắn** (lối tắt Drive do T018 tạo) mà không đụng tới file gốc; và lối tắt có file gốc đã bị xoá / vào thùng rác / mất quyền được nhận ra và hiện rõ thay vì là một liên kết hỏng.

**Hiện trạng:** gắn file (T018) tạo lối tắt `application/vnd.google-apps.shortcut` trong thư mục `Taskeo / <không gian> [/ <dự án>]`, có `appProperties.taskeoTargetKind`. `GET /api/files` liệt kê lối tắt (`shortcut: true`, `url` dựng từ `targetId`), nhưng `trashed=false` chỉ áp lên chính lối tắt: file gốc đã xoá thì lối tắt vẫn hiện và mở ra trang lỗi của Google. Không có cách bỏ gắn nào trong app.

**Phạm vi:**
- **Bỏ gắn = chuyển lối tắt vào thùng rác Drive** (`files.update { trashed: true }`), không xoá vĩnh viễn — người dùng khôi phục được từ thùng rác Drive; file gốc không đổi. Chỉ áp cho **lối tắt** nằm trong thư mục Drive của chính user (thư mục không gian hoặc dự án). File thường (tạo bằng "Tạo tài liệu") không có nút bỏ gắn.
- **Server Drive:** hàm bỏ gắn: `files.get(id, "id,mimeType,parents,trashed")` → không phải lối tắt / đã vào thùng rác / không có cha nào thuộc thư mục của user / 404 / 403 quyền → `not_found`, không gọi `update`; ngược lại `files.update` `trashed: true`. Cùng khuôn `ok` / `not_connected` / `not_found` / `error`, hạn 10 s, log an toàn một dòng, không ném. `DriveFilesClient` thêm `files.update`.
- **Server Drive:** hàm kiểm file đích của nhiều lối tắt: `files.get(targetId, "id,trashed")` song song có giới hạn (tối đa 5 request cùng lúc), hạn riêng 5 s. Từng đích → `ok` / `missing` (trashed, 404, 403 do quyền) / `unknown` (rate limit, lỗi khác, quá hạn). Không ném; không scope → mọi đích `unknown`.
- **Tầng truy vấn + API:**
  - `listFiles` khi có `spaceId` hoặc `projectId`: sau khi ánh xạ, kiểm đích của các lối tắt trong kết quả (theo `driveTargetId`), đặt `targetMissing: true` cho đích `missing`. `unknown` → không đặt (hiện như thường, fail-open). Danh sách **không lọc** (Tài liệu gần đây, `/docs`, Ctrl+K) không kiểm, không thêm lời gọi Drive.
  - `DELETE /api/files/[id]` (id lối tắt, kiểm bằng `driveFileIdSchema`) → `200 { data: { id }, error: null }` · 400 id sai · 401 · 403 `drive_not_connected` · 404 (không phải lối tắt của user / đã gỡ / Drive 404) · 502 Google lỗi / quá hạn · 503 demo. Thư mục được phép = mọi thư mục không gian / dự án của user (như danh sách không lọc).
- **Domain:** `DriveFileItem.targetMissing?: boolean` (chỉ có ở lối tắt trong danh sách theo phạm vi); `isDriveFileItem` nhận `undefined` hoặc boolean. Nhãn tiếng Việt trong `domain/labels.ts`: "Bỏ gắn", "File gốc đã bị xoá" (+ title giải thích), câu thông báo thành công. Câu lỗi theo mã nằm trong feature (`unlink-drive-file-state.ts`), theo khuôn `task-files-state.ts` của T033 (sửa spec ở bước 5, R8).
- **Giao diện (`ScopedDriveFiles`):**
  - Mỗi dòng lối tắt có nút "Bỏ gắn" (icon, `aria-label="Bỏ gắn <tên file>"`), đặt **cạnh** dòng (không lồng trong `<a>`). Không hỏi xác nhận (gỡ khôi phục được). Đang gửi → nút khoá; xong → toast "Đã bỏ gắn …", danh sách file Drive (mọi query `driveFiles`) làm mới; lỗi → toast câu lỗi theo mã (403 chưa kết nối, 404 đã gỡ rồi → vẫn làm mới danh sách, 502 thử lại sau).
  - Dòng `targetMissing` → nhãn "File gốc đã bị xoá" thay cho "Đã gắn", không phải liên kết, vẫn có nút "Bỏ gắn".
- **Docs:** 02 (bỏ gắn = thùng rác, kiểm file đích, giới hạn), 04 (file mới), 06 (`DELETE /api/files/[id]`, `targetMissing` trong `GET /api/files`).

**Ngoài phạm vi:**
- Xoá file thường (file do app tạo) hay xoá vĩnh viễn; bỏ gắn ở `/docs`, Tài liệu gần đây, Ctrl+K.
- Đánh dấu đích hỏng ở danh sách không lọc; đồng bộ tên lối tắt theo file gốc (dòng T85); phân trang >100 file (T86).
- File gắn vào **công việc** (TaskFile, T028/T033): lưu id file đích nên không bị ảnh hưởng khi bỏ gắn ở dự án; xử lý TaskFile có đích đã xoá → để sau.
- CSRF (T79), hạn chờ thống nhất phía client (T80).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] AC1 — Test hàm Drive bỏ gắn (client giả): không scope → không `getDrive`; lối tắt trong thư mục được phép → `files.update` đúng `fileId`, `requestBody: { trashed: true }`, có `signal`; file không phải lối tắt / đã trashed / cha ngoài danh sách / 404 / 403 quyền → `not_found`, không `update`; 403 rate limit, lỗi khác, quá hạn → `error`, log không có token / URL / tên file.
- [x] AC2 — Test hàm kiểm đích: trashed / 404 / 403 quyền → `missing`; rate limit / lỗi khác / quá hạn → `unknown`; không bao giờ quá 5 request cùng lúc; danh sách rỗng → không gọi Drive.
- [x] AC3 — Test `listFiles`: theo `projectId` / `spaceId` đặt `targetMissing: true` đúng lối tắt có đích `missing`, file thường và đích `ok` / `unknown` không có cờ; danh sách không lọc không gọi hàm kiểm; test cũ xanh.
- [x] AC4 — Test route `DELETE /api/files/[id]`: 200 / 400 / 401 / 403 `drive_not_connected` / 404 / 502 / 503 đúng như phạm vi; `unlinkFile` chỉ cho phép thư mục của chính user (user khác → 404).
- [x] AC5 — Test component: dòng lối tắt có nút "Bỏ gắn", file thường không có; bấm → gọi `DELETE` đúng id, nút khoá khi đang gửi, xong thì danh sách gọi lại API và có toast; lỗi 403 / 404 hiện đúng câu; dòng `targetMissing` có nhãn "File gốc đã bị xoá" và không có `href`.
- [x] AC6 — Chế độ demo không đổi (không có nút bỏ gắn, không gọi API).
- [x] AC7 — typecheck, lint, test, build xanh; mỗi phần có đột biến chứng minh test đỏ được (ghi ở mục 3).

**Tài liệu bị ảnh hưởng:** 02 Google · 04 kiến trúc · 06 API.

## 2. Kế hoạch từng phần

(Repo không có agent `planner`; kế hoạch do Claude lập theo bảng chọn agent trong skill `/task`.)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | **Domain.** `types.ts`: `DriveFileItem.targetMissing?: boolean`, `UnlinkFileResponse { id }`. `drive-files.ts`: `DRIVE_UNLINK_FIELDS = "id,mimeType,parents,trashed"`, `DRIVE_TARGET_STATE_FIELDS = "id,trashed"`, `isUnlinkableShortcut(raw, allowedParentIds)` (mimeType lối tắt, chưa trashed, có cha thuộc danh sách), `withTargetState(items, missingTargetIds)` (đặt cờ, không mutate); `isDriveFileItem` nhận `targetMissing` undefined / boolean. `labels.ts`: nhãn "Bỏ gắn", "File gốc đã bị xoá" + title, câu toast | `src/domain/{types,drive-files,labels}.ts` (+test) | feature-builder | `isUnlinkableShortcut` (file thường / trashed / cha ngoài / không cha / đúng); `withTargetState` (chỉ lối tắt, không mutate, file thường không cờ); `isDriveFileItem` từ chối `targetMissing: "true"` |
| P2 | **Drive.** `unlinkDriveShortcut(userId, { fileId, allowedParentIds }, deps)` trong `drive-shortcuts.ts`; `checkShortcutTargets(userId, targetIds, deps)` trong file mới `drive-shortcut-targets.ts` (giới hạn 5 song song, hạn 5 s, trả `Map<id, "ok"\|"missing"\|"unknown">`). `DriveFilesClient` thêm `files.update`. Dùng lại `classifyDriveError` / `isDriveRateLimitReason` / `logFields` | `src/server/google/{drive-shortcuts,drive-shortcut-targets,drive-folders}.ts` (+test) | google-integrator | AC1, AC2 (đếm request đồng thời bằng client giả có hàng đợi) |
| P3 | **Truy vấn + route.** `listFiles`: nhánh có phạm vi gọi `deps.checkShortcutTargets` (import động như `attachShortcut`) rồi `withTargetState`. `unlinkFile(userId, fileId, deps)` → `ok` / `not_found` / `drive_not_connected` / `drive_error`, thư mục được phép từ `buildFolderIndex` của mọi không gian / dự án user. Route `src/app/api/files/[id]/route.ts` `DELETE` (theo khuôn `tasks/[id]/files/[driveFileId]`, `params: Promise`, import động) | `src/server/drive-files.ts` (+test), `src/app/api/files/[id]/route.ts` (+test) | api-builder | AC3, AC4 |
| P4 | **Client.** `drive-files-api.ts`: `unlinkDriveFile(id)` (lỗi `ApiRequestError` theo mã). Hook `use-unlink-drive-file.ts` (`useMutation`, invalidate tiền tố `driveFiles`, toast, 404 cũng làm mới). `file-row.tsx`: nhãn `targetMissing`, không link khi hỏng, slot `action` đặt cạnh dòng. `scoped-drive-files.tsx`: nút "Bỏ gắn" cho lối tắt | `src/features/docs/{drive-files-api,use-unlink-drive-file,file-row,scoped-drive-files}.ts(x)` (+`.test.ts` cho hàm thuần chọn câu lỗi, `scoped-drive-files.hook.test.tsx`) | feature-builder | AC5, AC6 |
| P5 | Docs 02 / 04 / 06 | `docs/0{2,4,6}-*.md` | tự làm | không |

Thứ tự: P1 → P2 → P3 → P4 → P5 (P2 và P4 có thể chạy song song sau P1 vì khác vùng file, nhưng P4 cần hình dạng response từ P3 — chạy tuần tự cho an toàn).

Rủi ro / phụ thuộc:
- Kiểm đích tốn tối đa ~100 `files.get` cho một danh sách theo phạm vi (thực tế chỉ lối tắt, thường ít); giới hạn 5 song song + hạn 5 s, quá hạn thì fail-open. Nếu chậm khi kiểm thật → giảm xuống chỉ kiểm khi `limit` ≤ 100 hoặc cache theo `staleTime` sẵn có của query.
- Với `drive.file`, app chỉ đọc được file đích đã chọn qua Picker; mất quyền → 403/404 → coi là `missing` (đúng ý: người dùng không mở được nữa).
- Lối tắt tạo trước T018 không có; mọi lối tắt app thấy đều do app tạo nên `files.update` được phép.
- `[id]` route mới cạnh `files/attach`: Next.js ưu tiên đoạn tĩnh `attach` hơn `[id]`, và `attach` chỉ có `POST` — kiểm build.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-09) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `49f20e0` | drive-files.test (isUnlinkableShortcut, withTargetState, isDriveFileItem targetMissing), labels.test; 8 đột biến đều đỏ (bỏ kiểm trashed / cha / mimeType, bỏ chặn file thường, mutate, cờ cho mọi lối tắt, isDriveFileItem lỏng / chặt) | ✅ | ✅ | ✅ 4016 | ✅ |
| P2 | `8d96b07` | drive-shortcuts.unlink.test (34), drive-shortcut-targets.test (18, đếm đồng thời tối đa 5), drive-errors.test (isDriveFileUnavailable); 22 đột biến đều đỏ (T6/T7 ban đầu xanh → sửa test) | ✅ | ✅ | ✅ 4090 | ✅ |
| P3 | `d6b7d61` | drive-files.test (+15: targetMissing theo phạm vi, không lọc không kiểm, unlinkFile lọc userId / thư mục dự án), files/[id]/route.test (14); 21 đột biến đều đỏ | ✅ | ✅ | ✅ 4121 | ✅ |
| P4 | `98e94b6` | drive-files-api.test (+10 unlinkDriveFile), unlink-drive-file-state.test (mới), scoped-drive-files.hook.test (+8: nút chỉ ở lối tắt, ngoài `<a>`, khoá theo dòng, toast + gọi lại GET, 403 / 404, targetMissing không href, demo không fetch; ca 404 lệch quy ước 401/403 có lý do: mutation không retry); 17 đột biến đều đỏ | ✅ | ✅ | ✅ 4157 | ✅ |
| P5 | `4859991` | — (docs 02 / 04 / 06) | — | — | — | — |

## 4. Review code

Reviewer đã chạy (trên `git diff develop...HEAD` @ `df542a4`): `layer-reviewer`; review TypeScript và review bảo mật do agent `general-purpose` đóng vai (repo không có `typescript-reviewer` / `security-reviewer`). Không có CRITICAL / HIGH.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/features/docs/use-unlink-drive-file.ts:30-36` | `refresh()` bỏ promise `invalidateQueries`: nút "Bỏ gắn" mở lại khi dòng vẫn còn trên màn hình; bấm lần hai → 404 "đã được bỏ gắn trước đó" trái với toast vừa báo thành công. Test hook coi trạng thái đó là đúng | TypeScript |
| R2 | MEDIUM | `docs/04-architecture.md:111` | Cây thư mục `api/files/` chưa có `[id]/` (DELETE bỏ gắn) | layer |
| R3 | LOW | `src/server/drive-files.ts` (`defaultDeps.checkShortcutTargets`, `markMissingTargets`) | Không try/catch: import động lỗi → cả danh sách theo phạm vi 500, trái ý fail-open | TypeScript |
| R4 | LOW | `src/server/google/drive-shortcuts.ts` (bước `update`) | 404 / 403 quyền ở `files.update` (lối tắt biến mất giữa get và update) → 502 thay vì 404; client không làm mới danh sách | TypeScript |
| R5 | LOW | `src/server/google/drive-shortcut-targets.ts` | 403 (không phải rate limit) → `missing` mà không log; sai appId / OAuth client sẽ làm mọi lối tắt hiện "File gốc đã bị xoá" mà log không có gì | TypeScript |
| R6 | LOW | `src/features/tasks/task-files-section.tsx:156` → `task-files-state.ts` `linkableDriveFiles` | Ô chọn file của drawer công việc dùng danh sách theo không gian nên vẫn mời chọn lối tắt `targetMissing` (server từ chối `invalid_target`); chậm thêm tới 5 s | TypeScript |
| R7 | LOW | `docs/06-api.md` (dòng `DELETE /api/files/[id]`) | Thiếu 401 và 503 | layer |
| R8 | LOW | `src/features/docs/unlink-drive-file-state.ts:10-15` | Câu lỗi toast nằm trong feature, spec ghi `domain/labels.ts` (code theo khuôn `task-files-state.ts` của T033) | layer |
| R9 | LOW | `src/app/api/files/[id]/route.ts:16-19` | Câu "chưa kết nối Drive" lặp ở route và client (đúng khuôn các route khác) | layer |
| R10 | LOW | `src/server/drive-files.ts` → `drive-shortcut-targets.ts` | Khuếch đại request: mỗi GET theo phạm vi tốn tới 100 `files.get`; app chưa có rate limit | bảo mật |

## 5. Fix bug

Commit trước bước 5: `83fc4c0`. Mọi bản sửa nằm trong commit `fix(T035): address review findings` (`d4862b3`).

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa (feature-builder): `onSuccess` / nhánh 404 của `onError` `await invalidateQueries` sau `notify`, nút khoá tới khi danh sách tải lại; test hook giữ GET thứ hai bằng deferred, kiểm nút còn khoá rồi dòng biến mất. Đột biến `void` → đỏ | `d4862b3` |
| R2 | đã sửa: cây `api/files/` trong docs 04 thêm `[id]/` | `d4862b3` |
| R3 | đã sửa (api-builder): `markMissingTargets` try/catch → trả danh sách không cờ + một dòng log an toàn (`driveErrorLogFields`); 2 test (lỗi tiêm / lỗi module mặc định). Bỏ try/catch → đỏ | `d4862b3` |
| R4 | đã sửa (google-integrator): `files.update` 404 / 403 quyền → `not_found`, không log; 403 rate limit / lỗi khác vẫn `error` kèm `step: "update"`. Bỏ nhánh → 4 test đỏ | `d4862b3` |
| R5 | đã sửa (google-integrator): đích trả 403 vẫn `missing`, thêm một dòng log tóm tắt `{ userId, forbidden: n }` (không id / tên). Bỏ log → 2 đỏ; đếm cả 404 → 3 đỏ | `d4862b3` |
| R6 | đã sửa (feature-builder): `linkableDriveFiles` bỏ lối tắt `targetMissing`; test viết trước, đỏ rồi xanh | `d4862b3` |
| R7 | đã sửa: dòng `DELETE /api/files/[id]` ở docs 06 thêm 401 và 503 | `d4862b3` |
| R8 | đã sửa spec cho khớp code: câu lỗi theo mã ở feature (khuôn T033), chỉ câu thành công ở `labels.ts` | `d4862b3` |
| R9 | để sau (LOW): đúng khuôn các route hiện có; gom câu dùng chung là việc dọn riêng | — |
| R10 | để sau (LOW): đã có giới hạn 5 song song + 5 s + tối đa 100 đích và fail-open; cache trạng thái đích hoặc rate limit làm cùng T73 | — |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 4169 (156 file) · build ✅.

## 6. Review lại

Vòng 1 (`git diff 83fc4c0..HEAD` @ `d4862b3`): `layer-reviewer` **sạch** (R1–R8 đúng, docs đồng bộ); review TypeScript + bảo mật (`general-purpose`): R1, R3, R5, R6 đúng, không có CRITICAL / HIGH / MEDIUM. Một LOW mới, để sau:

- R11 (LOW) `src/server/google/drive-shortcuts.ts` bước `update`: 403 không phải rate limit bị coi là `not_found`. Nếu user đọc được lối tắt nhưng không được chuyển vào thùng rác (lối tắt người khác tạo trong thư mục dùng chung — Taskeo hiện không có thư mục dùng chung, với `drive.file` lối tắt do chính app tạo) thì client báo "đã bỏ gắn trước đó" mà dòng vẫn còn, không log. Hướng sửa: ở bước `update` chỉ 404 → `not_found`, hoặc xin `capabilities/canTrash`.
- Ghi chú: dòng log 403 của R5 lặp mỗi lần tải danh sách theo phạm vi khi còn đích 403 (chỉ có số đếm, không lộ gì).

Không còn CRITICAL / HIGH → sang bước 7.

## 7. Final

**Tóm tắt:** Ở chế độ `configured`, khối Tài liệu của trang dự án và tab Tài liệu của trang không gian có nút "Bỏ gắn" trên mỗi dòng lối tắt (file gắn qua Picker, T018). Bấm → `DELETE /api/files/[id]` → server kiểm đó là lối tắt chưa vào thùng rác, nằm trong thư mục không gian / dự án của chính user, rồi chuyển **lối tắt** vào thùng rác Drive (`files.update { trashed: true }`); file gốc không đổi, khôi phục được từ thùng rác. Nút khoá tới khi danh sách tải lại; câu lỗi theo mã (403 chưa kết nối, 404 đã gỡ — vẫn làm mới, 401, lỗi chung). Danh sách theo phạm vi kiểm file đích của từng lối tắt (tối đa 5 song song, hạn 5 s, fail-open): đích đã vào thùng rác / 404 / 403 quyền → `targetMissing: true`, giao diện ghi "File gốc đã bị xoá", không mở được, vẫn bỏ gắn được; ô chọn file của drawer công việc bỏ các lối tắt đó. Danh sách không lọc (Tài liệu gần đây, `/docs`, Ctrl+K) không kiểm. Demo không đổi. Không thêm scope, biến môi trường hay bảng DB. 4169 test (từ 3993).

**Tiêu chí nghiệm thu:** AC1–AC7 đạt (đánh dấu ở mục 1), đều bằng test tự động kèm đột biến; chưa kiểm tay ở `configured` với tài khoản thật.

**Tài liệu đã cập nhật:** 02 (bỏ gắn = thùng rác, kiểm file đích, chi phí gọi Drive), 04 (file mới ở server / google / features, route `[id]/`), 06 (`DELETE /api/files/[id]`, `targetMissing` trong `GET /api/files`).

**Merge vào develop:** commit `a9cdd6c`, 2026-12-09

**Sheet nhiệm vụ:** dòng T83 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- Kiểm tay ở `configured` với tài khoản thật: bỏ gắn một lối tắt (thấy trong thùng rác Drive, file gốc còn), xoá file gốc rồi tải lại trang dự án (nhãn "File gốc đã bị xoá"), bố cục nút cạnh dòng ở aside hẹp.
- R9 (gom câu "chưa kết nối Drive"), R10 (cache trạng thái đích / rate limit, cùng T73), R11 (403 ở bước `update` → `not_found`).
- Nhãn file gốc đã mất chưa có ở danh sách không lọc; file gắn vào công việc (TaskFile) có đích đã xoá chưa được đánh dấu.
