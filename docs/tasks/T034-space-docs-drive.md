# T034 · Tab Tài liệu ở trang không gian / dự án dùng dữ liệu Drive thật

| | |
|---|---|
| Nhánh | `feat/T034-space-docs-drive` |
| Tạo từ | `develop` @ `e277ec9` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T81** "Tab Tài liệu ở trang không gian / dự án dùng dữ liệu Drive thật (kèm nút Tạo / Gắn tài liệu theo ID DB)" (giai đoạn 4 · Google Drive, phụ thuộc T59 = T029). Sheet chuyển `Chưa làm` → `Đang làm` khi khởi tạo.

## 1. Docs – yêu cầu

**Mục tiêu:** Ở chế độ `configured`, tab *Tài liệu* của trang không gian (`/spaces/[id]`) và khối *Tài liệu dự án* của trang dự án (`/projects/[id]`) hiện file Google Docs / Sheets / Slides thật trong thư mục Drive tương ứng, qua `GET /api/files?spaceId=` / `?projectId=` (id DB). Hiện hai chỗ này đọc `files` của `WorkspaceState`, mà từ T029 danh sách đó luôn rỗng ở `configured` ([02](../02-google-cloud.md) dòng 114). Nút *Tạo tài liệu* và *Gắn file từ Drive* ở hai chỗ này mở hộp thoại có sẵn với không gian / dự án hiện tại được chọn sẵn (id DB), và danh sách tự làm mới sau khi tạo / gắn.

Hiện trạng đã có, không phải làm lại:
- API `GET /api/files` lọc `spaceId` (thư mục không gian + các thư mục dự án của nó) / `projectId`, `limit` ≤ 100, mã lỗi 401 / 403 `drive_not_connected` / 404 / 502 (T015).
- `useDriveFileList`, `driveFilesViewState`, `DriveConnectPrompt` / `DriveFilesSkeleton` / `DriveFilesError`, `FileRow` (không `demo`) ở `src/features/docs` — trang `/docs` đang dùng.
- Hộp thoại tạo (`openCreate({ kind: "doc", spaceId, projectId })`, T017) và gắn (`openCreate({ kind: "attach", spaceId, projectId })`, T018) đã nhận id DB và invalidate `DRIVE_FILES_QUERY_KEY` sau khi thành công.

**Phạm vi:**
- Một khối danh sách file Drive dùng chung theo phạm vi (không gian hoặc dự án) trong `src/features/docs`, đủ trạng thái: chưa kết nối Drive (lời mời), đang tải (khung chờ), lỗi (câu tiếng Việt + Thử lại), rỗng (mời tạo / gắn), rỗng khi đang tìm kiếm, danh sách.
- Trang không gian: tab Tài liệu ở `configured` dùng khối trên với `spaceId`; thêm nút *Gắn file từ Drive* cạnh *Tạo tài liệu*. Dòng phụ của mỗi file = tên dự án, hoặc "Không gắn dự án" khi file nằm thẳng trong thư mục không gian.
- Trang dự án: khối *Tài liệu dự án* ở `configured` dùng khối trên với `projectId`. Dòng phụ = "Gắn từ Drive" (lối tắt) hoặc "Tài liệu Drive".
- Số đếm tài liệu trên hai trang (badge tab *Tài liệu* + thẻ thống kê *Tài liệu* ở trang không gian; badge khối và dòng "N tài liệu" ở header trang dự án) ở `configured` lấy từ cùng truy vấn; chưa có dữ liệu (đang tải / lỗi / chưa kết nối) thì hiện "–" thay vì 0.
- Chế độ demo giữ nguyên hành vi hiện tại (đọc store, hộp thoại dán liên kết ở dự án).

