# T023 · Hộp thoại tìm kiếm Ctrl+K (công việc, dự án, không gian, tên file Drive)

| | |
|---|---|
| Nhánh | `feat/T023-search-palette` |
| Tạo từ | `develop` @ `743ec1b` |
| Trạng thái | done |
| Ngày tạo | 2026-12-01 |

Nguồn: sheet nhiệm vụ, dòng **T44** "Tìm kiếm Ctrl+K (task, dự án, tên file)".

## 1. Docs – yêu cầu

**Mục tiêu:** Ctrl+K (Cmd+K) mở một hộp thoại tìm kiếm nổi cho cả workspace: gõ từ khoá ra danh sách
kết quả nhóm theo loại (Công việc · Dự án · Không gian · Tài liệu), chọn một kết quả thì nhảy tới chỗ
tương ứng. Ở chế độ `configured` dữ liệu lấy thật từ API (gồm **tên file Drive thật**, phần ghi chú
sheet nêu là còn thiếu); ở chế độ demo lấy từ store demo và không gửi request nào.

Hiện trạng trước nhiệm vụ: Ctrl+K chỉ focus vào ô `<input>` ở topbar, ô đó đặt `useUI().query` và mỗi
trang tự lọc danh sách của mình qua `matchesQuery`. Không có danh sách kết quả, không nhảy tới được,
và trừ `/docs` thì mọi trang vẫn lọc trên store demo.

**Phạm vi:**
- Hộp thoại tìm kiếm mới mở bằng Ctrl+K / Cmd+K ở mọi trang trong nhóm `(app)`, trên desktop và
  mobile. Esc đóng, ↑ / ↓ di chuyển, Enter mở kết quả đang chọn, click cũng mở; đóng thì trả focus về
  chỗ cũ. Dùng `Modal` sẵn có nếu phù hợp (giữ focus bên trong, `aria-modal`).
- Bốn nhóm kết quả: Công việc (tên + mô tả), Dự án (tên + mô tả), Không gian (tên + mô tả),
  Tài liệu (tên file Drive). Mỗi nhóm có trần số kết quả và hiện "+N" khi bị cắt.
- Hàm thuần xếp hạng + nhóm kết quả đặt trong `src/domain/` kèm test: cùng cách khớp không phân biệt
  hoa thường như `matchesQuery` (`toLocaleLowerCase("vi")`), khớp từ đầu chuỗi xếp trước khớp giữa
  chuỗi, thứ tự toàn phần (không phụ thuộc thứ tự đầu vào) để test không mong manh.
- Nguồn dữ liệu chế độ `configured`, **chỉ gọi khi hộp thoại đã mở** (không nạp sẵn lúc vào app):
  `GET /api/tasks` (không lọc), `GET /api/spaces`, `GET /api/projects` (route mới), `GET /api/files`
  (chỉ gọi khi đã kết nối Drive).
- Route mới `GET /api/projects`: liệt kê toàn bộ dự án của người dùng (lọc `userId`, có trần, query
  validate bằng Zod nếu có tham số) — hiện chỉ có `GET /api/spaces/[id]/projects` theo từng không gian.
- Chế độ demo: tìm trên store demo (công việc, dự án, không gian, file mẫu), không gửi request nào.
- Trạng thái hiển thị: chưa gõ gì (gợi ý / rỗng), đang tải, không có kết quả, lỗi kèm nút Thử lại,
  và chưa kết nối Drive → vẫn tìm được ba nhóm kia, nhóm Tài liệu nói rõ cần kết nối Drive.
- Đích nhảy tới: Không gian → `/spaces/<id>`; Dự án → `/projects/<id>`; Tài liệu → mở `file.url` ở tab
  mới (`url` null → không mở được, không hiện như liên kết); Công việc → `/tasks?task=<id>`, và
  `TasksView` đọc `?task=` để mở drawer chi tiết khi id có trong dữ liệu nó đang hiển thị.
- Ô `<input>` tìm kiếm ở topbar giữ nguyên chức năng lọc trang đang mở (người dùng đã chọn phương án
  này); Ctrl+K từ nay mở hộp thoại thay vì focus vào ô đó.

**Ngoài phạm vi:**
- Tìm kiếm phía server (`WHERE name ILIKE`) hay full-text: cả bốn nhóm lọc trong bộ nhớ trên dữ liệu
  đã tải, đúng khuôn `useDriveFileList` đang dùng.
- Tìm trong nội dung file Drive (chỉ tên file), trong sự kiện lịch, trong nhật ký hoạt động.
- Bỏ ô lọc ở topbar hay sửa các trang đang dùng `useUI().query`.
- Nối toàn bộ giao diện công việc / dự án / không gian vào API (việc của T59) — nên ở chế độ
  `configured`, mở một công việc từ hộp thoại chỉ điều hướng tới `/tasks`, drawer chưa mở được vì
  trang vẫn chạy store demo. Ghi vào "Việc để sau".
- Lịch sử tìm kiếm, tìm gần đúng (fuzzy), bỏ dấu tiếng Việt khi khớp.
- Rate limit / cache / CSP cho route mới (T73).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Bấm Ctrl+K (và Cmd+K) ở bất kỳ trang nào trong `(app)` mở hộp thoại tìm kiếm với ô nhập đã
      được focus; Esc đóng và trả focus về phần tử trước đó.
- [x] Trong hộp thoại: ↑ / ↓ đổi kết quả đang chọn, Enter mở kết quả đó, click cũng mở; Tab không đi
      ra ngoài hộp thoại.
- [x] Chế độ demo: gõ một từ có trong dữ liệu mẫu ra kết quả ở đúng nhóm (công việc, dự án, không
      gian, tài liệu) và DevTools → Network không có request nào tới `/api`.
- [ ] ❌ **chưa kiểm được** — Chế độ `configured`: gõ tên một công việc, một dự án, một không gian và một file Drive thật đều
      ra kết quả đúng nhóm; `GET /api/tasks`, `/api/spaces`, `/api/projects`, `/api/files` chỉ được
      gọi sau khi hộp thoại mở, không gọi lúc chỉ vào trang.
- [~] (chỉ bằng test, chưa chạy trên DB thật) `GET /api/projects` trả đúng dự án của người đang đăng nhập: không thấy dự án của user khác;
      chưa đăng nhập → 401; chế độ demo → 503.
- [x] Chọn một không gian mở `/spaces/<id>`, một dự án mở `/projects/<id>`, một tài liệu mở `url` của
      nó ở tab mới; chọn một công việc ở chế độ demo mở `/tasks?task=<id>` kèm drawer chi tiết.
- [ ] ❌ **chưa kiểm được** — Chưa kết nối Drive (chế độ `configured`): ba nhóm còn lại vẫn tìm được, nhóm Tài liệu hiện lời
      mời kết nối chứ không hiện lỗi.
- [~] Từ khoá không khớp gì → câu "không có kết quả"; API lỗi → khối lỗi có nút Thử lại.
- [x] Hàm xếp hạng / nhóm kết quả trong `domain/` có unit test: khớp đầu chuỗi trước khớp giữa chuỗi,
      không phân biệt hoa thường tiếng Việt, trần mỗi nhóm + "+N", thứ tự ổn định.
- [x] 4 lệnh (`typecheck`, `lint`, `test`, `build`) xanh.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc (file mới trong `domain/`, `components/layout`, route mới),
06 API (`GET /api/projects`). Không đổi biến môi trường (01), không đổi scope Google (02), không đổi
schema DB (03).

## 2. Kế hoạch từng phần

Lập bởi agent `Plan` (repo không có agent `planner`; cùng kiểu thay thế mà T020 / T022 đã ghi nhận
cho `typescript-reviewer` / `security-reviewer`).

Hai điều kiện khung đã kiểm chứng và chi phối cả kế hoạch:
- `vitest.config.ts` chỉ include `src/**/*.test.ts`, `environment: "node"` → **repo không có test
  component**. Mọi thứ cần kiểm bằng test phải tách được thành `.ts` thuần; không đặt tên
  `*.test.tsx` (sẽ không chạy mà tưởng xanh).
