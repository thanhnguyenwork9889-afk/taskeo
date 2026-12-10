# T043 · Kiểm tay đồng bộ thư mục Drive ở configured

| | |
|---|---|
| Nhánh | `test/T043-drive-folder-sync-manual-check` |
| Tạo từ | `develop` @ `3fc0bc4` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T111** "Kiểm tay đồng bộ thư mục Drive ở configured (tài khoản Google thật): đổi tên / xoá không gian, dự án; thư mục trong thùng rác; thư mục đã xoá vĩnh viễn".

## 1. Docs – yêu cầu

**Mục tiêu:** Kiểm tay bằng tài khoản Google thật những gì T036 (đồng bộ thư mục Drive theo vòng đời không gian / dự án, khôi phục thư mục trong thùng rác) chỉ phủ bằng test tự động với client Drive giả; ghi kết quả từng ca và sửa lỗi nếu phát hiện.

**Hiện trạng:**
- T036 đạt cả 10 tiêu chí bằng test tự động nhưng chưa chạy ở `configured` với Google thật (T036 mục 7 · Việc để sau, dòng 171).
- Code liên quan:
  - Đổi tên / xoá: `src/server/spaces.ts` (`updateSpace`, `deleteSpace`), `src/server/projects.ts` (`updateProject`, `deleteProject`) gọi `renameDriveFolder` / `detachDriveFolder` ở `src/server/google/drive-folder-lifecycle.ts`; tên "đã xoá" dựng ở `src/domain/drive-folder-name.ts`.
  - Thùng rác / xoá vĩnh viễn: `src/server/drive-folder-sync.ts` (`ensureSpaceFolderId`, `ensureProjectFolderId`) gọi `checkDriveFolderUsable` ở `src/server/google/drive-folder-trash.ts`; được dùng khi tạo dự án (`createProject`), tạo tài liệu (`createFile`) và gắn file (`attachFile`) trong `src/server/drive-files.ts`.
  - Thư mục gốc "Taskeo": `ensureRootFolder` (`src/server/google/drive-folders.ts:105`) tìm thư mục gốc không nằm trong thùng rác, cũ nhất theo `createdTime`; không có thì tạo mới.
  - Câu trong hộp thoại xoá: `src/features/spaces/space-delete-dialog.tsx:76`, `src/features/projects/project-delete-dialog.tsx`.
- Máy dev có `.env.local` (chạy được `configured`); `.claude/launch.json` có cấu hình `dev` (cổng 3000). Tài khoản Google của người dùng có thể đang bị thu hồi quyền sau T041 (K1 tắt công tắc Google ở sidebar) → cần bật lại `drive.file`.