**Ngoài phạm vi:**
- Số đếm tài liệu ở thẻ dự án (`project-card.tsx`) và thẻ *Không gian của bạn* ở Tổng quan (`spaces-card.tsx`): cần một truy vấn / số đếm theo từng không gian / dự án → việc riêng.
- Bỏ gắn file ở dự án, lối tắt trỏ tới file đã xoá (dòng T83); phân trang > 100 file (dòng T86).
- Thay đổi API / server / Prisma.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] AC1 · Configured, đã kết nối Drive: tab Tài liệu ở `/spaces/<id>` gọi `GET /api/files?spaceId=<id DB>&limit=100` và hiện từng file (tên, mở tab mới tới `url`), dòng phụ là tên dự án hoặc "Không gắn dự án".
- [x] AC2 · Configured: khối *Tài liệu dự án* ở `/projects/<id>` gọi `GET /api/files?projectId=<id DB>&limit=100` và hiện file của dự án.
- [x] AC3 · Cả hai chỗ có đủ trạng thái: chưa kết nối Drive (theo phiên hoặc 403 `drive_not_connected`) → lời mời kết nối; đang tải → khung chờ; lỗi (401 / 5xx / mạng) → câu lỗi + nút Thử lại gọi lại API; rỗng → mời tạo / gắn; rỗng khi ô tìm kiếm có chữ → "không khớp tìm kiếm". Ô tìm kiếm ở top bar lọc theo tên file.
- [x] AC4 · Tab Tài liệu ở trang không gian có nút *Tạo tài liệu* mở `openCreate({ kind: "doc", spaceId })` và nút *Gắn file từ Drive* mở `openCreate({ kind: "attach", spaceId })`; ở trang dự án hai nút truyền thêm `projectId`. Sau khi tạo / gắn thành công, danh sách ở trang đang mở hiện file mới mà không cần tải lại trang (invalidate `DRIVE_FILES_QUERY_KEY` có sẵn trúng key của khối mới).
- [x] AC5 · Số đếm tài liệu trên hai trang ở `configured` bằng số file trả về (sau lọc tìm kiếm thì vẫn là tổng, không phải số đang hiện); chưa có dữ liệu → "–".
- [x] AC6 · Chế độ demo: tab / khối Tài liệu, số đếm và hộp thoại dán liên kết ở dự án y như trước (test cũ giữ xanh, thêm một test khẳng định demo không gọi `/api/files`).
- [x] AC7 · typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 02 (dòng 114: tab Tài liệu không còn rỗng ở configured), 04 (khối `ScopedDriveFiles` trong `features/docs`), 06 (giao diện configured gọi `GET /api/files?spaceId|projectId` từ trang không gian / dự án).

## 2. Kế hoạch từng phần

Repo không có agent `planner` (`.claude/agents/` chỉ có `api-builder`, `feature-builder`, `google-integrator`, `layer-reviewer`, `verifier`); kế hoạch do Claude lập từ code đã đọc. Toàn bộ thuộc vùng `src/features` → `feature-builder`.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Khối danh sách file Drive theo phạm vi: hàm thuần chọn dòng phụ theo phạm vi (`scopedFileSubtitle(file, scope)`) và chuỗi số đếm (`driveFileCountLabel(state, total)` → số hoặc "–"); component `ScopedDriveFiles` (tự bọc `<Suspense>`, dùng `useDriveFileList({ spaceId \| projectId, limit: 100 }, query)`, render 6 trạng thái, nút Tạo / Gắn qua `openCreate` + `AttachDriveButton`); hook nhỏ `useScopedDriveFileCount(scope)` dùng chung query key để đếm | `src/features/docs/scoped-drive-files.tsx`, `src/features/docs/scoped-drive-files-state.ts` (+ có thể chỉnh nhẹ `use-drive-files.ts` để trả thêm `total`) | `feature-builder` | `scoped-drive-files-state.test.ts` (dòng phụ 2 phạm vi × dự án có / không; số đếm theo từng trạng thái); `scoped-drive-files.hook.test.tsx` (mock `fetch`: đúng URL theo phạm vi, 6 trạng thái, Thử lại gọi lại, lọc tìm kiếm, nút Tạo / Gắn gọi `openCreate` đúng tham số, invalidate `DRIVE_FILES_QUERY_KEY` → refetch). Đột biến: bỏ `spaceId` khỏi params, đổi thứ tự trạng thái, bỏ invalidate-trúng-key |
| P2 | Nối vào hai trang: `space-detail.tsx` (`DocsPanel` rẽ demo / configured, badge tab + thẻ thống kê dùng số đếm), `project-detail.tsx` (khối *Tài liệu dự án* rẽ demo / configured, badge + "N tài liệu" ở header). Demo giữ nguyên. Giữ hàm < 50 dòng (tách component con nếu cần) | `src/features/spaces/space-detail.tsx`, `src/features/projects/project-detail.tsx` | `feature-builder` | `space-detail-docs.hook.test.tsx`, `project-detail-docs.hook.test.tsx`: configured → gọi `/api/files?spaceId=` / `?projectId=` với id route, hiện file + số đếm, "–" khi đang tải; demo → không gọi `/api/files`, hiện file store. Đột biến: bỏ nhánh `isDemo`, truyền nhầm `spaceId` cho trang dự án |

Docs 02 / 04 / 06 cập nhật ở bước 7.

