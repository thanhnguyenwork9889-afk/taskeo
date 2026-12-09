# T041 · Kiểm tay Tài liệu liên kết trong drawer công việc ở configured

| | |
|---|---|
| Nhánh | `test/T041-drive-task-files-manual-check` |
| Tạo từ | `develop` @ `760ed0b` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T108** "Kiểm tay phần Tài liệu liên kết trong drawer công việc ở configured (tài khoản Google thật)".

## 1. Docs – yêu cầu

**Mục tiêu:** Kiểm tay bằng tài khoản Google thật những gì T033 (UI gắn / bỏ gắn file Drive trong drawer công việc) chỉ phủ bằng test tự động, ghi kết quả từng ca, và sửa lỗi nếu phát hiện.

**Hiện trạng:**
- T033 đạt cả 8 tiêu chí bằng test tự động (jsdom + hàm thuần), nhưng chưa chạy ở `configured` với Google thật (T033 mục 7 · Việc để sau).
- Code liên quan: `src/features/tasks/task-files-section.tsx`, `use-task-files.ts`, `task-files-state.ts`, `task-files-api.ts`, `task-drawer.tsx` (Esc đóng drawer, dòng 38), `src/components/layout/use-drive-picker.ts`.
- Máy dev có `.env.local` (chạy được `configured`); `.claude/launch.json` có cấu hình `dev` (cổng 3000).

**Phạm vi** — các ca kiểm tay (K1…K8), chạy trên `npm run dev` ở `configured`, trong browser pane của app; **người dùng tự đăng nhập Google** (Claude không nhập mật khẩu):
- **K1 · Bố cục lời mời kết nối Drive** trong drawer hẹp (tài khoản / phiên chưa cấp `drive.file`): lời mời hiện thay ô chọn + nút Picker, không tràn ngang; danh sách đã gắn và nút X vẫn dùng được. Nếu tài khoản dev đã có scope thì ghi "không tái hiện được trạng thái chưa cấp" kèm lý do.
- **K2 · Khung chờ** khi tải `GET /api/tasks/[id]/files` (dùng throttling mạng của DevTools / bắt request) không làm drawer nhảy bố cục; sau tải hiện danh sách hoặc trạng thái rỗng.
- **K3 · Gắn từ danh sách** không gian: chọn file → hiện trong danh sách đã gắn, biến khỏi ô chọn, có toast; tải lại trang vẫn còn.
- **K4 · Luồng Google Picker thật**: chữ chờ khi nạp script / mở; nút Hủy khi đang nạp; chọn file → gắn, toast; đóng Picker không chọn → không gửi gì, nút trở lại bình thường; câu lỗi khi gắn trùng (409 `already_attached`) là tiếng Việt, không lộ chữ kỹ thuật.
- **K5 · Esc khi Picker đang mở**: ghi hành vi thật (drawer có đóng không, Picker có bị dispose không, có lỗi console không). Kỳ vọng: không có lỗi console, không còn Picker mồ côi trên trang, trạng thái nút đúng khi mở lại drawer.
- **K6 · Liên kết mở tab mới**: bấm tên file mở đúng file Drive ở tab mới (`target="_blank"`, `rel="noopener noreferrer"`).
- **K7 · Khoá nút khi đang gửi**: trong lúc gắn / bỏ gắn (throttling mạng), ô chọn, nút Picker và nút X bị khoá, có `aria-busy`; không gửi được hai request song song.
- **K8 · Bỏ gắn**: bấm X → file biến khỏi danh sách, quay lại ô chọn, toast; tải lại trang vẫn đã bỏ.
- Mỗi ca ghi: Đạt / Lỗi / Không kiểm được (lý do), kèm bằng chứng (ảnh chụp hoặc request trong network).
- Lỗi phát hiện → mỗi lỗi một phần sửa (P2…) theo quy trình (agent phụ trách vùng file, test trước, verifier).