**Phạm vi** — các ca kiểm tay (K1…K9), chạy trên `npm run dev` ở `configured`, trong browser pane của app. **Người dùng tự đăng nhập Google** (Claude không nhập mật khẩu). Chỉ dùng không gian / dự án tạo riêng cho lần kiểm (tên bắt đầu bằng "T043 thử"), không đụng dữ liệu thật khác.
- **K1 · Đổi tên không gian** có thư mục Drive → thư mục đổi tên theo (tên chuẩn hoá); PATCH vẫn 200.
- **K2 · Đổi tên dự án** có thư mục Drive → thư mục dự án đổi tên theo.
- **K3 · Xoá dự án** → thư mục dự án **còn** (không vào thùng rác), tên thành "<tên> (đã xoá khỏi Taskeo)", `appProperties` các khoá Taskeo đã gỡ; DELETE vẫn thành công.
- **K4 · Xoá không gian có dự án và công việc** (TC14) → thư mục không gian còn, tên "<tên> (đã xoá khỏi Taskeo)", `appProperties` đã gỡ; thư mục dự án con vẫn nằm bên trong.
- **K5 · Câu trong hộp thoại xoá** không gian và dự án ở `configured`: "Thư mục Google Drive … được giữ lại và đổi tên thành “… (đã xoá khỏi Taskeo)”", tên khớp, không tràn.
- **K6 · Thư mục không gian trong thùng rác** (người dùng / Claude bỏ vào thùng rác trên drive.google.com), rồi lần lượt: tạo tài liệu ở không gian, gắn file, tạo dự án → thư mục được khôi phục, `driveFolderId` không đổi, file / thư mục dự án mới nằm đúng trong thư mục đó (không nằm trong thùng rác).
- **K7 · Thư mục dự án trong thùng rác**, rồi tạo tài liệu ở dự án → thư mục dự án được khôi phục, file nằm đúng chỗ.
- **K8 · Thư mục đã xoá vĩnh viễn** (thư mục của không gian thử), rồi tạo tài liệu → thư mục mới được tạo, `driveFolderId` trong DB đổi sang id mới, file nằm trong thư mục mới.
- **K9 · Thư mục gốc "Taskeo" trong thùng rác**, rồi tạo tài liệu ở không gian thử → thư mục gốc mới + thư mục không gian mới bên trong (thư mục con của gốc đã trash khôi phục không được → coi như mất, theo T036 P2b), file nằm đúng chỗ. Làm **cuối cùng**. *(Thực tế khác kỳ vọng này: xem K9 và F1 ở mục 3.)*
- Mỗi ca ghi: Đạt / Lỗi / Không kiểm được (lý do), kèm bằng chứng (ảnh chụp Drive / app, request trong network, giá trị `driveFolderId` trong DB, `appProperties` đọc qua Drive API).
- Lỗi phát hiện → mỗi lỗi một phần sửa (P2…) theo quy trình (agent phụ trách vùng file, test trước, verifier).

**Ngoài phạm vi:**
- Chuyển file trong thư mục dự án đã xoá về thư mục không gian; đồng bộ ngược tên từ Drive; đồng bộ tên file (T85).
- Các mục để sau khác của T036 (R5 / R9 / R11–R20, test jsdom chập chờn).
- Các ca configured khác của dòng T105 (Calendar, thẻ Hoạt động, Ctrl+K); ghi Activity khi gắn file (dòng T112).
- Viết e2e tự động (dòng B10 / T48).
- Sửa ô TC14 ở tab Test case của sheet (chỉ sửa ô D / I của dòng nhiệm vụ; nêu trong báo cáo cuối nếu ghi chú TC14 còn lệch).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] K1–K9 mỗi ca có kết quả ghi ở mục 3 (Đạt / Lỗi / Không kiểm được + lý do) kèm bằng chứng.
- [x] Không còn ca nào ở trạng thái Lỗi mức CRITICAL / HIGH: đã sửa (có test hồi quy đỏ được trên code cũ) hoặc người dùng đồng ý tách thành dòng mới trong sheet.
- [x] Nếu có code sửa: typecheck, lint, test, build xanh.
- [x] Dữ liệu thử được dọn hoặc ghi rõ còn lại gì (không gian / thư mục "T043 thử", thư mục gốc "Taskeo" cũ / mới sau K9).