- `eslint.config.mjs` chỉ chặn `components/ui/` import `features` / `layout` / `store`; ranh giới
  "`components/layout` không import `features/`" là **quy ước** trong `docs/04`, lint không bắt được
  → kế hoạch tự tuân thủ, reviewer soi bằng mắt.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Lõi thuần khớp / xếp hạng / nhóm: `normalizeSearchText` (một nguồn duy nhất — `matchesQuery` ở `ui-context.tsx` gọi lại nó, giữ nguyên chữ ký nên 11 chỗ đang dùng không phải sửa); `searchTier` (0 khớp đầu tên · 1 khớp giữa tên · 2 chỉ khớp mô tả · null không khớp); kiểu `SearchEntry` / `SearchTarget` / `SearchGroupResult`; `SEARCH_GROUP_ORDER` (task → project → space → doc), `SEARCH_GROUP_LIMIT = 5`; `searchEntries()` trả mảng nhóm cố định kèm `hiddenCount`; `flattenSearchHits()` cho thứ tự ↑/↓. Thứ tự **toàn phần**: tier → `localeCompare(title,"vi")` → `id`. `SEARCH_GROUP_LABEL` vào `domain/labels.ts` | mới `src/domain/search.ts`; sửa `src/domain/labels.ts`, `src/components/layout/ui-context.tsx` | `feature-builder` | mới `src/domain/search.test.ts`: **từ khoá rỗng / chỉ khoảng trắng → mọi nhóm rỗng** (ngược `matchesQuery` vốn trả `true`); hoa thường tiếng Việt; khớp đầu trước khớp giữa; chỉ khớp mô tả xếp sau; **xáo trộn thứ tự đầu vào → kết quả y nguyên**; trùng tên khác `id` → xếp theo `id`; trần + `hiddenCount` (6 khớp → 5 + "+1"; đúng 5 → 0); nhóm rỗng vẫn có mặt với `items: []`; `title` / `subtitle` rỗng hoặc `undefined` không ném; `normalizeSearchText` khớp hành vi `matchesQuery` cũ; `SEARCH_GROUP_LABEL` đủ 4 khoá (`labels.test.ts`) |
| P2 | Mapper thuần dữ liệu → `SearchEntry` + đích nhảy tới: `taskSearchEntry` (`/tasks?task=<id>`, hằng `TASK_QUERY_PARAM` xuất từ đây), `projectSearchEntry` (`/projects/<id>`), `spaceSearchEntry` (`/spaces/<id>`), `driveFileSearchEntry` (phụ đề `projectName · spaceName`), `workspaceFileSearchEntry` (store demo); `searchEntriesFromWorkspace()` + `searchEntriesFromApi()`; đích file qua `isDriveUrl`: hợp lệ → `external`, `null` / không phải Drive → `none` | mới `src/domain/search-entries.ts` | `feature-builder` | mới `src/domain/search-entries.test.ts`: `id` có khoảng trắng / `/` / `?` / `#` được encode đúng; `url: null` → `none`; `http://evil.example` và `https://not-drive.com` → `none` (không bao giờ hiện như liên kết); phụ đề khi `projectName` null, khi file demo trỏ không gian / dự án đã xoá; `description` rỗng → không có `subtitle`; `TASK_QUERY_PARAM` thật là tham số trong href; `searchEntriesFromWorkspace` trả đủ 4 nhóm, state rỗng không ném |
| P3 | Route mới `GET /api/projects`: `listAllProjects(userId)` trong `src/server/projects.ts` (lọc `userId`, `select` cũ, `orderBy [{createdAt:asc},{id:asc}]`, `take MAX_PROJECTS_PER_USER = 1000`) + route theo khuôn: `await connection()` dòng đầu, `getApiUserId()`, `import()` động, `ok(...)`. **Không nhận query** (như `GET /api/spaces`) → không cần Zod (quyết định D1) | sửa `src/server/projects.ts`; mới `src/app/api/projects/route.ts` | `api-builder` | thêm vào `src/server/projects.test.ts`: `where` có `userId`, `take` = 1000, `select` không có cột nhạy cảm, map qua `projectFromRecord`, rỗng → `[]`. Mới `src/app/api/projects/route.test.ts` (khuôn `api/spaces/[id]/projects/route.test.ts`): 200 `{data,error:null}`; **chưa đăng nhập → 401 và `@/server/projects` không được nạp**; **demo → 503, không nạp Prisma**; `connection()` được gọi; query lạ / gửi lặp → vẫn 200; hàm server ném → 500 thông báo chung |
| P4 | Tách `requestJson` + lớp lỗi + `shouldRetry…` sang `src/components/layout/api-envelope.ts`, `create-doc-api.ts` **re-export cùng tên** (T017 / T018 không phải sửa dòng nào, kể cả test — quyết định D2); client API cho hộp thoại: `fetchSearchTasks` / `…Spaces` / `…Projects` / `…Files` (+ `SEARCH_FILE_LIMIT = 100`). Schema kiểm hình dạng **không chặt hơn DB** (bài học T022): `title` / `name` là `z.string()` trần, `description: null → ""`; file dùng `isDriveFileItem` của domain. Nới `NamedOption` mang thêm `description` (quyết định D3) | mới `src/components/layout/api-envelope.ts`, `src/components/layout/search-api.ts`; sửa `src/components/layout/create-doc-api.ts` | `feature-builder` | mới `src/components/layout/search-api.test.ts`: URL đúng, `Accept: application/json`, truyền `signal`; `data: []` → `[]`; `it.each` sai hình dạng (body không phải object, `data` null / là object, phần tử null, thiếu `id`, `id` không phải chuỗi, `files` không phải mảng, một phần tử sai giữa nhiều phần tử đúng) → lỗi; **`title` 300 ký tự và có khoảng trắng hai đầu vẫn qua**; `description: null → ""`; 401 / 403 `drive_not_connected` (giữ `code`) / 500 / 503 giữ `status` + `message`; body lỗi không phải JSON → câu mặc định; huỷ giữa chừng → ném lại `signal.reason`. `create-doc-api.test.ts` thêm ca `description` thiếu / sai kiểu → `""`, **không** làm cả phản hồi thành sai hình dạng |
| P5 | Khoá TanStack dùng chung: **chuyển** `API_TASKS_QUERY_KEY` từ `features/dashboard/activity-card-query.ts` sang `components/layout/query-keys.ts` (đúng việc mà comment T022 đã hẹn "khi có bên thứ hai"; không chuyển thì palette và thẻ Hoạt động gọi `GET /api/tasks` hai lần, hai cache rời nhau); `API_ACTIVITIES_QUERY_KEY` **ở lại** `features/dashboard`; thêm `API_PROJECTS_QUERY_KEY` | sửa `src/components/layout/query-keys.ts` + test, `src/features/dashboard/activity-card-query.ts` + test | `feature-builder` | `query-keys.test.ts`: `API_PROJECTS_QUERY_KEY` ≠ `apiProjectsQueryKey(spaceId)` kể cả sau `JSON.stringify`; `API_TASKS_QUERY_KEY` vẫn `["api-tasks"]` (đổi chỗ khai, không đổi khoá); `driveFilesQueryKey({limit:100})` của palette **băm ra cùng khoá** với `{kind:undefined,limit:100}` của `/docs` (chia cache có ý thức). `activity-card-query.test.ts` chỉ đổi đường import |
| P6 | Tuỳ chọn TanStack + **cổng bật/tắt thuần**: `searchQueryGates({ isDemo, open, driveConnected })` → bốn cờ (demo → tất cả `false`; chưa mở → tất cả `false`; chưa kết nối Drive → chỉ `files` `false`); `SEARCH_STALE_TIME_MS = 60_000`; bốn hàm `search*QueryOptions({ enabled })`. Khoá **không** chứa từ khoá người dùng gõ | mới `src/components/layout/search-query.ts` | `feature-builder` | mới `src/components/layout/search-query.test.ts` — trả nợ review T022 ("`enabled: !isDemo` thành code chết"): bảng chân lý **đủ 8 dòng** (isDemo × open × driveConnected); **vòng lặp qua mảng cả bốn hàm options** khẳng định `enabled` theo cổng (thêm query thứ năm mà quên cổng là test đỏ); demo + open → cả bốn `false`; configured + **chưa mở** → cả bốn `false`; configured + open + chưa kết nối Drive → ba `true`, `files` `false`; `queryFn` gọi đúng URL + truyền `signal`; `staleTime` 60 s; **`queryKey` không chứa từ khoá** |
| P7 | Chọn trạng thái thuần: `searchDialogState` (`idle` chưa gõ · `loading` · `error` · `empty` · `results`); `searchDocsGroupState` → `connect` / `loading` / `error` / `ready` (403 `drive_not_connected` giữa phiên cũng → `connect`, theo `driveFilesViewState`); `pickSearchError` ưu tiên 401; `searchErrorInfo` → `{ message, canRetry }`; `moveSelection(index, count, delta)` cuộn vòng; **lỗi một phần**: một nguồn hỏng mà nguồn khác có dữ liệu → vẫn `results` + dòng lỗi riêng cho nhóm đó (quyết định D5) | mới `src/components/layout/search-state.ts` | `feature-builder` | mới `src/components/layout/search-state.test.ts`: từ khoá rỗng → `idle` bất kể query đang pending; đang tải chưa có dữ liệu → `loading`; **mọi query bật đều lỗi và không có dữ liệu → `error`**; **một query lỗi, query khác có dữ liệu → `results`**; refetch nền lỗi còn dữ liệu cũ → giữ `results`; tất cả `success` mà 0 kết quả → `empty`; `searchDocsGroupState` demo → `ready`, chưa kết nối → `connect` (không bao giờ `error`), 403 `drive_not_connected` → `connect`, lỗi khác → `error`; `pickSearchError` chọn 401 dù ở query thứ ba; `searchErrorInfo` cho 401 / 4xx / 5xx / lỗi mạng / `message` rỗng; `moveSelection` với `count = 0` → `-1`, cuộn vòng hai đầu, `index` ngoài biên → kẹp |
| P8 | Hook dữ liệu, **hai hook tách biệt** để demo không có đường nào gọi `useQuery`: `useDemoSearchResults(query)` chỉ đọc `useWorkspace()`; `useApiSearchResults(query, { open })` gọi `useViewer()` + bốn `useQuery` theo cổng P6, trả thêm `docsState`, `error`, `retry()`, `retrying` | mới `src/components/layout/use-search-data.ts` | `feature-builder` | không (hook React, `environment: node`) — logic đã phủ ở P1 / P2 / P6 / P7 |
| P9 | Hộp thoại: `<Modal title="Tìm kiếm" size="lg">` + ô nhập `role="combobox"` (`aria-expanded`, `aria-controls`, `aria-activedescendant`) + `role="listbox"` với `role="option"` **không focus được** (↑/↓ chỉ đổi `aria-activedescendant`, nên Tab chỉ đi giữa ô nhập và nút X, `trapTab` vẫn còn ≥ 2 phần tử); tiêu đề nhóm + dòng "+N"; năm trạng thái P7 + khối lỗi có nút Thử lại + lời mời kết nối Drive cho nhóm Tài liệu; chọn: `route` → `router.push`, `external` → `window.open(url,"_blank","noreferrer")`, `none` → `notify(...)` rồi đóng (tiền lệ `FileRow`, quyết định D4) | mới `src/components/layout/search-dialog.tsx` | `feature-builder` | không (`.tsx` ngoài `include`) — nghiệm thu bằng tay theo mục 1 |
| P10 | Nối dây + phím tắt: `isSearchShortcut(...)`; `ui-context.tsx` thêm `openSearch()`; `app-shell.tsx` giữ state `searchOpen`, listener `keydown` toàn cục, render hộp thoại trong `<Suspense fallback={null}>` (bắt buộc: hộp thoại gọi `useViewer()`, đúng bẫy `CreateDialog` đã gặp); `topbar.tsx` **bỏ** nhánh Ctrl+K focus ô nhập (giữ nhánh Escape), biến `<kbd>Ctrl K</kbd>` thành nút mở hộp thoại, `MobileHeader` thêm một đường mở (quyết định D6) | mới `src/components/layout/search-hotkey.ts`; sửa `ui-context.tsx`, `app-shell.tsx`, `topbar.tsx` | `feature-builder` | mới `src/components/layout/search-hotkey.test.ts`: `ctrl+k`, `cmd+k`, `"K"` hoa → `true`; `"k"` trơn, `ctrl+j`, `ctrl+alt+k` (AltGr bàn phím Việt / EU) và `ctrl+shift+k` (DevTools Console) → `false`; `key` là `"Dead"` / `""` không ném |
| P11 | `?task=` mở drawer: `parseTaskParam(values)` (mảng từ `getAll`: rỗng / chuỗi trắng / **gửi lặp** → `null`, nhất quán luật "gửi lặp là sai" của API), `selectedTaskId(param, tasks)` (không có trong dữ liệu đang hiển thị → `null`), `TASK_QUERY_PARAM` **nhập từ `domain/search-entries.ts`**; `tasks-view.tsx` mở drawer theo tham số, đóng drawer thì xoá `?task=` bằng `searchWithout` (đã có ở `drive-notice.ts`) + `router.replace(..., { scroll: false })` | mới `src/features/tasks/task-param.ts`; sửa `src/features/tasks/tasks-view.tsx` | `feature-builder` | mới `src/features/tasks/task-param.test.ts`: `[]` / `[""]` / `["   "]` → `null`; `["t1"]` → `"t1"`; `["t1","t2"]` → `null`; id > 64 ký tự vẫn trả nguyên (không tự validate id của server); `selectedTaskId` với `param` null / id lạ / id có thật; `"t1"` không khớp sai với `"t10"` |
| P12 | Tài liệu: `docs/04-architecture.md`, `docs/06-api.md` (dòng `GET /api/projects` + ghi bên gọi client, nêu rõ hộp thoại chỉ gọi khi đã mở), điền mục 3–7 của file nhiệm vụ | sửa `docs/04-architecture.md`, `docs/06-api.md`, file nhiệm vụ | tự làm | không |