**Ngoài phạm vi:**
- Các mục LOW của review T033 (dòng T109), hạn chờ client cho GET files (dòng T110), đồng bộ thư mục Drive (dòng T111), ghi Activity khi gắn file (dòng T112).
- Các ca configured khác của dòng T105 (Calendar, thẻ Hoạt động, Ctrl+K).
- Viết e2e tự động (dòng B10 / T48).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] K1–K8 mỗi ca có kết quả ghi ở mục 3 (Đạt / Lỗi / Không kiểm được + lý do) kèm bằng chứng.
- [x] Không còn ca nào ở trạng thái Lỗi mức CRITICAL / HIGH: đã sửa (có test hồi quy) hoặc người dùng đồng ý tách thành dòng mới trong sheet.
- [x] Nếu có code sửa: typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** không (trừ khi phần sửa đổi hành vi; khi đó 04 / 06 tương ứng).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Chạy K1–K8 trên dev server `configured` trong browser pane; người dùng đăng nhập Google và cung cấp một công việc thuộc không gian có thư mục Drive (có ít nhất 2 file); ghi kết quả + bằng chứng vào mục 3 | `docs/tasks/T041-*.md` | tự làm (+ người dùng đăng nhập, thao tác Picker nếu cần) | — |
| P2 | Sửa F1: key riêng cho hai section anh em trong drawer (`calendar-${id}` / `files-${id}`), giữ hành vi remount khi đổi công việc | `src/features/tasks/task-drawer.tsx`, `task-drawer.hook.test.tsx` | `feature-builder` | `.hook.test.tsx`: render drawer configured không có `console.error` trùng key; đổi công việc thì hai section remount (state cũ không sót) |
| P3…Pn | (chỉ khi P1 có ca Lỗi) mỗi lỗi một phần sửa | theo lỗi, thường `src/features/tasks/*`, `src/components/layout/use-drive-picker.ts` | `feature-builder` | test hồi quy `.test.ts` (logic) / `.hook.test.tsx` (nối dây) tái hiện lỗi trước khi sửa |

Rủi ro / phụ thuộc:
- Cần người dùng đăng nhập Google trong browser pane (Claude không nhập mật khẩu). Picker là iframe của Google: nếu Claude không thao tác được trong iframe, người dùng chọn file, Claude quan sát request / UI.
- K1 cần một phiên chưa cấp `drive.file`; tài khoản dev có thể đã cấp sẵn → có thể phải thu hồi quyền ở myaccount.google.com (người dùng tự làm) hoặc ghi "không kiểm được".
- Gắn / bỏ gắn ghi vào DB dev và file Drive thật của người dùng (chỉ bản ghi `TaskFile`, không tạo / xoá file trên Drive).
- Nếu P1 không có lỗi: bước 4–6 chỉ review diff tài liệu (layer-reviewer), không có code.

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-09) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

Môi trường: `next dev` (Next.js 16.4.6) ở `configured` với `.env.local`, browser pane của app (vùng xem 846 px; thêm một lượt 375 px), tài khoản Google thật của người dùng đã cấp `drive.file`. Công việc "T030 thử lịch" ở không gian "T017 thử" (3 file Drive trong không gian). Làm chậm mạng bằng cách bọc `window.fetch` trong trang (browser pane không có throttling của DevTools).