Rủi ro / phụ thuộc:
- `useViewer()` có thể suspend: mọi chỗ gọi `useDriveFileList` / số đếm phải nằm trong `<Suspense>` (trang không gian / dự án hiện không bọc). Fallback của số đếm là "–".
- Số đếm và danh sách phải dùng **cùng** query key (`driveFilesQueryKey({ spaceId, limit: 100 })`) để chỉ gọi API một lần và cùng được invalidate.
- `limit` tối đa 100: không gian > 100 file thì số đếm hiện "100" — ghi chú "100+" hay để nguyên là quyết định nhỏ trong P1 (đề xuất: hiện "100+" khi trả đúng 100).
- Quy tắc test hai tầng: `.test.ts` và `.hook.test.tsx` không trùng tên gốc; đường lỗi chỉ dùng 401 / 403.

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-09) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | (commit này) | `scoped-drive-files-state.test.ts` (20, node), `scoped-drive-files.hook.test.tsx` (17, jsdom). Đột biến: (a) bỏ `spaceId` khỏi params → đỏ 3; (b) số đếm khi loading → đỏ 3; (c) dòng phụ không gian dùng `driveFileSubtitle` → đỏ 3; (d) số đếm dùng key khác thật (`limit: 99`) → đỏ 5 (thử `kind: undefined` vẫn xanh vì `hashKey` bỏ `undefined` — không phải key khác). Ca Thử lại dùng 502 vì `driveFilesErrorInfo` ẩn nút với mọi 4xx; query không retry `ApiRequestError` nên không chập chờn | ✅ | ✅ | ✅ 3984 | ✅ |
| P2 | (commit này) | `space-detail-docs.hook.test.tsx` (5), `project-detail-docs.hook.test.tsx` (4); thêm `scoped-doc-count.tsx` (rẽ demo / configured cho số đếm). Đột biến: (a) bỏ nhánh `isDemo` ở `DocsPanel` → đỏ 1 (chỉ khẳng định "không gọi fetch" không bắt được, vì demo vốn không gọi API — bắt nhờ khẳng định file store hiện ra); (b) trang dự án truyền scope space → đỏ 1; (c) badge tab configured dùng số store → đỏ 2. Test cũ hai trang xanh, không sửa | ✅ | ✅ | ✅ 3993 | ✅ |

## 4. Review code

Reviewer đã chạy: `layer-reviewer` (kèm rà kiểu TypeScript — repo không có `typescript-reviewer`). Không chạy `security-reviewer`: repo không có agent này, và diff chỉ đụng UI `src/features` (không auth, token, API, Prisma, input server). Không có CRITICAL / HIGH; Claude đã đọc lại từng phát hiện trong code.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `docs/02-google-cloud.md:114` | Còn ghi tab Tài liệu đọc `files` của `WorkspaceState`, nối API "là việc để sau" — nay sai | Layer |
| R2 | MEDIUM | `docs/04-architecture.md:93` | Mục `docs/` chưa có `scoped-drive-files*.ts(x)`, `scoped-doc-count.tsx`, `total` của `useDriveFileList`, query key dùng chung; `spaces/` / `projects/` chưa nhắc nhánh demo / configured | Layer |
| R3 | MEDIUM | `docs/06-api.md:31` | `GET /api/files` chưa ghi nơi gọi mới (trang không gian / dự án, `limit=100`) và việc invalidate làm mới cả hai | Layer |
| R4 | LOW | `src/features/spaces/space-detail.tsx:31-39, ~164, ~193` | `number \| ReactNode` thừa; `Record<Tab, ReactNode>` làm mất kiểu chặt hai tab số; `demo` của thẻ thống kê nhận chuỗi đã pad còn badge nhận số thô | Layer (TS) |
| R5 | LOW | `src/features/docs/scoped-drive-files.tsx` | 3 export không ai dùng (`ScopedDriveFilesActions`, `ScopedDriveFileList`, `useScopedDriveFileCount`); `ScopedDriveFileCount` và `ScopedDocCount` lồng hai lớp Suspense | Layer |
| R6 | LOW | `scoped-doc-count.tsx`, `scoped-drive-files-state.ts`, `scoped-drive-files.tsx`, hai trang | "–" lặp 3 nơi; số hàng khung chờ 3 viết cứng ở hai trang | Layer |
| R7 | LOW | `src/features/docs/scoped-drive-files-state.test.ts:98-104` | Ca "cùng phạm vi → cùng query key" không đỏ được | Layer |
| R8 | LOW | `src/features/docs/scoped-drive-files.hook.test.tsx:346-361` | Ca Thử lại dùng 502, lệch quy ước 401 / 403 (lý do có ghi: `driveFilesErrorInfo` ẩn nút với mọi 4xx; query không retry `ApiRequestError`) | Layer |
| R9 | LOW | `space-detail-docs.hook.test.tsx`, `project-detail-docs.hook.test.tsx` | Trang dự án không có ca 401 / 403 ở tầng trang (đã phủ ở `scoped-drive-files.hook.test.tsx`) | Layer |
| R10 | LOW | `src/features/docs/use-drive-files.ts:36` | Dòng `return` ~140 ký tự | Layer |