**Thứ tự:** `(P1 ∥ P3 ∥ P4 ∥ P5) → (P2 ∥ P6 ∥ P7) → P11 → P8 → P9 → P10 → P12`.
Phần song song được là phần không chạm file nhau. Không chạy song song các phần dùng chung một file:
`ui-context.tsx` (P1 ∩ P10), `create-doc-api.ts` (P4), `query-keys.ts` (P5), `activity-card-query.ts` (P5).

### Quyết định đã chốt trong kế hoạch

| # | Quyết định | Vì sao |
|---|---|---|
| D1 | `GET /api/projects` **không nhận query nào**, trần cứng 1000 ở server | Giống `GET /api/spaces` và `/api/drive/storage`; giữ P3 trọn trong vùng `api-builder`. Thêm `?limit=` buộc sửa `domain/validation.ts` (vùng `feature-builder`) để lấy một tham số hiện không ai cần |
| D2 | Tách `requestJson` + lớp lỗi sang `api-envelope.ts`, `create-doc-api.ts` re-export cùng tên | Bản gốc đã export sẵn và dùng được, nhưng tên `CreateDocRequestError` trong module tìm kiếm là thứ reviewer sẽ bắt. Re-export giữ T017 / T018 **không phải sửa dòng nào** nên rẻ hơn cả hai phương án kia (chép lần thứ ba, hoặc đổi tên khắp nơi) |
| D3 | Nới `NamedOption` thành `{ id, name, description }` | Hộp thoại tìm kiếm và hộp thoại tạo tài liệu **dùng chung** `API_SPACES_QUERY_KEY`; cùng khoá mà khác hình dạng là bug thật (TanStack giữ một bản cache, bên nạp sau thắng → tìm theo mô tả âm thầm chết). Khoá riêng = gọi cùng route hai lần |
| D4 | File demo chưa có `url` → `notify(...)` rồi đóng, không im lặng | `domain/seed.ts` đặt `url: null` cho **mọi** file mẫu; Enter "chết" là lỗi. Theo đúng tiền lệ `FileRow` |
| D5 | Lỗi một phần: nguồn nào tốt vẫn hiện, chỉ `error` toàn hộp thoại khi **mọi** query bật đều lỗi và không có dữ liệu | Palette có 4 nguồn độc lập; luật AND của T022 sẽ để `/api/projects` lỗi xoá sạch cả hộp thoại |
| D6 | Thêm nút mở: desktop biến `<kbd>Ctrl K</kbd>` thành nút, mobile thêm một đường mở trong khối tìm kiếm của `MobileHeader` | Mục 1 đòi chạy cả trên mobile, mà Ctrl+K trên điện thoại không tồn tại. Không đụng chức năng lọc trang của ô `<input>` |

### Sửa mục 1 — đích Không gian / Dự án ở chế độ `configured`

Kế hoạch phát hiện một chỗ mục 1 **bỏ sót** (đã kiểm chứng trong code):
`space-detail.tsx:139` và `project-detail.tsx:66` đọc `useWorkspace()` (store demo) rồi gọi `notFound()`
khi không thấy id. Ở chế độ `configured`, palette trả id **từ DB**, nên `/spaces/<id>` và
`/projects/<id>` sẽ ra trang không tìm thấy. Mục 1 chỉ miễn trừ trường hợp công việc mà không nói gì
về hai nhóm này.

**Đề xuất, chờ người dùng duyệt:** giữ hành vi điều hướng như mục 1, nhưng ở chế độ `configured` thì
`notify` một câu giải thích trước khi điều hướng, và ghi cả ba nhóm (công việc, không gian, dự án) vào
"Việc để sau" cùng lý do T59. Dòng nghiệm thu "Chọn một không gian mở `/spaces/<id>`, một dự án mở
`/projects/<id>`" khi đó nghiệm thu ở **chế độ demo**; chế độ `configured` chỉ nghiệm thu tới mức
"điều hướng đúng URL". Nếu người dùng muốn khác (vd. kéo luôn một phần T59 vào đây để hai trang chi
tiết đọc API), phạm vi mục 1 phải mở rộng và kế hoạch cần thêm phần.

Rủi ro / phụ thuộc:
- Demo không được gửi request: hai lớp chắn — cổng `searchQueryGates` (bảng chân lý 8 dòng, P6) **và**
  nhánh demo là hook / component riêng không hề gọi `useQuery` (P8 / P9). Đúng chỗ T022 bị bắt lỗi.
- Chỉ tải khi đã mở: cổng `open` nằm chung một hàm thuần với `isDemo` để không thể quên một trong hai.
- Khoá query không được mang từ khoá gõ vào, nếu không mỗi ký tự là một request (và `/api/tasks` có
  thể trả tới 2000 công việc). Lọc hoàn toàn trong bộ nhớ, `staleTime` 60 s.