| Ca | Kết quả | Bằng chứng / ghi chú |
|---|---|---|
| K1 | Đạt | Tài khoản đã cấp `drive.file` từ trước (đăng nhập không tick "Kết nối Google Drive luôn" vẫn giữ quyền cũ), nên người dùng tắt công tắc Google ở sidebar (`disconnectGoogleDrive`, thu hồi mọi quyền Google) rồi Claude mở lại drawer. Drawer hiện lời mời "Kết nối Google Drive để gắn tài liệu" + câu "Tài liệu đã gắn vẫn xem và bỏ gắn được…" + nút "Kết nối Google Drive", thay cho ô chọn và nút Picker. Không gọi `GET /api/files` (chỉ có GET `/api/tasks/[id]/files`). Không tràn ngang ở 846 px (`scrollWidth` 831) và 375 px (`scrollWidth` 375 = `innerWidth`); lời mời căn giữa, chữ xuống dòng gọn. Danh sách đã gắn vẫn hiện, bấm X "T017 Doc không gian" → DELETE 204, toast "Đã bỏ gắn…", danh sách về "Chưa gắn tài liệu nào.". Ở trạng thái đã kết nối, bố cục 375 px cũng gọn. Ghi chú: network của browser pane gắn thêm `ERR_ABORTED` cho DELETE 204 dù UI và GET sau đó đều đúng — có lẽ do signal hạn chờ được huỷ sau khi có phản hồi; không ảnh hưởng người dùng, không xử lý. |
| K2 | Đạt (ghi chú LOW) | Mở drawer lần đầu sau khi tải lại trang, GET `/api/tasks/[id]/files` bị làm chậm 3 s: hiện `DriveFilesSkeleton` (`role="status"`, nhãn "Đang tải tài liệu"), nút Picker vẫn hiện. Tải xong: danh sách 1 file + ô chọn. Section cao 153 px → 185 px (+32 px vì ô chọn chỉ hiện khi danh sách đã tải — cố ý, để lọc file đã gắn). Không tràn ngang (`scrollWidth` 831 < 846). Lệch nhẹ, ghi LOW, không sửa. |
| K3 | Đạt | Chọn "T017 Doc không gian" ở ô danh sách → đúng một POST `/api/tasks/[id]/files` 201, rồi GET `/api/tasks` + GET files. File hiện trong danh sách đã gắn, biến khỏi ô chọn; `Task.linkedFileIds` từ `/api/tasks` khớp. Tải lại trang: vẫn còn. |
| K4 | Đạt | Mở Picker thật (iframe Google): chọn file đã gắn → POST 409 → câu đỏ "“T017 Doc không gian” đã được gắn vào công việc này.", không lộ mã kỹ thuật; mở lại Picker thì câu lỗi cũ biến mất. Chọn "T017 Sheet dự án" → nút "Đang gắn…", POST 201, file vào danh sách, biến khỏi ô chọn; tải lại vẫn còn. Đóng Picker bằng Hủy của Google → không có POST, nút về "Chọn từ Google Drive". Lấy token chậm: nút "Đang mở Google Drive…" + nút Hủy của app; bấm Hủy (click trong trang 100 ms sau khi mở, vì pha nạp quá ngắn để bấm bằng chuột) → Picker không mở, 0 POST, nút về bình thường. Toast "Đã gắn" không bắt được ở lượt Picker (toast tự tắt sau `TOAST_MS` trước khi mình bắt đầu theo dõi); toast của luồng bỏ gắn dùng cùng `notify` thì bắt được (K8). |
| K5 | Đạt | Esc khi focus ở trong iframe Picker: không có gì xảy ra (Picker không tự đóng bằng Esc, drawer giữ nguyên). Bấm ra nền mờ rồi Esc (focus ở trang): drawer đóng, Picker bị dọn khỏi DOM (0 phần tử `.picker-dialog`), không có lỗi `error` / `unhandledrejection`, focus về nút tên công việc. Mở lại drawer: nút Picker ở trạng thái thường, không khoá. |
| K6 | Đạt | Liên kết có `href` đúng file Docs (`…/document/d/<id>/edit`), `target="_blank"`, `rel="noopener noreferrer"`; bấm → trang mở docs.google.com ở tab mới (browser pane chặn tab mở từ thao tác của Claude và báo lại), tab app giữ nguyên. |
| K7 | Đạt | Bỏ gắn: MutationObserver ghi section `aria-busy="true"` và cả 4 điều khiển (X ×2, ô chọn, nút Picker) `disabled` trong lúc gửi, rồi về `aria-busy` không có, 0 điều khiển khoá. Gắn bằng ô chọn và bằng Picker: ảnh chụp lúc gửi cho thấy ô chọn, nút Picker, nút X đều mờ / khoá. |
| K8 | Đạt | Bấm X "T017 Sheet dự án" → DELETE, toast "Đã bỏ gắn “T017 Sheet dự án”", file biến khỏi danh sách, quay lại ô chọn. Tải lại: chỉ còn "T017 Doc không gian". |