**Tài liệu bị ảnh hưởng:** 02 Google (mục thư mục gốc và *Thư mục trong thùng rác*), 04 kiến trúc (dòng `drive-folder-trash.ts`) — sửa cho đúng hành vi thật của Drive ở F1 (P2, bước 5). Không đổi API / biến môi trường / scope.

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Chạy K1–K9 trên dev server `configured` trong browser pane, ghi kết quả + bằng chứng vào mục 3. Công cụ phụ: **probe chỉ đọc** ở scratchpad (không commit) — vitest của repo với config riêng (alias `@` → `src`, `server-only` → `src/test/server-only-stub.ts`, chạy bằng `node --env-file=.env.local node_modules/vitest/vitest.mjs run --config <scratch>/t043-probe/vitest.probe.mts`): tìm Space / Project "T043 thử" kèm `driveFolderId`, gọi `files.get` (`id,name,parents,trashed,explicitlyTrashed,createdTime,appProperties`) qua `defaultDeps.getDrive(userId)` của app, liệt kê mọi thư mục gốc `taskeoRole=root`. Chỉ gọi get / list; lỗi chỉ in `driveErrorLogFields`, không in token / URL / `DATABASE_URL` | `docs/tasks/T043-*.md` | tự làm (+ người dùng: đăng nhập, bật lại `drive.file`, Picker, xác nhận xoá vĩnh viễn) | — |
| P2 | Sửa F1: docs 02 mục *Thư mục trong thùng rác (T036)* và comment `ensureDriveFolderUsable` mô tả đúng hành vi Drive khi thư mục cha còn trong thùng rác (khôi phục → về gốc "Drive của tôi", không phải `"gone"`); giữ nhánh `"gone"` sau khôi phục như phòng hờ. Không đổi code chạy | `docs/02-google-cloud.md`, `src/server/google/drive-folder-trash.ts` (comment) | tự làm (docs) + `google-integrator` (comment) | — (chỉ chữ; 4 lệnh xanh) |
| P3…Pn | (chỉ khi P1 có ca Lỗi) mỗi lỗi một phần sửa | `src/server/google/*` → `google-integrator`; `src/server/*.ts` → `api-builder`; `src/features/spaces\|projects/*` → `feature-builder` | theo vùng | test hồi quy `.test.ts` với client Drive giả (`DriveProvisionDeps`) / `.hook.test.tsx` cho K5, đỏ trên code cũ |

Dữ liệu thử: không gian A "T043 thử A" (dự án A1 + một công việc), B "T043 thử B" (dự án B1 + công việc, cho K4), C "T043 thử C" (cho K8). Probe lần đầu ghi id + `createdTime` của gốc "Taskeo" hiện có.

Thứ tự ca: K5 (mở hộp thoại xoá A / A1 rồi Huỷ) → K1, K2 (đổi tên A, A1; thêm một tên cần chuẩn hoá) → K7 (trash thư mục A1, tạo tài liệu) → K6 ba lượt, mỗi lượt trash lại thư mục A: tạo tài liệu → gắn file (Picker) → tạo dự án A2 → K3 (ghi id thư mục A2 rồi xoá A2) → K4 (ghi id B, B1 rồi xoá B) → K8 (C: trash → xoá vĩnh viễn → tạo tài liệu) → K9 cuối (trash gốc cũ, tạo tài liệu ở A, probe, **khôi phục gốc cũ ngay**). Dọn: xoá A, C trong app; hỏi người dùng có trash các thư mục "(đã xoá khỏi Taskeo)" và gốc mới của K9 không; ghi lại phần còn lại.

Rủi ro / phụ thuộc:
- **K9 đụng không gian thật:** trash gốc kéo theo mọi thư mục con. Trong lúc gốc ở thùng rác, mọi thao tác tạo tài liệu / gắn file / tạo dự án ở không gian thật sẽ tạo thư mục mới dưới gốc mới và đổi `driveFolderId` thật → không thao tác gì khác, khôi phục ngay sau khi lấy bằng chứng. Sau khi khôi phục, gốc cũ (cũ hơn theo `createdTime`) lại là gốc; gốc mới và thư mục A mới bị bỏ rơi → xoá A trong app trước rồi mới xử lý gốc mới.
- Chưa rõ Drive thật có cho khôi phục riêng thư mục con bị trash theo cha không (T036 P2b coi là `"gone"`): ghi hành vi thật. *(Đã rõ ở K9: khôi phục được, Drive đưa ra gốc "Drive của tôi" — F1.)*
- **Không đảo ngược được:** K8 xoá vĩnh viễn (chỉ trên thư mục C, Claude hỏi lại trước khi bấm); xoá trong app là xoá cứng DB → ghi id thư mục trước khi xoá; thùng rác Drive tự xoá sau 30 ngày.
- `drive.file` có thể đang bị thu hồi sau T041 (K1): không cấp lại được thì mọi ca "Không kiểm được". Lượt gắn file của K6 cần người dùng thao tác trong Picker (iframe).
- `appProperties` chỉ đọc được bằng OAuth client của app (Drive UI / API Explorer không thấy) → dựa vào probe. Probe dùng `getGoogleAuth` của app nên có thể ghi lại token vừa refresh vào DB, như app.
- Lệnh Drive best-effort có hạn 10 s: quá hạn thì PATCH / DELETE vẫn 200 nhưng Drive không đổi → ghi log server.
- Xem Drive trong browser pane cần người dùng đã đăng nhập drive.google.com.
- Không có lỗi ở P1 → bước 4–6 chỉ review diff tài liệu (`layer-reviewer`).

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-09) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