- Tải trọng mỗi lần mở lần đầu: `/api/tasks` ≤ 2000 + `/api/projects` ≤ 1000 + `/api/spaces` ≤ 200 +
  `/api/files?limit=100`. Mục 1 đã loại tìm kiếm phía server; cache / rate limit là T73. Chia khoá với
  thẻ Hoạt động (P5) và trang `/docs` giảm bớt một phần.
- `useViewer()` suspend → hộp thoại phải nằm trong `<Suspense>` ngay tại `AppShell`; quên là cả shell
  trắng lúc tải.
- `Modal.trapTab` cần ≥ 1 phần tử focus được; để kết quả là `<button>` thì Tab lội qua từng kết quả →
  dùng `role="option"` + `aria-activedescendant` (P9). `Modal` đã tự trả focus khi unmount.
- Sửa `ui-context.tsx` (P1) chạm file dùng ở 11 chỗ: giữ nguyên chữ ký `matchesQuery`, chỉ đổi ruột.
- `localeCompare(..., "vi")` phụ thuộc phiên bản ICU của Node; thứ tự toàn phần vẫn ổn định (có `id`
  chốt hạ), nhưng test tránh khẳng định thứ tự giữa hai tên chỉ khác dấu.
- `?task=` còn sót trong URL: đóng drawer mà không xoá tham số thì chọn **đúng công việc đó** lần nữa
  từ palette sẽ không mở lại (URL không đổi → effect không chạy). P11 xử lý bằng `searchWithout`.
- `TasksBoard key={due}`: **không** nhét `?task=` vào `key`, nếu không mỗi lần mở drawer sẽ remount và
  xoá bộ lọc người dùng đang đặt.
- Từ khoá rỗng phải cho 0 kết quả, ngược với `matchesQuery` (trả `true` khi rỗng) — bẫy dễ nhất để
  palette đổ cả workspace ra màn hình.
- Không có test component: P9, P10 (phần `.tsx`) và P11 (phần view) chỉ nghiệm thu bằng tay theo mục 1.
  Mọi mảnh tách thuần được đã tách (`search-hotkey.ts`, `task-param.ts`, `search-state.ts`,
  `search-query.ts`) đúng để không mất vùng phủ.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-01) · ☐ bỏ qua (`--yes`)

Người dùng duyệt nguyên kế hoạch, gồm cả đề xuất xử lý chỗ mục 1 bỏ sót ở trên (giữ điều hướng, thêm
`notify` ở chế độ `configured`, ghi ba nhóm vào "Việc để sau" cùng lý do T59).

## 3. Thực hiện + kiểm thử

4 lệnh chạy một lượt cho cả đợt A sau khi bốn phần xong (chúng sửa các file rời nhau, `npm run
typecheck` lại chạy cả project nên chạy riêng từng phần giữa lúc song song chỉ thấy lỗi dở dang của
nhau): **xanh cả 4, 94 file / 2864 test** (trước T023: 2752).

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 lõi thuần `domain/search.ts` | `6d8d720` | 27 (`search.test.ts` 25, `labels.test.ts` 2) | ✅ | ✅ | ✅ | ✅ |
| P3 `GET /api/projects` | `2590319` | 20 (`projects.test.ts` 9, `api/projects/route.test.ts` 11) | ✅ | ✅ | ✅ | ✅ |
| P4 `api-envelope.ts` + `search-api.ts` | `dd21198` | 58 (`search-api.test.ts` 57, `create-doc-api.test.ts` 1) | ✅ | ✅ | ✅ | ✅ |
| P5 khoá TanStack dùng chung | `25e1967` | 7 (`query-keys.test.ts`) | ✅ | ✅ | ✅ | ✅ |
| P2 `domain/search-entries.ts` | `e298c32` | 45 | ✅ | ✅ | ✅ | ✅ |
| P6 `search-query.ts` | `0016b04` | 39 | ✅ | ✅ | ✅ | ✅ |
| P7 `search-state.ts` | `3448784` | 74 | ✅ | ✅ | ✅ | ✅ |
| P8 `use-search-data.ts` | `cb3e495` | 5 (phần thuần `searchQueryStates`) | ✅ | ✅ | ✅ | ✅ |
| P11 `?task=` mở drawer | `d0a6e85` | 19 | ✅ | ✅ | ✅ | ✅ |
| P9 hộp thoại | `a98e747` | 17 (`search-dialog-parts.test.ts`) | ✅ | ✅ | ✅ | ✅ |
| P10 phím tắt + nối dây | `e6cd553` | 12 (`search-hotkey.test.ts`) | ✅ | ✅ | ✅ | ✅ |
| Sửa lỗi `Modal` (ngoài kế hoạch, xem dưới) | `7486801` | 0 — repo không có test component | ✅ | ✅ | ✅ | ✅ |

Tổng sau bước 3: **101 file / 3075 test** (trước T023: 2752, tức +323).

Ghi chú đợt A:
- **Sửa ngoài báo cáo agent:** P4 đặt lớp mới tên `ApiRequestError`, trùng đúng tên một lớp **khác**
  đã có ở `features/docs/drive-files-api.ts`. Hai lớp buộc phải rời nhau (layout không được import
  `features/`), nên trùng tên là bẫy `instanceof` bắt chéo luôn `false` mà không báo gì → đổi thành
  `ApiEnvelopeError` trước khi commit, alias `CreateDocRequestError` giữ nguyên để T017 / T018 không
  phải sửa.
- P3 thêm luôn dòng route vào `docs/06-api.md` (vốn là việc P12) → P12 chỉ bổ sung phần bên gọi
  client, không thêm dòng route lần hai.
- P4 cho `fetchSearchTasks` trả `Task[]` **đầy đủ** chứ không rút gọn, vì palette dùng chung
  `API_TASKS_QUERY_KEY` với thẻ Hoạt động: cùng khoá mà khác hình dạng thì thẻ Hoạt động sẽ đọc được
  object thiếu `status` / `dueDate` — tệ hơn chính bug mà D3 phòng.
- Còn để lại cho vòng review bước 4 cân: `ApiEnvelopeError` vẫn đặt `this.name =
  "CreateDocRequestError"` (chuỗi đã vào test T017 và có thể nằm trong log; `.name` không được dùng
  trong logic nào nên đổi được, nhưng là việc dọn riêng).

Ghi chú đợt sau:
- P11 lệch kế hoạch một chỗ: kế hoạch ghi "effect" cho việc mở drawer theo `?task=`, nhưng lint chặn
  (`react-hooks/set-state-in-effect`) nên dùng mẫu "điều chỉnh state khi dữ liệu đổi" ngay trong
  render. Phải theo dõi cả lượt đổi **về `null`**, nếu không chọn lại đúng công việc đó từ hộp thoại
  sẽ không mở lại được.
- P10 đổi nhãn ô lọc ở topbar: `aria-label` "Tìm kiếm trong workspace" → "Lọc danh sách trên trang
  này", placeholder → "Lọc trên trang này...". Chức năng không đổi một dòng. Lý do: để một ô mang
  nhãn "Tìm kiếm trong workspace" ngay cạnh nút mới "Tìm toàn workspace" là nói sai việc nó làm.
  Hoàn nguyên chỉ là đổi lại hai chuỗi.

### Lỗi tìm được khi nghiệm thu tay, đã sửa trong bước 3 (`7486801`)

Bốn lệnh **không** bắt được lỗi này; chỉ nghiệm thu bằng trình duyệt mới thấy.

`Modal` chụp `document.activeElement` trong `useEffect` để trả focus lúc đóng. Nhưng `autoFocus` của
ô nhập trong `SearchDialog` chạy ngay lúc **commit**, tức **trước** mọi `useEffect` — nên "phần tử
trước đó" chụp được lại chính ô nhập ấy, và lúc đóng `.focus()` gọi trên node đã rời DOM: focus rơi
về `<body>`. Tiêu chí nghiệm thu "Esc đóng và trả focus về phần tử trước đó" không đạt.

Sửa ở `src/components/ui/modal.tsx` (chụp lúc render đầu bằng lazy initializer của `useState`, có
guard SSR) chứ không chữa riêng trong hộp thoại tìm kiếm, vì mọi hộp thoại khác cũng dính nếu sau
này thêm `autoFocus`. **Đây là file dùng chung ngoài phạm vi mục 1** → reviewer cần soi riêng.
Repo không có test component nên thay đổi này **chưa có test bao phủ**; bằng chứng là nghiệm thu tay
trước / sau (trước: `activeElement` là `BODY`; sau: đúng nút "Tìm toàn workspace").

### Nghiệm thu bằng tay — chế độ demo (Claude tự chạy, trình duyệt trong app)