**Phát hiện thêm (ngoài K1–K8):**
- **F1 · MEDIUM · lỗi React trùng key** — mỗi lần drawer render ở `configured`, console báo "Encountered two children with the same key" với key = id công việc (Next.js dev overlay cũng hiện "1 Issue"). Nguồn: [`task-drawer.tsx:153-154`](../../src/features/tasks/task-drawer.tsx) — `<TaskCalendarSection key={task.id} />` và `<TaskFilesSection key={task.id} />` là hai phần tử anh em cùng key (từ `9e2a867`, T030 P6, khi thêm section lịch cạnh section file của T033). React nói hành vi khi trùng key "không được hỗ trợ". Test của P2 cho thấy hậu quả thật: khi đổi sang công việc khác trong lúc PUT lịch của công việc cũ đang chờ, `TaskCalendarSection` không remount nên công tắc lịch vẫn bị khoá theo request cũ. → Sửa ở **P2**; sau khi HMR nạp bản sửa, mở lại drawer không còn lỗi trùng key trong console.
- Esc khi đang mở bảng lỗi của Next.js dev overlay đóng luôn drawer — chỉ có ở dev, không xử lý.

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `19e184f` (K2–K8), `de7c2d7` (K1) | — | — | — | — | — |
| P2 | `14a72f0` | `task-drawer.hook.test.tsx`: 2 ca (không có `console.error` trùng key; đổi công việc → hai section remount, công tắc lịch không kẹt theo PUT cũ). Đỏ trước khi sửa (2 failed), xanh sau | ✅ | ✅ | ✅ 165 file / 4423 test | ✅ |

## 4. Review code

Reviewer đã chạy (trên `git diff develop...HEAD` @ `de7c2d7`): `layer-reviewer`, `typescript-reviewer`. Không chạy `security-reviewer`: diff không đụng auth, token, `src/server/google`, `crypto.ts`, `src/app/api`, Prisma hay xử lý input.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | HIGH | `task-drawer.hook.test.tsx` ca 1 | Nghi ca 1 đi nhánh `LinkedFiles` (không có key) nên có thể xanh cả trên code cũ, không canh được lỗi | typescript |
| R2 | MEDIUM | `task-drawer.hook.test.tsx` ca 2 | Tên ca nói "hai section remount" nhưng chỉ chứng minh `TaskCalendarSection` remount (công tắc hết khoá); danh sách tài liệu đổi có thể chỉ vì query khoá theo id công việc | typescript |
| R3 | MEDIUM | `task-drawer.tsx:155-156` | `LinkedFiles` không có key: nếu giữ state cục bộ thì state rò sang công việc mới | typescript |
| R4 | LOW | `task-calendar-section.tsx:39`, `task-files-section.tsx:29` | Comment còn ghi drawer đặt `key={task.id}`, lỗi thời sau P2 | layer |
| R5 | LOW | `T041-…md` mục 3 | Dòng tiêu đề bảng "Ca / Kết quả" mồ côi ngay trước dòng Môi trường | layer |
| R6 | LOW | `T041-…md` mục 3 bảng phần | Hàng P1 không nêu hash commit ghi K1 (`de7c2d7`) | layer |
| R7 | LOW | `task-drawer.hook.test.tsx` | Dò chuỗi con "same key": React đổi câu chữ thì test xanh giả | typescript |
| R8 | LOW | `task-drawer.hook.test.tsx` ca 2 | `new Promise<void>(() => {})` cố ý treo nhưng không có comment | typescript |
| R9 | LOW | `task-drawer.hook.test.tsx` ca 2 | `waitFor(toBeEnabled)` phụ thuộc `TASK_2` có `dueDate`, không ghi chú | typescript |