Môi trường: `next dev` (Next.js 16.4.6) ở `configured` với `.env.local` (dùng server đang chạy sẵn ở cổng 3000), browser pane của app (846 px, thêm 375 px cho K5), tài khoản Google thật của người dùng, bật lại `drive.file` đầu phiên. Thùng rác Drive thao tác trên drive.google.com trong cùng browser pane. Bằng chứng Drive (tên, `parents`, `trashed`, `explicitlyTrashed`, `appProperties`) và `driveFolderId` trong DB đọc bằng probe chỉ đọc ở scratchpad (vitest của repo + config riêng, `files.get` / `files.list` qua `defaultDeps.getDrive` của app; không in token). Dữ liệu thử: không gian A (`cmxg9m9w…`, thư mục `1xqe8B8K…`) + dự án A1 (`18ilpWst…`) + 1 công việc; B (`1lQs473O…`) + B1 (`1S62DbnR…`) + 1 công việc; C (`17R9DaMM…`); thư mục gốc "Taskeo" duy nhất `1la3b8Jg…` (tạo 2026-11-27). Không gian / dự án / công việc thử tạo qua API của app (cùng route giao diện gọi), A2 tạo bằng giao diện.

| Ca | Kết quả | Bằng chứng / ghi chú |
|---|---|---|
| K1 | Đạt | Sửa không gian A thành "T043 thử A␣␣đổi tên" (hai dấu cách) bằng hộp thoại Sửa → DB lưu nguyên "T043 thử A␣␣đổi tên", thư mục `1xqe8B8K…` đổi thành "T043 thử A đổi tên" (gộp khoảng trắng theo `toDriveFolderName`), cùng id, `appProperties` giữ nguyên; Drive UI hiện tên mới. |
| K2 | Đạt | Sửa dự án A1 thành "T043 thử A1 đổi" → PATCH 200, thư mục `18ilpWst…` đổi tên theo, vẫn nằm trong thư mục A. |
| K3 | Đạt | Xoá dự án A2 (tạo ở K6) bằng hộp thoại → DELETE 204; thư mục `1iJf1toj…` còn, không trong thùng rác, tên "T043 thử A2 (đã xoá khỏi Taskeo)", `appProperties` không còn khoá nào, vẫn nằm trong thư mục A. Network của browser pane gắn `ERR_ABORTED` cho DELETE 204 (giống ghi chú K1 của T041), UI đúng. |
| K4 | Đạt (ghi chú) | Xoá không gian B (1 dự án, 1 công việc) → thư mục `1lQs473O…` còn, không trong thùng rác, tên "T043 thử B (đã xoá khỏi Taskeo)", `appProperties` đã gỡ; B1 vẫn là con duy nhất của B (`files.list` theo cha). Ghi chú: B1 giữ tên cũ và `appProperties` `taskeoRole=project` / `taskeoProjectId` của dự án đã xoá — đúng thiết kế T036 (xoá không gian chỉ xử lý thư mục không gian). Vô hại: chỉ thư mục gốc được tìm theo `appProperties` (`rootFolderQuery`). |
| K5 | Đạt | Hộp thoại xoá không gian: "Thư mục Google Drive của không gian được giữ lại và đổi tên thành “T043 thử A (đã xoá khỏi Taskeo)”."; dự án: câu tương ứng với "T043 thử A1 (đã xoá khỏi Taskeo)". Không tràn ở 375 px (`scrollWidth` 375, hộp thoại 343 = `clientWidth`). Ghi chú: lần mở đầu tiên số đếm "0 dự án / 0 công việc" vì dữ liệu tạo qua API ngoài giao diện chưa được nạp lại; tải lại trang thì đúng "1 dự án / 1 công việc" — không phải lỗi. |
| K6 | Đạt | Ba lượt, mỗi lượt bỏ thư mục A vào thùng rác trên Drive trước (probe xác nhận A `trashed: true, explicitlyTrashed: true`, A1 `trashed: true` theo cha): (1) `POST /api/files` tài liệu ở cấp không gian → 201, A được khôi phục (`trashed: false`), A1 cũng hết trashed theo, file nằm trong A; (2) `POST /api/files/attach` một bảng tính do app tạo ở C (thay cho Picker: server chỉ nhận id) → 201, lối tắt nằm trong A đã khôi phục; (3) tạo dự án "T043 thử A2" bằng giao diện → thư mục A2 nằm trong A đã khôi phục. `driveFolderId` của A không đổi cả ba lượt. |
| K7 | Đạt | Bỏ riêng thư mục A1 vào thùng rác → `POST /api/files` tài liệu ở dự án A1 → 201; A1 khôi phục (`trashed: false`), id không đổi, tài liệu nằm trong A1. |
| K8 | Đạt | Thư mục C → thùng rác → xoá vĩnh viễn trên drive.google.com (người dùng đồng ý trong chat; probe: `files.get` 404) → `POST /api/files` tài liệu ở C → 201; thư mục mới "T043 thử C" `1mer1lYp…` dưới gốc cũ, `appProperties` đúng, DB `driveFolderId` của C đổi từ `17R9DaMM…` sang `1mer1lYp…`, tài liệu nằm trong thư mục mới. |
| K9 | **Khác kỳ vọng** (F1) | Thư mục gốc "Taskeo" `1la3b8Jg…` → thùng rác (probe: gốc `explicitlyTrashed: true`; A, A1, C `trashed: true, explicitlyTrashed: false`) → `POST /api/files` tài liệu ở A → 201 (4,6 s). Kỳ vọng ở mục 1 (theo T036 P2b, docs 02): khôi phục A xong vẫn `trashed` → `"gone"` → thư mục gốc mới + thư mục không gian mới. Thật: `files.update { trashed: false }` lên A **thành công** — Drive chuyển A ra thẳng gốc "Drive của tôi" (`parents: ["0AKY7U84…"]`), A1 về theo; `driveFolderId` không đổi, tài liệu nằm trong A; **không** tạo thư mục gốc mới (probe: chỉ một gốc, vẫn trong thùng rác). Khôi phục gốc cũ ngay sau đó: T017 / T031 / B / C về lại trong "Taskeo", A ở lại gốc "Drive của tôi". Không mất dữ liệu, file vẫn thấy được, nhưng thư mục không gian nằm ngoài "Taskeo". |