Cách dựng: dev server của người dùng đang chiếm cổng 3000 ở chế độ `configured`, mà `next dev` từ
chối tiến trình thứ hai trong **cùng thư mục** (bất kể cổng). Nên chép cây làm việc sang scratchpad
(không kèm `.env*`) và chạy ở cổng 3101 → thiếu cả 5 biến auth → chế độ demo. Không đụng dev server
của người dùng.

| # | Mục | Kết quả |
|---|---|---|
| 1 | Ctrl+K mở hộp thoại, ô nhập `role="combobox"` được focus | ✅ |
| 2 | Esc đóng, trả focus về nút đã mở | ❌ trước khi sửa `Modal` → ✅ sau `7486801` |
| 3 | Tab chỉ chạy vòng ô nhập ↔ nút Đóng, không ra ngoài hộp thoại | ✅ |
| 4 | ↑ / ↓ chạy xuyên nhóm và cuộn vòng hai đầu; Enter mở; click mở | ✅ |
| 5 | Xếp hạng: "**Thiết kế** hình ảnh…" (khớp đầu) trước hai việc khớp giữa, rồi dự án khớp qua mô tả | ✅ |
| 6 | **Demo: DevTools → Network không có request `/api` nào** | ✅ |
| 7 | Chọn công việc → `/tasks?task=t-1`, drawer mở đúng việc | ✅ |
| 8 | Đóng drawer → `?task=` biến khỏi URL (giữ tham số khác) | ✅ |
| 9 | Chọn file mẫu (`url: null`) → toast "Tài liệu này chưa có liên kết Google Drive nên chưa mở được." | ✅ |
| 10 | Nút `Ctrl K` ở topbar mở hộp thoại | ✅ |
| 11 | Mobile 375px: nút "Tìm toàn workspace" mở được, hộp thoại không tràn ngang | ✅ |
| 12 | Ô lọc topbar vẫn lọc trang (15 / 15 → 1 / 15), gõ vào đó không mở hộp thoại | ✅ |

**Chưa kiểm được (chuyển sang mục 7):** toàn bộ chế độ `configured` (cần phiên Google thật của người
dùng trên máy họ) — gồm bốn route trả dữ liệu thật, câu nhắc khi chọn Không gian / Dự án, lời mời kết
nối khi chưa cấp Drive, mở file Drive thật ở tab mới; và các ca lỗi API (khối lỗi, nút Thử lại, lỗi
một phần, 401 không có nút Thử lại).

## 4. Review code

Reviewer đã chạy trên `git diff develop...HEAD`: `layer-reviewer` (agent của repo), `typescript-reviewer`
và `security-reviewer` — hai vai sau chạy bằng `general-purpose` vì repo không có agent chuyên trách
(cùng cách thay thế T020 / T022 đã ghi nhận).

**Không có CRITICAL.** Một HIGH, bốn MEDIUM đáng sửa, phần còn lại LOW. Đã bỏ trùng; mã R… dùng tiếp
ở mục 5.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | **HIGH** | `search-query.ts:61,94` ↔ `features/dashboard/activity-card-query.ts:44`, `features/docs/use-drive-files.ts:12` | **Chung `queryKey` nhưng khác `queryFn`, `retry` và lớp lỗi.** P5 / D3 kiểm rất kỹ *hình dạng dữ liệu* khi chia cache nhưng bỏ qua ba thứ còn lại mà TanStack cũng chỉ giữ **một** bản. `["api-tasks"]` có 2 observer (`fetchSearchTasks` → `ApiEnvelopeError` / `fetchTasks` → `ActivityCardRequestError`), `["drive-files",{limit:100}]` cũng 2 (`ApiEnvelopeError` / `ApiRequestError`). Options của observer cập nhật sau cùng thắng → fetcher nào chạy là không xác định, và object `error` chảy sang cả hai bên. Mọi nhánh `instanceof` bắt chéo thành `false`: `search-state.ts:80,109,144`, `activity-card-state.ts:40,72`, `drive-files-state.ts:19,49`. Hậu quả: 401 mất câu "hết phiên" (và `shouldRetryApiQuery` còn retry một con 401), 403 `drive_not_connected` ra khối lỗi thay vì lời mời — **vỡ tiêu chí nghiệm thu**, và **hồi quy T022 + T018**. Đã tự kiểm lại bằng cách đọc code: đúng, ba lớp lỗi rời nhau và cả ba bộ chọn đều dựa `instanceof` | typescript |
| R2 | MEDIUM | `use-search-data.ts:144-148`, `search-dialog.tsx:107`, `app-shell.tsx:150` | **Đúng loại lỗi T022, vẫn còn.** `search-query.test.ts` chỉ kiểm hàm thuần; phần **nối dây** không test nào chạm — đổi `enabled: gates.tasks` thành `gates.files` hay `true` thì 3075 test vẫn xanh. Và cổng `open` chưa bao giờ nhận `false` trong code thật (`search-dialog.tsx` truyền cứng `open: true`), thứ chắn thật là `{searchOpen && …}` ở `app-shell.tsx` mà dòng đó cũng không test nào giữ | typescript |
| R3 | MEDIUM | `domain/search.ts:67-78`, gọi ở `:119` | **Gõ mỗi ký tự chuẩn hoá lại toàn bộ dữ liệu.** `searchTier` chạy `toLocaleLowerCase("vi")` (ICU) trên mọi tiêu đề + mọi mô tả mỗi lần đổi từ khoá. Trần thật của repo: 2000 công việc × mô tả tối đa 5000 ký tự + 1000 dự án + 200 không gian ⇒ cỡ 10⁷ ký tự mỗi lần gõ | typescript |
| R4 | MEDIUM | `ui-context.tsx:72-76` | `matchesQuery` bị **viết lại ruột** ở P1 nhưng **không test nào** chạm (9 file feature đang dùng nó để lọc). Đã rà tay: hành vi tương đương, **không phải bug** — nhưng 0 test chỉ vì hàm nằm trong `.tsx`, ngoài `include` của vitest | typescript |
| R5 | MEDIUM | `search-dialog.tsx:177-180` | Enter **không loại trừ lúc IME đang soạn** (thiếu `event.nativeEvent.isComposing`). Trong app tiếng Việt không phải ca hiếm: Enter chốt chuỗi đang soạn sẽ bị hiểu là "mở kết quả", điều hướng đi giữa lúc còn gõ dở | typescript |
| R6 | MEDIUM | `docs/04-architecture.md` khối `features/tasks/` và mô tả `activity-card-query.ts` | Thiếu `features/tasks/task-param.ts` và việc `tasks-view` mở drawer theo `?task=`; mô tả dashboard còn ghi `API_TASKS_QUERY_KEY` khai ở đó, nay đã chuyển | layer |
| R7 | LOW | `app-shell.tsx:89-100` + `components/ui/modal.tsx:62` | Ctrl+K vẫn bắt khi **hộp thoại khác đang mở** → hai `Modal` xếp lớp, hai `aria-modal`, **trùng `id="modal-title"`** nên `aria-labelledby` cả hai trỏ vào cái đầu, Esc đóng cả hai, focus về `<body>` | typescript |
| R8 | LOW | `features/tasks/tasks-view.tsx:92` | Drawer mở **từ `?task=`** (đường của hộp thoại) thì `trigger.current` là `null` → đóng xong focus rơi về `<body>`. Cùng loại lỗi vừa sửa cho `Modal` ở `7486801`, nhưng ở drawer | typescript |
| R9 | LOW | `search-dialog.tsx:218` ↔ `:267` | `aria-controls` luôn trỏ `#search-dialog-results`, nhưng phần tử đó chỉ tồn tại ở trạng thái `results` → trình đọc màn hình thấy một `aria-controls` treo | typescript |
| R10 | LOW | `api/projects/route.test.ts:63,72` | Hai khẳng định "không nạp `@/server/projects`" **phụ thuộc thứ tự test trong file**: `beforeEach` gọi `vi.clearAllMocks()` nên đổi chỗ hai ca này xuống dưới thì chúng **vẫn xanh một cách rỗng** | typescript |
| R11 | LOW | `features/tasks/tasks-view.tsx:56` | `pathname` thô vào `router.replace` không qua `isSafeInternalPath`, trong khi `drive-notice.ts` (chính file xuất `searchWithout`) có sẵn guard đó. **Không khai thác được** hiện tại (Next chuẩn hoá đường dẫn, `TasksView` chỉ render ở `/tasks`) — là lệch tiền lệ phòng vệ | security |
| R12 | LOW | `search-dialog.tsx:160` | `window.open(url, "_blank", "noreferrer")` — spec cho `noreferrer` kéo theo `noopener` nên **đã đủ**, nhưng `create-doc-dialog.tsx:193` viết `"noopener noreferrer"`, hai chỗ không cùng chuỗi | security |
| R13 | LOW | `api-envelope.ts` | `ApiEnvelopeError` vẫn đặt `this.name = "CreateDocRequestError"` | layer |
| R14 | LOW | `components/ui/modal.tsx:26-28` | Bản sửa đọc `document.activeElement` **trong lúc render** — đúng với mọi chỗ dùng hiện tại (Modal luôn mount ngay sau tương tác) nhưng là điều kiện ngầm chưa ghi ở đâu | typescript |
| R15 | LOW | `search-dialog.tsx:41-42` vs `:80-84` | Comment nói `<Suspense>` đặt vậy "để khung + **ô nhập** không biến mất", nhưng `SearchInput` nằm **bên trong** boundary nên lúc suspend không có ô nhập. Chỉ ở lần mở đầu phiên; comment nói sai cấu trúc | typescript |
| R16 | LOW | `server/projects.test.ts:186-197`, `search.test.ts:229-239`, `search-entries.test.ts:263-273` | Vài khẳng định **rỗng** (đúng bất kể hàm làm gì, vì mock trả `[]`) hoặc chạm nhánh phòng thủ **không gọi tới được** từ chỗ dùng thật — làm số test đẹp lên chứ không chặn hồi quy nào | typescript |
| R17 | LOW | `domain/search-entries.ts:113-117` | Nhánh `FILE_NOT_DRIVE_URL_REASON` không tới được lúc chạy thật (cả hai nguồn đã bảo đảm `url` là `null` hoặc Drive hợp lệ). Code phòng thủ hợp lý | typescript |