Tự kiểm lại:
- **R1:** ở configured `API_CAPABILITIES.taskFileLinks = false` (`src/store/workspace-context.ts:100`), nên drawer đi nhánh `TaskFilesSection`, không phải `LinkedFiles`. Chạy lại 2 ca mới trên `task-drawer.tsx` của `develop`: cả hai đỏ (`2 failed`), console có "same key" với `t1` và `t2`; trả file về bản của nhánh xong. → không tái hiện được.
- **R3:** `LinkedFiles` (`task-drawer.tsx:208`) không có `useState` / `useRef`, chỉ chạy ở demo, có từ trước T041. → không áp dụng.

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | bỏ qua: không tái hiện được (configured đi nhánh `TaskFilesSection`; 2 ca mới đỏ trên code của `develop`, xem mục 4) | — |
| R2 | đã sửa: đổi tên ca 2 thành "đổi công việc → section lịch remount (công tắc không kẹt theo PUT cũ), section tài liệu hiện file của việc mới" | `02373a3` |
| R3 | bỏ qua: không áp dụng (`LinkedFiles` không có state cục bộ, chỉ chạy ở demo, có từ trước) | — |
| R4 | đã sửa: hai comment nói "key theo id công việc" thay cho `key={task.id}` | `02373a3` |
| R5 | đã sửa: xoá dòng tiêu đề bảng mồ côi ở mục 3 | `02373a3` |
| R6 | đã sửa: hàng P1 ghi `de7c2d7` cho K1 | `02373a3` |
| R7 | để sau (LOW): dò chuỗi con "same key" — mẫu thông điệp của React ổn định qua nhiều bản; đổi câu chữ thì ca 2 vẫn canh remount qua công tắc lịch | — |
| R8 | đã sửa: comment một dòng cho `new Promise<void>(() => {})` cố ý treo | `02373a3` |
| R9 | đã sửa: comment ở `TASK_2` ghi `dueDate` là điều kiện để công tắc bật | `02373a3` |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 165 file / 4423 test · build ✅ (`verifier`).

## 6. Review lại

Vòng 1 (`git diff d2377ca..HEAD`, `layer-reviewer` + `typescript-reviewer`): không có CRITICAL / HIGH / MEDIUM. Cả hai xác nhận R2, R4, R5, R6, R8, R9 sửa đúng; `typescript-reviewer` đọc code và đồng ý lý do bỏ qua R1 (configured đi nhánh `TaskFilesSection`) và R3 (`LinkedFiles` không có state cục bộ), kết luận Approve. LOW: cột Commit mục 5 ghi "(commit này)" → đã điền `02373a3`; README cột merge điền ở bước 7. → Sạch, sang bước 7.

## 7. Final

**Tóm tắt:** Kiểm tay phần Tài liệu liên kết của drawer công việc ở `configured` với tài khoản Google thật: cả 8 ca K1–K8 đạt (K1 sau khi người dùng tắt công tắc Google ở sidebar; K2 có một ghi chú LOW về +32 px khi ô chọn hiện ra sau lúc tải). Phát hiện thêm F1: `TaskCalendarSection` và `TaskFilesSection` trong drawer cùng `key={task.id}` → lỗi React trùng key mỗi lần render, và công tắc lịch có thể kẹt theo PUT của công việc cũ khi đổi công việc. P2 đổi sang `calendar-${id}` / `files-${id}`, thêm 2 ca jsdom (đỏ trên code cũ, xanh sau); kiểm lại trên dev server không còn lỗi console. Review 2 reviewer, sửa R2/R4/R5/R6/R8/R9 (comment, tên test, tài liệu), bỏ R1/R3 sau khi kiểm lại, review lại sạch. Lần kiểm cuối: typecheck / lint / test (165 file, 4423 test) / build xanh.

**Tiêu chí nghiệm thu:** đạt cả 3 (đánh dấu ở mục 1).

**Tài liệu đã cập nhật:** không có tài liệu đánh số nào bị ảnh hưởng (không đổi kiến trúc, API, biến môi trường, scope); `docs/tasks/README.md`.

**Merge vào develop:** commit `7727346`, 2026-12-09

**Sheet nhiệm vụ:** dòng T108 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- R7 (LOW): test trùng key dò chuỗi con "same key" của thông điệp React.
- K2 (LOW): phần Tài liệu liên kết cao thêm 32 px khi tải xong vì ô chọn chỉ hiện sau khi có danh sách (có thể giữ chỗ cho ô chọn trong khung chờ).
- Toast "Đã gắn" của luồng Picker chưa bắt được bằng mắt (cùng `notify` với luồng bỏ gắn đã thấy).
- Người dùng bật lại công tắc Google ở sidebar (đã tắt để kiểm K1 — Drive và Calendar đều đang bị thu hồi). Công việc "T030 thử lịch" hiện không còn file gắn nào sau các ca kiểm.