**Phát hiện:**
- **F1 · LOW · docs / comment sai với hành vi thật của Drive** — `docs/02-google-cloud.md:105` ("khôi phục xong vẫn `trashed` (thư mục cha vẫn trong thùng rác, ví dụ "Taskeo" bị xoá) … → `"gone"`") và comment ở `src/server/google/drive-folder-trash.ts:24-25` mô tả nhánh không xảy ra ở ca này: khôi phục thư mục con bị trash theo cha thì Drive đưa nó về gốc "Drive của tôi" thay vì giữ `trashed`. Hệ quả: thư mục không gian được khôi phục nằm ngoài "Taskeo"; các thư mục không gian khác vẫn trong gốc đã trash cho tới khi app cần ghi vào chúng (mỗi cái lại ra gốc "Drive của tôi"); không gian mới tạo lúc này sẽ có thư mục gốc mới. Nhánh `"gone"` sau khôi phục vẫn có thể cần cho ca khác (ổ dùng chung / quyền), không gỡ.
- Quan sát K4 (B1 giữ `appProperties` của dự án đã xoá) và K5 (số đếm cũ khi dữ liệu tạo ngoài giao diện): không phải lỗi, xem bảng.

**Dọn dữ liệu:** xoá không gian A và C trong app (`DELETE /api/spaces/[id]` → 204 ×2). DB không còn bản ghi "T043 thử". Còn lại trên Drive (không trong thùng rác): "T043 thử A đổi tên (đã xoá khỏi Taskeo)" ở gốc "Drive của tôi" (bên trong: A1 "T043 thử A1 đổi", A2 "(đã xoá khỏi Taskeo)", tài liệu K6 / K9, lối tắt "T043 nguồn gắn" — đích đã mất ở K8); trong "Taskeo": "T043 thử B (đã xoá khỏi Taskeo)" (có B1) và "T043 thử C (đã xoá khỏi Taskeo)" (tài liệu K8). Thư mục gốc "Taskeo" duy nhất, đã khôi phục. Người dùng chọn bỏ 3 thư mục thử còn lại vào thùng rác Drive → đã làm (probe: cả 3 `trashed: true`, gốc `trashed: false`); tự xoá sau 30 ngày.