**Không phải phát hiện, đã kiểm và đúng** (ghi lại để vòng sau khỏi soi lại): ranh giới
`components/layout` ↛ `features/` đạt (ESLint không chặn luật này, đã grep tay); `domain/` không
import trái luật và không mutate đầu vào; `GET /api/projects` lọc `userId`, không rò cột nhạy cảm
(`it.each` khoá 4 cột), demo không nạp Prisma, lỗi không lộ chi tiết nội bộ, trần 1000; luật mở file
có **ba** lớp kiểm trùng nhau và `isDriveUrl` chặn hết `javascript:`, `data:`, host giả, userinfo,
Cyrillic, dấu chấm cuối, URL tương đối — `new URL` và `window.open` dùng **cùng** bộ phân tích nên
không có parser differential; href encode kín (`//evil.example`, `../`, `?x=1#y`, `&task=` đều vô
hại); không thêm scope Google, không đổi schema; không `console.*` trong code chạy thật; không
`dangerouslySetInnerHTML` trong cả repo; `queryKey` không mang từ khoá người dùng gõ (test chốt bằng
`hashKey`); không có cache nào không trần; mẫu "điều chỉnh state khi render" ở `tasks-view.tsx` đúng
mẫu chính thức và không lặp vô hạn; schema đường đọc đã hết chỗ chặt hơn DB.

**MEDIUM của security không sửa trong T023:** mỗi lần mở hộp thoại là 4 request (tối đa 2000 + 1000 +
200 bản ghi + 1 lệnh Drive), route mới **không có rate limit** và không nhận tham số lọc; `refetch()`
của nút Thử lại bỏ qua `staleTime`. Mục 1 đã đẩy rate limit / cache sang **T73** — chỉ cần T73 phủ cả
`/api/projects` (route mới, chưa nằm trong danh sách T73 cũ).

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| **R1** HIGH | **Đã sửa — bỏ chia cache, hộp thoại dùng khoá riêng** `["search","tasks"\|"spaces"\|"projects"\|"files"]`. Hoàn nguyên P5: `API_TASKS_QUERY_KEY` về lại `features/dashboard/activity-card-query.ts` (giá trị khoá không đổi), bỏ `API_PROJECTS_QUERY_KEY` khỏi `query-keys.ts`. Comment đầu `query-keys.ts` ghi rõ T023 **đã thử rồi hoàn nguyên** và vì sao: chia khoá chỉ an toàn khi **toàn bộ** options giống nhau, không chỉ hình dạng dữ liệu. Test chốt không tái diễn: cả bốn khoá của hộp thoại khác `hashKey` với `["api-tasks"]`, `API_SPACES_QUERY_KEY`, `apiProjectsQueryKey("s1")`, `driveFilesQueryKey({kind:undefined,limit:100})`, `driveFilesQueryKey({limit:20})`, và không bên nào là tiền tố bên kia. **Cân nhắc phương án khác:** reviewer đề xuất trước hết là gộp options về một chỗ cho ba bên dùng chung — không chọn vì phải đổi lớp lỗi của `activity-card-state` / `drive-files-state` cùng test của chúng, tức sửa sâu vào code đã xong của T022 / T018 ngay trong bước fix. **Cái giá đã chấp nhận:** `/api/tasks` và `/api/files` có thể được gọi hai lần khi cả hai bên cùng mount (chặn bởi `staleTime` 60 s), và invalidate `DRIVE_FILES_QUERY_KEY` sau khi tạo / gắn tài liệu không làm mới danh sách của hộp thoại (trễ tối đa 60 s) | `9fe7f46` |
| **R2** MEDIUM | Đã sửa. Thêm hàm thuần `searchQueryPlan(gates)` trả đủ bốn object options theo đúng cặp cổng ↔ nguồn; `use-search-data.ts` chỉ còn `useQuery(plan.tasks)`… nên không còn chỗ nào viết tay `enabled`. Test bằng ma trận "chỉ cờ X bật" / "chỉ cờ X tắt" cho mọi cặp → **đổi chỗ hai cờ là test đỏ** (agent đã kiểm chứng: tạm đổi `gates.tasks` → `gates.files` ⇒ 2 test đỏ). Bỏ `open: true` hardcode: `SearchDialog` nhận prop `open`, `AppShell` truyền `open={searchOpen}`, **vẫn giữ** mount có điều kiện (hai lớp chắn) | `9fe7f46` |
| **R3** MEDIUM | Đã sửa. `WeakMap<SearchEntry, …>` ở phạm vi module trong `domain/search.ts` nhớ bản đã chuẩn hoá của từng entry — `WeakMap` chứ không `Map` nên bản ghi tự biến mất cùng entry, **không bao giờ phình** (T020 từng bị RSS phình vì cache không trần). Chữ ký công khai không đổi, bên gọi không sửa gì, **25 test cũ xanh nguyên không sửa một dòng**. Đo trên 3200 entry (2000 công việc mô tả ~5000 ký tự): mỗi ký tự gõ **37 ms → 3–8 ms**, ký tự đầu trả tiền một lần ~64 ms | `9fe7f46` |
| **R4** MEDIUM | Đã sửa. Chuyển `matchesQuery` sang `domain/search.ts` (cạnh `normalizeSearchText`) và re-export từ `ui-context.tsx` dưới đúng tên cũ — **9 file feature không sửa dòng nào**, đúng khuôn D2 đã dùng cho `api-envelope`. Thêm 7 test, gồm ca ghim sự trái ngược có chủ ý với `searchEntries` (rỗng → `true` vs rỗng → 0 kết quả) kèm comment "đừng sửa cho giống nhau" | `9fe7f46` |
| **R5** MEDIUM | Đã sửa. `if (event.nativeEvent.isComposing) return;` đầu `onKeyDown` → Enter / ↑ / ↓ lúc IME đang soạn thuộc về bộ gõ. Không unit test được → đã thêm vào danh sách nghiệm thu tay | `9fe7f46` |
| **R6** MEDIUM | Đã sửa `docs/04-architecture.md`: thêm dòng `features/tasks/task-param.ts` + việc `tasks-view` đọc `?task=`; sửa mô tả `query-keys.ts` cho khớp sau khi hoàn nguyên R1 (đây mới là chỗ sai thật, không phải dòng dashboard); thêm `searchWithout` / `internalLocation` vào mô tả `drive-notice.ts` | `9fe7f46` |
| **R7** LOW | Đã sửa. `app-shell.tsx` tính `dialogOpen = createRequest !== null \|\| searchOpen`, phím tắt vẫn `preventDefault()` (để Firefox không kéo focus khỏi modal) nhưng không mở thêm. **Đã nghiệm thu tay:** mở Tạo mới rồi Ctrl+K → vẫn đúng 1 `[role=dialog]` | `9fe7f46` |
| **R8** LOW | Đã sửa. `<h1>Công việc</h1>` nhận `tabIndex={-1}` + ref; `close()` trả focus về `trigger.current` nếu còn trong DOM, ngược lại về tiêu đề. **Đã nghiệm thu tay:** mở drawer từ `?task=` rồi Esc → focus là `H1 "Công việc"`, không còn rơi về `<body>` | `9fe7f46` |
| **R9** LOW | Đã sửa: `aria-controls={expanded ? SEARCH_LISTBOX_ID : undefined}` | `9fe7f46` |
| **R10** LOW | Đã sửa. Thêm `freshGET()` = `vi.resetModules()` + `vi.doMock(...)` + `await import("./route")`. Agent phát hiện **`vi.resetModules()` một mình là không đủ**: factory của `vi.mock` chỉ chạy một lần cho cả file nên lần nạp mới lấy lại bản mock đã cache và cờ vẫn không được gọi dù route có nạp module. Đã tự kiểm bằng hai bản tạm (đổi thứ tự test → vẫn đúng; bản route bỏ nhánh thoát sớm → đỏ đúng hai ca), file tạm đã xoá. Thêm một ca chốt "nạp đúng một lần" | `9fe7f46` |
| **R11** LOW | Đã sửa. Xuất `internalLocation(pathname, search)` từ `drive-notice.ts` dùng lại `isSafeInternalPath`; `cleanedLocation` nay gọi nó (hành vi không đổi, test cũ giữ nguyên); `useTaskParam` dùng `internalLocation`. +4 test | `9fe7f46` |
| **R12** LOW | Đã sửa: `window.open(url, "_blank", "noopener,noreferrer")` cho tường minh và tường minh (`noreferrer` vốn đã kéo theo `noopener`). Vòng review lại chỉ ra lý lẽ "cùng chuỗi với `create-doc-dialog.tsx`" là **sai** — chỗ kia là `rel` của thẻ `<a>`, ngăn cách bằng khoảng trắng, khác cú pháp `windowFeatures` của `window.open`; comment đã sửa | `9fe7f46` |
| **R13** LOW | **Bỏ qua, ghi lại:** `ApiEnvelopeError` giữ `this.name = "CreateDocRequestError"`. Chuỗi đã vào test T017 và có thể nằm trong log; `.name` không được dùng trong logic nào. Việc dọn riêng, không chặn merge | — |
| **R14** LOW | Đã sửa (chỉ JSDoc): `Modal` nay ghi rõ **điều kiện dùng** — phải mount có điều kiện đúng lúc mở, không render sẵn rồi mới hiện, vì `previous` chụp `document.activeElement` ngay lượt render đầu | `9fe7f46` |
| **R15** LOW | Đã sửa **cấu trúc**, không chỉ comment: `fallback` của `<Suspense>` nay là chính `SearchInput` (state `query` nằm ở `SearchDialog`, **ngoài** boundary) + khung chờ, nên lúc `useViewer()` suspend ô nhập có mặt và gõ được. Agent nêu một hệ quả nhỏ **chưa kiểm bằng trình duyệt**: khi body thật mount, node `<input>` bị thay nên con trỏ nhảy về cuối chuỗi đã gõ (giá trị giữ nguyên) — chỉ ở lần mở đầu phiên, chế độ `configured`. Đã ghi vào "Việc để sau" | `9fe7f46` |
| **R16** LOW | **Bỏ qua, ghi lại:** vài khẳng định rỗng / chạm nhánh phòng thủ không gọi tới được. Không xoá (vô hại) nhưng không tính là vùng phủ; vùng phủ thật thiếu là R2 / R4 — cả hai đã sửa ở trên | — |
| **R17** LOW | **Bỏ qua, ghi lại:** nhánh `FILE_NOT_DRIVE_URL_REASON` không tới được lúc chạy thật vì cả hai nguồn đã bảo đảm `url` là `null` hoặc Drive hợp lệ. Giữ làm code phòng thủ — đúng với nguyên tắc ba lớp kiểm mà security review đã khen | — |
| MEDIUM của security (rate limit / tải trọng) | **Không sửa trong T023** theo đúng khuyến nghị của chính reviewer: mục 1 đã đẩy rate limit / cache sang **T73**. Chỉ ghi thêm vào "Việc để sau" rằng T73 phải phủ cả `/api/projects` — route mới, chưa nằm trong danh sách T73 cũ | — |