## 5. Fix bug

Commit trước bước 5: `abf208e`.

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: docs 02 — tab / khối Tài liệu gọi `GET /api/files?spaceId\|projectId&limit=100`, số đếm "–" / "100+", demo giữ store, thẻ dự án / Tổng quan vẫn đọc store | (commit này) |
| R2 | đã sửa: docs 04 — mục `docs/` thêm `scoped-drive-files-state.ts`, `scoped-drive-files.tsx`, `scoped-doc-count.tsx`, nơi dùng, query key chung, `total` | (commit này) |
| R3 | đã sửa: docs 06 — nơi gọi mới `GET /api/files` ở trang không gian / dự án, invalidate làm mới cả hai | (commit này) |
| R4–R7, R9, R10 | để sau (LOW, chất lượng / gọn code, không đổi hành vi) | — |
| R8 | giữ nguyên: ngoại lệ có lý do — `driveFilesErrorInfo` ẩn nút Thử lại với mọi 4xx; query không retry `ApiRequestError` nên 502 không chập chờn | — |

Kết quả 4 lệnh sau khi sửa: bước 5 chỉ đổi `docs/` (không đụng mã), 4 lệnh giữ như P2 (xanh, 3993 test); chạy lại ở bước 7.

## 6. Review lại

Vòng 1 (`layer-reviewer` trên `git diff abf208e..HEAD`): không còn CRITICAL / HIGH; R1–R3 khớp code. Hai LOW mới về câu chữ docs 02 (thẻ dự án nằm ở trang không gian, không phải Tổng quan; hộp thoại xoá không gian / dự án cũng đếm tài liệu từ store) — đã sửa luôn ở commit `1bd1574`.

## 7. Final

**Tóm tắt:** Ở `configured`, tab Tài liệu ở trang không gian và khối Tài liệu dự án hiện file Drive thật qua `GET /api/files?spaceId|projectId&limit=100` (khối dùng chung `ScopedDriveFiles` ở `src/features/docs`, 6 trạng thái: chưa kết nối / đang tải / lỗi + Thử lại / rỗng / rỗng khi tìm / danh sách). Trang không gian có thêm nút "Gắn file từ Drive"; nút Tạo / Gắn chọn sẵn không gian / dự án hiện tại (id DB) và danh sách tự làm mới sau khi tạo / gắn vì dùng chung `DRIVE_FILES_QUERY_KEY`. Số đếm tài liệu trên hai trang (badge, thẻ thống kê, header) lấy từ cùng truy vấn: "–" khi chưa có dữ liệu, "100+" khi chạm giới hạn. Demo giữ nguyên. Không đổi API / server / Prisma.

**Tiêu chí nghiệm thu:** AC1–AC7 đạt (mục 1). AC1–AC6 kiểm bằng test tự động (46 test mới: 20 node + 26 jsdom, có đột biến cho từng phần ở mục 3); AC7: typecheck, lint, test (152 file, 3993 test), build xanh ở lần chạy cuối. Chưa kiểm tay bằng tài khoản Google thật ở `configured`.

**Tài liệu đã cập nhật:** `docs/02-google-cloud.md` (tab Tài liệu dùng API, số đếm nào còn đọc store), `docs/04-architecture.md` (mục `features/docs/`), `docs/06-api.md` (nơi gọi mới `GET /api/files`), `docs/tasks/README.md`.

**Merge vào develop:** commit `4620f77`, 2026-12-09

**Sheet nhiệm vụ:** dòng T81 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- Kiểm tay ở `configured` với tài khoản thật: tab / khối Tài liệu, tạo và gắn file rồi thấy hiện ngay, bố cục aside hẹp ở trang dự án.
- Số đếm tài liệu còn đọc store (ra 0 ở `configured`): thẻ dự án trong trang không gian, thẻ không gian ở Tổng quan, hộp thoại xoá không gian / dự án.
- LOW của review: R4 (kiểu `StatCard` / `counts`), R5 (export thừa, Suspense lồng), R6 (hằng lặp), R7 (test không đỏ được), R9 (ca lỗi ở tầng trang dự án), R10 (dòng dài).