**Xử lý F1 (người dùng chọn 2026-12-09):** sửa docs 02 + comment cho đúng hành vi thật ở P2; việc đưa thư mục đã khôi phục về lại dưới "Taskeo" tách thành dòng mới trong sheet (bước 7).

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `3d7cbb4` | — | — | — | — | — |
| P2 | `5b8253b` | — (chỉ đổi chữ: docs 02, comment `drive-folder-trash.ts` / `drive-folder-sync.ts`, tên một ca ở `drive-folder-trash.test.ts`; không đổi logic, assertion) | ✅ | ✅ | ✅ 166 file / 4458 test | ✅ |

## 4. Review code

Reviewer đã chạy (trên `git diff develop...HEAD` @ `54f84ae`): `layer-reviewer`, `typescript-reviewer`, `security-reviewer` (diff đụng `src/server/google`, dù chỉ comment). Không có CRITICAL / HIGH.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `T043-…md` mục 1 · *Tài liệu bị ảnh hưởng* | Ghi "không" nhưng P2 đã sửa docs 02 | layer |
| R2 | MEDIUM | `docs/04-architecture.md:38` | Mô tả `drive-folder-trash.ts` "404 hoặc vẫn trashed → gone" như ca thường; sau P2 "vẫn trashed" chỉ là phòng hờ, thư mục con bị trash theo cha khôi phục được | layer |
| R3 | MEDIUM | `src/server/drive-folder-sync.ts:134-137` | Comment `ensureProjectFolderId` ("khôi phục thư mục cha cũng kéo thư mục con ra khỏi thùng rác") không nêu ngoại lệ: bước kiểm không gian trả `"error"` (fail-open, dùng id cũ) thì vẫn kiểm thư mục dự án khi cha còn trong thùng rác → khôi phục riêng → Drive đưa nó ra gốc "Drive của tôi" | typescript, layer (LOW) |
| R4 | MEDIUM | `src/server/drive-files.ts:259-262` | Comment `createFile` "không tạo file ra ngoài thư mục Taskeo" không còn tuyệt đối: thư mục được khôi phục khi cha còn trong thùng rác nằm ngoài "Taskeo" (K9), file mới tạo vào đó cũng vậy | typescript |
| R5 | LOW | `docs/02-google-cloud.md:100, 105` | Gắn "kiểm thật ở T043" cho cả phần suy ra từ code (gốc mới khi tạo không gian; các thư mục không gian khác lần lượt ra gốc "Drive của tôi") — K9 chỉ kiểm thư mục A | layer |
| R6 | LOW | `T043-…md` mục 1 (K9) và mục 2 (rủi ro) | Còn giữ kỳ vọng cũ ("khôi phục không được → coi như mất", "chưa rõ…") mà không trỏ tới F1 | layer |
| R7 | LOW | `T043-…md` mục 1 · tiêu chí nghiệm thu | Chưa tick | layer |
| R8 | LOW | `docs/tasks/README.md:50` | Cột merge trống | layer |
| R9 | LOW | `src/server/google/drive-folder-trash.ts:68-69` | Docstring `FolderUsability`: `gone` = "404 / không khôi phục được" chưa nói nhánh sau là phòng hờ | typescript |
| R10 | LOW | `T043-…md` mục 3 | Có id Drive / bản ghi rút gọn (8 ký tự + "…"); không dùng để truy cập được | security |
| R11 | LOW | `T043-…md` mục 2 | Ghi chú probe có thể ghi lại token vừa refresh vào DB (như app); probe ở scratchpad, không commit | security |