Kết quả 4 lệnh sau khi sửa: **xanh cả 4**, 101 file / **3106 test** (trước bước 5: 3075, tức +31).

Nghiệm thu tay lại sau khi sửa (chế độ demo, cùng cách dựng ở mục 3 — hộp thoại đổi cấu trúc khá
nhiều nên kiểm lại chứ không tin suông): Ctrl+K mở và gõ ra kết quả đúng nhóm ✅ · Ctrl+K lúc hộp
thoại Tạo mới đang mở không dựng lớp thứ hai (R7) ✅ · Esc trả focus về nút đã mở ✅ · chọn công việc
→ `/tasks?task=t-1` + drawer ✅ · đóng drawer → focus về `<h1>Công việc</h1>`, URL sạch (R8) ✅ ·
**không một request `/api` nào** ✅.

## 6. Review lại

Vòng 1 — chạy lại đúng ba reviewer của bước 4 trên `git diff fbbe9f3..HEAD` (diff của bước 5).

**Cả ba đều kết luận: không còn CRITICAL, không còn HIGH.** → qua cổng bước 6, không cần vòng 2.

Xác nhận quan trọng (các reviewer tự kiểm, không chỉ đọc lướt):
- **R1 diệt gốc thật.** Vai TypeScript rà **mọi** `queryKey:` trong repo (11 chỗ): không còn một cặp
  (khoá chung × options khác nhau) nào, kể cả ngoài T023. `API_SPACES_QUERY_KEY` tuy có hai hộp thoại
  dùng nhưng đi qua **đúng một hook** `useApiSpaces` nên cùng `queryFn` / `retry` / lớp lỗi;
  `driveFilesQueryKey` cũng chỉ dựng ở một chỗ. Hai lệnh `invalidateQueries` duy nhất của repo đều
  nhắm tiền tố `DRIVE_FILES_QUERY_KEY` và bên dùng dưới tiền tố đó vẫn đủ → **không chỗ nào khác ngầm
  dựa vào lệnh invalidate ấy**.
- **R2** — nhẩm từng mutation trên `searchQueryPlan`: đổi chỗ hai cờ → ≥ 4 ca đỏ; đổi khoá giữa hai
  nguồn → 2 ca đỏ; bỏ một nguồn → `tsc` đỏ.
- **R3 `WeakMap` không thành trạng thái dùng chung phía server.** Module *có* nằm trong graph phía
  server (import tĩnh từ `app-shell.tsx`), nhưng `searchEntries` chỉ chạy trong thân `SearchDialog`,
  mà hộp thoại mount có điều kiện với `searchOpen` khởi tạo `false` → không đường nào render lúc SSR.
  Kể cả nếu chạy cũng không rò: khoá là chính object entry (muốn đọc bản chuẩn hoá của ai thì phải đã
  có object của họ, vốn chứa sẵn bản thô), giá trị suy hoàn toàn từ field của khoá, và `WeakMap` theo
  spec **không liệt kê được**.
- **R4** — khác biệt duy nhất (field sai kiểu lúc chạy: cũ ném, mới coi là rỗng) **an toàn** với cả 11
  chỗ gọi, và đúng tinh thần "một hàng lạ không được giết cả danh sách" của bài học T022.
- **Test đổi / xoá không mất vùng phủ thật**: 4 ca của P5 bị thay đều có thứ thay thế chặt hơn.

### Phát hiện của vòng review lại và cách xử lý

