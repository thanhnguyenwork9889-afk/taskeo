# T032 · Hết cảnh báo instant "dropped segment" và dời marker connection() về đúng trang

| | |
|---|---|
| Nhánh | `fix/T032-instant-dropped-segment` |
| Tạo từ | `develop` @ `53ad1c8` |
| Trạng thái | done |
| Ngày tạo | 2026-12-08 |

Nguồn: sheet nhiệm vụ, dòng **T92** "Render dữ liệu phía server để hết cảnh báo instant 'dropped'; dời marker connection() về đúng trang".

## 1. Docs – yêu cầu

**Mục tiêu:** `next dev` không còn cảnh báo `instant-unrendered-segment` ("Could not validate that a segment in your UI has instant navigation. This segment was dropped from rendering.") ở các trang trong `(app)`, và không còn cảnh báo metadata chặn prerender ở `/calendar` / `/docs` (`generateMetadata()` đọc `searchParams`).

**Nguyên nhân gốc** (đọc `node_modules/next/dist/server/app-render/dynamic-rendering-validation.js`, `instant-validation/boundary-impl.js`):

- Khi kiểm tra instant navigation, Next mô phỏng một lần điều hướng: layout chung (`(app)/layout.tsx`) coi như đã có, Next chèn một *validation boundary* vào **slot `children`** của layout đó (bên trong `OuterLayoutRouter`), rồi prerender phía client (SSR) để xem segment trang có hiện UI ngay không. Boundary nào không được render thì segment đó bị coi là "dropped" (`boundaryState.requiredIds` có mà `renderedIds` không có → `createUnrenderedSegmentError`).
- `AppShell` (client) **không đặt `children` vào cây** ở mọi nhánh "chưa sẵn sàng": `useSessionStart()` trả `null` ở server → `<ShellSkeleton />`; `<Suspense fallback={<ShellSkeleton />}>` quanh `WorkspaceGate`; `DemoWorkspaceProvider` / `ApiWorkspaceProvider` trả `fallback={<ShellSkeleton />}` khi dữ liệu (localStorage / TanStack Query) chưa có. Ở SSR dữ liệu luôn chưa có, nên boundary trong `children` không bao giờ render → mọi trang `(app)` đều "dropped".
- Cùng lý do đó, marker `await connection()` đặt trong trang không bao giờ được Next thấy, nên T029 phải để nó ở `(app)/layout.tsx`. Nhưng khi kiểm tra điều hướng, layout là phần chung đã có sẵn, marker ở đó không tính cho segment trang → `/calendar` (và `/docs`) còn báo metadata đọc `searchParams` chặn prerender.

**Hướng sửa ("[render] Render the dropped segment"):** shell luôn đặt `children` vào cây, kể cả khi đang ở khung chờ; việc "chưa có dữ liệu thì hiện khung chờ" dời xuống **bên trong** segment trang (dưới boundary) bằng một cổng client nhỏ. Không cần `export const instant = false`. Dữ liệu vẫn ở client (demo: localStorage; configured: API qua TanStack Query) — không đổi nguồn dữ liệu, chỉ đổi chỗ đặt khung chờ.

**Phạm vi:**
- `src/components/layout/page-gate.tsx` (mới): `ShellReadyContext` (mặc định `false`), `PageLoading` (chữ "Đang tải không gian làm việc..." như cũ), `PageGate` (shell chưa sẵn sàng → `PageLoading`; sẵn sàng → nội dung trang).
- `shell-skeleton.tsx`: `ShellSkeleton` nhận `children` tuỳ chọn, có thì render `children` (để `PageGate` trong trang tự hiện khung chờ), không có thì `PageLoading`.
- `app-shell.tsx`, `workspace-gate.tsx`: mọi khung chờ đang thay chỗ `children` đổi thành `<ShellSkeleton>{children}</ShellSkeleton>`; `ShellFrame` bọc `children` trong `ShellReadyContext value={true}`. `WorkspaceLoadError` và `SignedOutGate` giữ nguyên (lỗi / đang chuyển về `/login`).
- Bảy trang `(app)` (`/`, `/tasks`, `/spaces`, `/spaces/[id]`, `/projects/[id]`, `/docs`, `/calendar`) bọc nội dung client trong `<PageGate>`.
- Marker: `src/components/layout/request-time-marker.tsx` (mới, server component: `<Suspense fallback={null}>` + `await connection()`), render **cạnh** `<PageGate>` (ngoài cổng) trong `/docs` và `/calendar` — hai trang có `generateMetadata` đọc `searchParams`. Bỏ `DynamicMarker` khỏi `(app)/layout.tsx`.
- Cập nhật chú thích trong `(app)/layout.tsx`, hai trang trên, `next.config.ts`; docs 04.