Tự kiểm lại: R3 đúng — `isStoredFolderGone` coi `"error"` là chưa mất nên `ensureSpaceFolderId` trả id cũ (`drive-folder-sync.ts:78`), `ensureProjectFolderId` đi tiếp tới bước kiểm thư mục dự án. R4 đúng ngay ở luồng thường của K9 (thư mục không gian A ra gốc "Drive của tôi", tài liệu tạo vào đó), không cần tới ngoại lệ của R3.

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: mục 1 ghi docs 02 + 04 bị ảnh hưởng (sửa cho đúng hành vi Drive ở F1), không đổi API / env / scope | `f166e16` |
| R2 | đã sửa: docs 04 dòng `drive-folder-trash.ts` thêm "thư mục con bị trash theo cha cũng khôi phục được, Drive đưa ra gốc Drive của tôi — T043" và "(phòng hờ) vẫn trashed → gone" | `f166e16` |
| R3 | đã sửa (`api-builder`): comment `ensureProjectFolderId` thêm ngoại lệ fail-open khi thư mục không gian còn trong thùng rác | `f166e16` |
| R4 | đã sửa (`api-builder`): comment `createFile` — không có thư mục đích dùng được → `drive_error`, không tạo ở chỗ khác; lưu ý thư mục vừa khôi phục khi cha còn trong thùng rác nằm ngoài "Taskeo". Comment `resolveTargetFolder` / `attachFile` không nói điều sai, giữ nguyên | `f166e16` |
| R5 | đã sửa: docs 02 tách phần đã kiểm thật (một thư mục không gian) khỏi phần suy ra từ code | `f166e16` |
| R6 | đã sửa: mục 1 (K9) và mục 2 (rủi ro) thêm chú thích trỏ tới K9 / F1 | `f166e16` |
| R7 | để bước 7 (tick tiêu chí khi đối chiếu) | — |
| R8 | để bước 7 (điền hash merge) | — |
| R9 | đã sửa (`google-integrator`): docstring `FolderUsability` khớp `ensureDriveFolderUsable` | `f166e16` |
| R10 | bỏ qua: id rút gọn không dùng để truy cập được, cần để đối chiếu bằng chứng | — |
| R11 | bỏ qua: ghi nhận đúng tác dụng phụ; probe ở scratchpad, không commit | — |

Kết quả 4 lệnh sau khi sửa (`verifier`): typecheck ✅ · lint ✅ · test ✅ 166 file / 4458 test · build ✅. Chỉ đổi comment và docs, không đổi code chạy.

## 6. Review lại

Vòng 1 (`git diff a37de85..f166e16`, `layer-reviewer` + `typescript-reviewer` + `security-reviewer`): không có CRITICAL / HIGH / MEDIUM. Cả ba xác nhận R1–R6, R9 sửa đúng, khớp code; lý do bỏ qua R10 / R11 và để bước 7 cho R7 / R8 hợp lý. LOW mới:
- `typescript-reviewer`: comment `createFile` (R4) "quá rộng" — cho rằng đường thường khôi phục cha nên con vẫn trong "Taskeo". **Bỏ qua: không tái hiện được** — ở K9 chính thư mục không gian A (con của gốc "Taskeo" đang trong thùng rác) được khôi phục theo đường thường và ra gốc "Drive của tôi"; comment đúng.
- `layer-reviewer`: comment `ensureProjectFolderId` nói ca fail-open của thư mục dự án như sự thật, trong khi docs 02 ghi là suy ra → để sau (LOW).
- `security-reviewer`: có thể đổi "không tạo file ở chỗ khác" thành "ra ngoài thư mục đích đã lưu" → để sau (LOW, tuỳ chọn).
→ Sạch, sang bước 7.