| # | Mức | Vấn đề | Xử lý |
|---|---|---|---|
| **N1** | LOW — **R7 mới sửa một nửa** | `dialogOpen = createRequest !== null \|\| searchOpen` chỉ biết hai hộp thoại mà `AppShell` tự render; repo có **10** chỗ render `<Modal>`, sáu cái ở `features/` + `drive-switch.tsx` với state cục bộ. Ctrl+K lúc một trong số đó đang mở **vẫn xếp lớp hai `Modal`** — đúng nguyên triệu chứng R7. Nghiệm thu tay ở mục 5 chỉ đi đường "Tạo mới" nên không bắt được | **Đã sửa:** handler hỏi thẳng `document.querySelector('[role="dialog"]')` thay vì liệt kê tên từng hộp thoại — đúng gốc và không cần `AppShell` biết về hộp thoại của `features/`. **Nghiệm thu tay đúng ca review nêu:** `/projects/pj-web` → "Xoá dự án?" → Ctrl+K → vẫn đúng 1 `[role=dialog]` |
| **S1** | LOW (security) | Ngắt kết nối Drive xong, hộp thoại **vẫn liệt kê tên file cũ**: query tắt (`enabled: false`) nhưng `useQuery` còn trả dữ liệu từ cache tới hết `gcTime`, nên nhóm Tài liệu vừa hiện lời mời kết nối vừa liệt kê file, và Enter vẫn mở được. Vốn đã vậy từ trước, nhưng **quyết định khoá riêng của R1 làm nó hết đường tự lành** (không invalidation nào còn chạm `["search","files"]`) | **Đã sửa:** `useApiSearchResults` bỏ hẳn dữ liệu file khi `driveConnected === false` (điều kiện đặt **trong** `useMemo` để không tạo mảng mới mỗi render) |
| **N2** | LOW | `preventSubmit` (ô nhập trong `fallback` của `<Suspense>`) thiếu đúng guard mà R5 vừa thêm → Enter chốt chuỗi tiếng Việt đang soạn bị `preventDefault()`. Cùng lớp lỗi R5, ngay trong code mới | **Đã sửa:** thêm `isComposing` cho đồng nhất với `onKeyDown` của danh sách |
| **N3** | LOW | Comment R12 nói `"noopener,noreferrer"` "cùng chuỗi với `create-doc-dialog.tsx`" — **sai**: chỗ kia là `rel` của thẻ `<a>` (ngăn cách bằng khoảng trắng), đây là `windowFeatures` của `window.open` (dấu phẩy). Hành vi vẫn đúng, chỉ lý lẽ sai | **Đã sửa comment** (và sửa luôn câu chép lại trong mục 5) |
| **N4** | LOW | `docs/04-architecture.md` dòng `domain/search.ts` còn nói `matchesQuery` khai ở `ui-context` (sau R4 thì ngược lại), và không nói file nay giữ một `WeakMap` cấp module trong khi mục 3 mô tả `domain/` là "logic thuần" | **Đã sửa**, kèm ghi điều kiện ngầm **đừng sửa một `SearchEntry` tại chỗ** |
| **N5** | LOW (ghi chép) | Mục 5 nói đã ghi hai việc hoãn vào "Việc để sau" nhưng mục 7 còn trống | **Đã xử lý ở bước 7** (mục 7 liệt kê đủ) |
| **N6 · N7** | nit | `query-keys.test.ts` viết thẳng `["search","projects"]` thay vì dùng hằng; và một comment viện dẫn "bên khác gọi `{limit:100}`" — bên đó không còn tồn tại sau R1 | **Đã sửa cả hai**: dùng hằng thật, và đổi comment thành "chốt cách băm của TanStack" cho trung thực |
| LOW (layer) | | `SEARCH_QUERY_KEY_PREFIX` export mà ngoài test không ai dùng | **Đã sửa:** bốn khoá nay **dựng từ** hằng đó nên nó gánh việc thật, thay vì xoá |
| LOW (layer) | | Tạo / gắn tài liệu xong, hộp thoại có thể chưa thấy file mới trong tối đa 60 s | **Không sửa, ghi vào "Việc để sau"** — đây là cái giá đã biết và đã ghi của R1; thêm invalidate là một thay đổi hành vi nhỏ nhưng ngoài phạm vi vòng dọn này |
| S2 · S3 · "khe còn lại của R2" | INFO | `WeakMap` nhân đôi lượng nội dung dạng rõ trong heap tab; `isSafeInternalPath` không lọc tab/newline (có từ T012, không khai thác được qua `usePathname()`); bốn dòng `useQuery(plan.x)` vẫn không test nào chặn vì repo không có hạ tầng test component | **Ghi lại, không sửa** |

Kết quả 4 lệnh sau đợt dọn LOW: xem mục 7.

## 7. Final

**Tóm tắt:**

Ctrl+K (Cmd+K) mở một hộp thoại tìm kiếm cho cả workspace, kết quả nhóm theo bốn loại (Công việc ·
Dự án · Không gian · Tài liệu) và chọn thì nhảy tới chỗ tương ứng. Chế độ demo tìm trên store mẫu và
**không gửi request nào**; chế độ `configured` lấy dữ liệu thật từ `GET /api/tasks`, `/api/spaces`,
`/api/projects` (route mới) và `/api/files?limit=100`, **chỉ gọi sau khi hộp thoại mở**. Ô lọc ở
topbar giữ nguyên việc lọc trang đang mở, chỉ đổi nhãn cho khỏi lẫn với nút mới.

12 phần theo kế hoạch, cộng ba bản sửa ngoài kế hoạch sinh ra từ nghiệm thu và review. **+354 test**
(2752 → 3106). Không thêm scope Google, không đổi schema DB, không thêm biến môi trường.

Ba điều đáng ghi hơn cả, vì chúng là thứ 4 lệnh xanh **không** bắt được:

1. **Lỗi `Modal` trả focus sai** (`7486801`) — chỉ lộ ra khi mở thật bằng trình duyệt. `autoFocus`
   của ô nhập chạy trong lúc commit, **trước** mọi `useEffect`, nên `Modal` chụp "phần tử trước đó"
   lại trúng chính ô nhập, và lúc đóng thì `.focus()` gọi trên node đã rời DOM. Sửa ở `Modal` vì mọi
   hộp thoại khác cũng dính nếu sau này thêm `autoFocus`.
2. **R1 (HIGH) — chia chung `queryKey` giữa ba tính năng.** P5 kiểm rất kỹ rằng *hình dạng dữ liệu*
   hai bên giống nhau, nhưng TanStack cũng chỉ giữ **một** `queryFn`, một `retry` và một object
   `error`; ba nơi dùng ba lớp lỗi rời nhau nên mọi nhánh `instanceof` bắt chéo thành `false` — mất
   câu 401 "hết phiên", mất nhánh 403 → lời mời kết nối, và **hồi quy T022 + T018**. Đã bỏ chia cache.
3. **N1 — R7 mới sửa một nửa**, chỉ lộ ra ở vòng review lại: bản sửa đầu chỉ biết hai hộp thoại mà
   `AppShell` tự render, trong khi repo có 10 chỗ render `<Modal>`.

**Tiêu chí nghiệm thu:** 6/10 đạt, 1 đạt-một-phần, 1 chỉ bằng test, **2 chưa kiểm được** (đánh dấu ở
mục 1). Hai cái chưa kiểm đều cần **phiên Google thật trên máy người dùng**, Claude không dựng được:

- Chế độ `configured` với dữ liệu thật của bốn nhóm, và việc bốn route chỉ được gọi sau khi mở.
- Trạng thái "chưa cấp quyền Drive → nhóm Tài liệu hiện lời mời kết nối".
- Kèm theo: khối lỗi + nút Thử lại, và câu 401, cũng cần dựng được lỗi API thật.

`GET /api/projects` mới chỉ được chứng bằng unit test (lọc `userId`, 401, 503, trần 1000), **chưa
chạy trên DB dev thật** — khác với T006 / T013 / T022 vốn có kiểm trên DB.

**Tài liệu đã cập nhật:** `docs/04-architecture.md` (hai file mới trong `domain/`, bộ `search-*` +
`api-envelope.ts` của `components/layout`, `features/tasks/task-param.ts`, route `api/projects/`,
điều kiện ngầm của `WeakMap`), `docs/06-api.md` (dòng `GET /api/projects`; bên gọi client của bốn
route, việc chỉ gọi khi đã mở, khoá riêng và cái giá của nó), `docs/tasks/README.md`.
Không đổi 01 (không có biến môi trường mới), 02 (không thêm scope), 03 (không đổi schema).

**Merge vào develop:** commit `1b3806f`, 2026-12-01

**Sheet nhiệm vụ:** dòng T44 chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- **Kiểm chế độ `configured`** (việc của người dùng, cần phiên Google thật): bốn nhóm dữ liệu thật,
  bốn route chỉ gọi sau khi mở hộp thoại, lời mời kết nối khi chưa cấp Drive, mở file Drive ở tab
  mới, câu 401 và khối lỗi + nút Thử lại. Và chạy `GET /api/projects` trên DB dev.
- **T59 (nối giao diện vào API)**: ở chế độ `configured`, chọn một kết quả Công việc / Không gian /
  Dự án sẽ tới trang còn chạy store demo — công việc thì drawer không mở, không gian và dự án thì ra
  trang "không tìm thấy". Hộp thoại đã `notify` một câu giải thích trước khi điều hướng, nhưng chỉ
  T59 mới chữa thật.
- **T73** phải phủ cả `/api/projects` (route mới, chưa có trong danh sách T73 cũ). Thêm hai điều vòng
  review lại chỉ ra: vì hộp thoại nay có khoá riêng nên **không còn** cách dedup bằng chia khoá ở
  client ⇒ T73 phải giải bằng rate limit / cache **phía server**; và `/api/tasks` có thể giữ hai bản
  tới ~10 MB trong cùng một QueryClient.
- Tạo / gắn tài liệu xong, hộp thoại có thể chưa thấy file mới trong tối đa 60 s (`staleTime`). Chữa
  gọn: cho `use-create-doc-submit.ts` và `use-attach-doc.ts` invalidate thêm `SEARCH_FILES_QUERY_KEY`.
- R15: khi `<Suspense>` nhả, node `<input>` bị thay nên **con trỏ nhảy về cuối** chuỗi đã gõ và vùng
  chọn mất (chỉ lần mở đầu phiên, chế độ `configured`). Chưa kiểm bằng trình duyệt.
- `ApiEnvelopeError` còn đặt `this.name = "CreateDocRequestError"` (R13) — việc dọn riêng.
- Bốn dòng `useQuery(plan.x)` ở `use-search-data.ts` vẫn không test nào chặn nếu đổi chỗ hai nguồn,
  vì repo **không có hạ tầng test component**. Đây là lần thứ ba liên tiếp (T020, T022, T023) lỗ này
  quyết định chất lượng review — đáng cân thêm một vitest project dùng `jsdom`.
- Tìm gần đúng / bỏ dấu tiếng Việt, lịch sử tìm kiếm, tìm trong nội dung file: ngoài phạm vi, chưa làm.