**Ngoài phạm vi:**
- Prefetch / stream dữ liệu workspace từ server (HydrationBoundary của TanStack Query): chế độ demo đọc localStorage nên không làm được ở server, và không cần để hết cảnh báo.
- Skeleton riêng cho từng trang (giữ đúng một khung chờ chữ như hiện nay).
- `not-found.tsx`, `error.tsx` của `(app)`: không phải Page / Default segment nên không bị kiểm; `not-found` không đọc workspace.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Mở lần lượt `/`, `/tasks`, `/spaces`, `/spaces/<id>`, `/projects/<id>`, `/docs?type=doc`, `/calendar?view=month` trên `next dev` (configured, đã đăng nhập): console trình duyệt và log dev không có `instant-unrendered-segment` hay cảnh báo metadata / `blocking-prerender` mới.
- [x] Các trang vẫn hiện đúng dữ liệu; `<title>` của `/docs?type=doc` và `/calendar?view=month` vẫn theo tham số.
- [x] Test: `PageGate` hiện khung chờ khi ngoài shell sẵn sàng, hiện nội dung khi trong; `AppShell` render slot `children` ngay cả khi đang chờ dữ liệu (demo lẫn configured), và nội dung trang chỉ hiện khi workspace sẵn sàng; mọi `src/app/(app)/**/page.tsx` dùng `PageGate`.
- [x] Chế độ demo không đổi hành vi (test `app-shell-workspace` nhánh demo xanh).
- [x] 4 lệnh (`typecheck`, `lint`, `test`, `build`) xanh; `build` không lỗi `blocking-prerender-metadata-runtime`.
- [x] Docs 04 mô tả thứ tự lớp mới (khung chờ đặt `children` vào cây, `PageGate` trong trang, marker ở `/docs` và `/calendar`).

**Tài liệu bị ảnh hưởng:** 04 kiến trúc.

## 2. Kế hoạch từng phần

Đã làm thử (prototype, chưa commit) trên `next dev` đang chạy để kiểm nguyên nhân: sau khi sửa, cả bảy route không còn cảnh báo trong console; trang chưa bọc `PageGate` thì lỗi "an error prevented the target segment from rendering" (nội dung trang render ngoài `UIContext`) — xác nhận mọi trang đều phải có cổng. Kế hoạch dưới đây biến prototype thành code hoàn chỉnh có test.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Cổng trang + khung chờ đặt `children` vào cây | `src/components/layout/page-gate.tsx` (mới), `shell-skeleton.tsx`, `app-shell.tsx`, `workspace-gate.tsx`, `app-shell.test.tsx`, `app-shell-workspace.test.tsx` | feature-builder | `page-gate.test.tsx` (ngoài / trong `ShellReadyContext`); `app-shell-workspace.test.tsx`: slot `children` có mặt khi configured đang tải và khi demo, nội dung trong `PageGate` chỉ hiện khi sẵn sàng; sửa `renderShell` hai file bọc `children` mặc định trong `PageGate` |
| P2 | Bọc bảy trang trong `PageGate`; dời marker về `/docs`, `/calendar`; bỏ marker ở layout; sửa chú thích | `src/app/(app)/**/page.tsx`, `(app)/layout.tsx`, `src/components/layout/request-time-marker.tsx` (mới), `next.config.ts` | feature-builder | `src/app/(app)/pages-gated.test.ts`: mọi `page.tsx` trong `(app)` import và dùng `PageGate`; `/docs`, `/calendar` render `RequestTimeMarker` ngoài `PageGate`; layout không còn `connection` |
| P3 | Docs 04 | `docs/04-architecture.md` | tự làm | — |

P1 trước P2 (P2 import `PageGate`). Sau P2: kiểm lại bảy route trên `next dev` + `next build`.

Rủi ro / phụ thuộc:
- Trang mới thêm vào `(app)` mà quên `PageGate` sẽ lỗi lúc SSR (nội dung chạy ngoài `UIContext`) — test `pages-gated.test.ts` chặn việc này.
- Khi shell chuyển từ khung chờ sang `ShellFrame`, `children` mount lại một lần (như hiện nay khung chờ thay cả cây) — không đổi hành vi.
- Server `next dev` ở cổng 3000 dùng chung với phiên khác: sửa file sẽ hot-reload ở đó.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-08) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

P1 và P2 gộp một commit: P1 một mình làm khung chờ đặt trang vào cây trong khi các trang chưa có `PageGate`, nên trang lỗi lúc SSR (đã thấy trên `next dev` với `/spaces`) — không để commit trung gian hỏng. Tự làm (không giao `feature-builder`) vì prototype đã kiểm ở bước 1–2; thay đổi nhỏ.

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1+P2 | (commit này) | `page-gate.test.tsx` (2), `app-shell-workspace.test.tsx` (slot có mặt khi chờ phiên / GET đang tải / đã sẵn sàng), `app-shell.test.tsx` bọc `PageGate`, `(app)/pages-gated.test.ts` (12) | ✅ | ✅ | ✅ 3793 | ✅ |