## 7. Final

**Tóm tắt:** Kiểm tay đồng bộ thư mục Drive (T036) ở `configured` với tài khoản Google thật, 9 ca K1–K9 trên dữ liệu thử "T043 thử A / B / C", bằng chứng Drive / DB đọc bằng probe chỉ đọc. K1–K8 đạt: đổi tên không gian / dự án → thư mục đổi tên (khoảng trắng được chuẩn hoá); xoá → thư mục giữ lại, đổi tên "(đã xoá khỏi Taskeo)", gỡ `appProperties`, thư mục dự án con vẫn bên trong; câu trong hộp thoại xoá đúng, không tràn ở 375 px; thư mục không gian / dự án trong thùng rác được khôi phục khi tạo tài liệu, gắn file, tạo dự án (id giữ nguyên, file đúng chỗ); thư mục bị xoá vĩnh viễn → thư mục mới, `driveFolderId` đổi. K9 khác kỳ vọng (F1, LOW): khi gốc "Taskeo" trong thùng rác, Drive vẫn khôi phục được thư mục không gian con nhưng đưa nó ra gốc "Drive của tôi" (không tạo gốc mới, không mất dữ liệu). Người dùng chọn sửa tài liệu cho đúng và tách việc "đưa thư mục về lại dưới Taskeo" thành dòng mới: P2 + bước 5 sửa docs 02 / 04 và comment (`drive-folder-trash.ts`, `drive-folder-sync.ts`, `drive-files.ts`, tên một ca test), không đổi code chạy. Review 3 reviewer, sửa 2 MEDIUM tài liệu + 2 MEDIUM comment + các LOW nhỏ, review lại sạch. Dữ liệu thử đã xoá khỏi app, 3 thư mục còn lại đã bỏ vào thùng rác Drive; gốc "Taskeo" khôi phục nguyên vẹn. Lần kiểm cuối (`verifier`): typecheck / lint / test (166 file, 4458 test) / build xanh.

**Tiêu chí nghiệm thu:** đạt cả 4 (đánh dấu ở mục 1).

**Tài liệu đã cập nhật:** `docs/02-google-cloud.md` (thư mục gốc trong thùng rác; *Thư mục trong thùng rác (T036)*), `docs/04-architecture.md` (dòng `drive-folder-trash.ts`), `docs/tasks/README.md`. 01 / 03 / 06 không bị ảnh hưởng.

**Merge vào develop:** commit `f3609a8`, 2026-12-09

**Sheet nhiệm vụ:** dòng T111 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo); thêm dòng mới cho F1.

**Việc để sau:**
- F1 (tách dòng mới trong sheet): thư mục không gian / dự án được khôi phục khi thư mục cha (gốc "Taskeo") còn trong thùng rác nằm ở gốc "Drive của tôi" — đưa về lại dưới gốc "Taskeo" hiện hành (`addParents` / `removeParents`, tạo gốc mới nếu cần), hoặc khôi phục cả gốc.
- Chưa kiểm thật: tạo không gian mới trong lúc gốc "Taskeo" ở thùng rác (suy ra: tạo gốc mới); ca fail-open của thư mục dự án (LOW comment `ensureProjectFolderId`).
- LOW: đổi câu "không tạo file ở chỗ khác" ở comment `createFile` cho rõ hơn (tuỳ chọn).
- TC14 ở tab Test case của sheet vẫn ghi "Thư mục Drive của không gian được giữ lại … (T036)" — đã khớp, không cần sửa; có thể đổi Trạng thái TC14 sang Đạt (K4) khi người dùng muốn.
- Thư mục "T043 thử …" trong thùng rác Drive tự xoá sau 30 ngày.