Lỗi tìm thấy khi viết test (đã sửa trong commit này): prototype dựng fallback của `WorkspaceGate` từ `children` của nó — mà `children` đó là cả `ShellFrame`, không phải trang. Khi configured đang tải GET, `ShellFrame` render ngoài `WorkspaceContext` và `useWorkspace()` rơi về store demo toàn cục (test "GET đang tải" đỏ, DOM hiện "Không gian demo"). Sửa: `AppShell` dựng `pending = <ShellSkeleton>{trang}</ShellSkeleton>` và truyền xuống `WorkspaceGate` qua prop `pending`.

Kiểm trên `next dev` (configured, đã đăng nhập) sau commit: `/`, `/tasks`, `/spaces`, `/spaces/<id>`, `/projects/<id>`, `/docs?type=doc`, `/calendar?view=month` — console không có cảnh báo `Route "…"` mới; tiêu đề "Soạn thảo", "Lịch tháng này" đúng; HTML server của `/spaces` chỉ có chữ chờ, không sidebar / dữ liệu. P3 (docs 04) làm ở bước 7.

## 4. Review code

Reviewer đã chạy: `layer-reviewer`, `typescript-reviewer` (không chạy `security-reviewer`: diff không đụng auth, token, API, Prisma hay input người dùng). Không có CRITICAL / HIGH.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | docs/04-architecture.md:87, 97, bảng "Chỗ đặt file" | Mô tả `layout/` và `(app)/` đã sai: layout không còn `DynamicMarker`, chưa nêu `PageGate` / `ShellReadyContext` / `pending` / `RequestTimeMarker`, chưa có quy tắc "trang `(app)` bọc `PageGate`" | layer |
| R2 | MEDIUM | src/components/layout/app-shell.tsx:20 | `export { ShellSkeleton }` không còn ai import | typescript |
| R3 | MEDIUM | src/components/layout/shell-skeleton.tsx:15 | Nhánh không có `children` không bao giờ chạy; `ShellSkeleton` lại import `PageLoading` từ `page-gate.tsx` (phụ thuộc ngược, LOW) | typescript |
| R4 | MEDIUM | src/components/layout/app-shell.tsx (chỗ dùng `pending`) | Chuyển từ khung chờ sang `ShellFrame` làm cây trang mount lại một lần (đổi vị trí trong cây); cần smoke test scroll / focus / điều hướng | typescript, layer (LOW) |
| R5 | LOW | src/app/(app)/not-found.tsx, error.tsx | Hai file nằm trong slot `children`, không có `PageGate`; hiện không đọc context, nhưng thêm `useUI()` / `useWorkspace()` sau này sẽ lỗi lúc SSR | typescript |
| R6 | LOW | src/app/(app)/pages-gated.test.ts:47 | Regex chỉ chứng minh có cặp thẻ `PageGate`, không chứng minh nội dung feature nằm bên trong | typescript, layer |
| R7 | LOW | src/app/(app)/pages-gated.test.ts:29 | `READS_SEARCH_PARAMS_IN_METADATA` bỏ sót `{ searchParams, }`, `props.searchParams` | typescript |
| R8 | LOW | src/app/(app)/pages-gated.test.ts:46 | So khớp nguyên chuỗi import, đổi kiểu nháy là gãy | typescript |
| R9 | LOW | src/app/(app)/pages-gated.test.ts:66 | Không kiểm layout còn render `AppShell` | typescript |

## 5. Fix bug

Commit trước bước 5: `1afd98a`. Tự sửa (không giao agent): thay đổi nhỏ, cùng vùng file đã làm ở bước 3.

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: docs 04 dòng `layout/` (thứ tự lớp, `pending` là chính trang, `ShellReadyContext`, `page-gate.tsx`, `request-time-marker.tsx` là server component), dòng `(app)/` (layout chỉ render AppShell, 7 trang bọc PageGate, marker ở /docs và /calendar, `pages-gated.test.ts`, not-found / error không đọc context), hàng "Trang / route mới" của bảng đặt file | (commit này) |
| R2 | đã sửa: bỏ `export { ShellSkeleton }` | (commit này) |
| R3 | đã sửa: xoá hẳn `shell-skeleton.tsx` — `children` luôn có, nên `pending = children` (chính trang; `PageGate` tự hiện chữ chờ); hết phụ thuộc ngược sang `page-gate.tsx` | (commit này) |
| R4 | bỏ qua (không cần sửa code): smoke test trên `next dev` — tải `/tasks` (scrollY 0, focus ở body), bấm sidebar sang `/spaces/<id>` rồi `/calendar`: điều hướng client không tải lại trang (biến gắn vào `window` còn nguyên), không nháy khung chờ, tiêu đề đổi đúng. Lúc chờ `PageGate` chưa render gì có state nên mount lại không mất gì; ghi chú ở chỗ dựng `pending` | (commit này, chú thích) |
| R5 | đã sửa: chú thích ở `not-found.tsx`, `error.tsx`; test kiểm hai file không import `ui-context` / `@/store/*` | (commit này) |
| R6 | đã sửa: test lấy tên component nhập từ `@/features/*` và kiểm mọi chỗ dùng nằm giữa `<PageGate>`…`</PageGate>`. Kiểm đột biến: thêm `<TasksView />` sau `</PageGate>` → test đỏ. (Lần đầu viết `` trong template literal thành ký tự backspace, test xanh giả — đổi sang `String.raw`) | (commit này) |
| R7 | đã sửa: xét `searchParams` trong cả đoạn `generateMetadata` thay vì một mẫu chữ ký | (commit này) |
| R8 | đã sửa: import `PageGate` so bằng regex | (commit này) |
| R9 | đã sửa: test kiểm layout còn `<AppShell` | (commit này) |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 3795 · build ✅ (không dòng error / warn; 7 trang `(app)` là Partial Prerender).

## 6. Review lại

Vòng 1 (`git diff 1afd98a..ae4d4a1`, `layer-reviewer` + `typescript-reviewer`): **sạch**, không CRITICAL / HIGH / MEDIUM. R1, R2, R3, R5 xác nhận đã xử lý đúng; docs 04 khớp code; không còn nhắc `ShellSkeleton` / `DynamicMarker` trong `src/` và docs đánh số. Mục LOW còn lại (để sau, không chặn):
- `pending` chỉ là bí danh của `children` — giữ để code đọc ra nghĩa "khung chờ".
- Nếu nội dung trong `<Suspense fallback={pending}>` treo lại sau khi đã hiện, React giữ cây ẩn và hiện fallback → hai bản trang cùng lúc. `viewerPromise` ổn định theo mỗi lần render layout nên gần như không xảy ra.
- `pages-gated.test.ts`: `metadataSource` trả rỗng nếu `generateMetadata` khai sau component; kiểm feature qua được khi component nhập mà không dùng, khi import có `as`, hoặc khi JSX nằm trong component phụ; hai khối `<PageGate>` rời nhau; kiểm not-found / error chỉ bắt import trực tiếp.

## 7. Final

**Tóm tắt:** Nguyên nhân cảnh báo `instant-unrendered-segment`: Next đặt ranh giới kiểm tra instant navigation trong slot `children` của `(app)/layout.tsx`, mà mọi nhánh chờ của `AppShell` (không có mốc giờ phiên ở server, chờ phiên, workspace chưa nạp) render khung chờ **thay cho** `children`, nên segment trang không bao giờ được render. Sửa: khung chờ chính là trang, render ngoài `ShellFrame`; mỗi trang `(app)` bọc nội dung client trong `PageGate`, hiện chữ chờ cho tới khi `ShellFrame` cấp `ShellReadyContext`. Marker `connection()` (`RequestTimeMarker`) dời từ layout về `/docs` và `/calendar`, đặt cạnh `PageGate`. Không dùng `instant = false`; nguồn dữ liệu không đổi (demo: localStorage, configured: API qua TanStack Query). Bắt được và sửa một lỗi của bản thử: fallback của `WorkspaceGate` từng render `ShellFrame` ngoài provider → configured hiện store demo toàn cục.

**Tiêu chí nghiệm thu:** đạt cả sáu (đánh dấu ở mục 1). Bằng chứng: console trình duyệt trên `next dev` sạch ở bảy route (mục 3), tiêu đề `/docs?type=doc` = "Soạn thảo", `/calendar?view=month` = "Lịch tháng này"; test mục 3 + mục 5; 4 lệnh xanh (typecheck, lint, test 3795, build không error / warn). Log `next dev` ở terminal thuộc phiên khác nên chỉ kiểm qua console trình duyệt (Next chuyển cùng cảnh báo ra đó).

**Tài liệu đã cập nhật:** 04 kiến trúc (dòng `layout/`, dòng `(app)/`, bảng "Đặt file mới ở đâu").

**Merge vào develop:** commit `14da1f0`, 2026-12-08

**Sheet nhiệm vụ:** dòng T92 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- Các mục LOW của vòng review lại (mục 6), chủ yếu làm `pages-gated.test.ts` chặt hơn.
- Prefetch / stream dữ liệu workspace từ server (HydrationBoundary) nếu muốn trang có nội dung thật trong static shell — chế độ configured mới làm được, demo thì không.
