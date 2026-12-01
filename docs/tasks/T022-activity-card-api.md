# T022 · Thẻ Hoạt động lấy số liệu thật từ API

| | |
|---|---|
| Nhánh | `feat/T022-activity-card-api` |
| Tạo từ | `develop` @ `2f17e8d` |
| Trạng thái | done |
| Ngày tạo | 2026-12-01 |

Nguồn: sheet nhiệm vụ, dòng **T41** "Thẻ Hoạt động: % hoàn thành, 4 số đếm, quá hạn, biểu đồ 7 ngày" (đang `Đang làm`; UI + `domain/stats.ts` + biểu đồ Recharts đã xong từ trước, phần còn lại là nối thẻ vào dữ liệu thật).

## 1. Docs – yêu cầu

**Mục tiêu:** Ở chế độ `configured`, thẻ "Hoạt động của tôi" trên trang Tổng quan hiển thị số liệu thật của người dùng — công việc lấy từ `GET /api/tasks`, hoạt động lấy từ `GET /api/activities` — thay vì đọc store demo trong localStorage. Chế độ demo giữ nguyên hành vi cũ.

**Phạm vi:**
- Client API cho hai route sẵn có: `GET /api/tasks` (không lọc) và `GET /api/activities?limit=`, theo khuôn `features/dashboard/today-calendar-api.ts` (kiểm lại hình dạng `{ data, error }`, lớp lỗi riêng có `status` / `code`).
- Tuỳ chọn TanStack Query + bộ chọn trạng thái cho thẻ, tách khỏi React để test được (khuôn `today-calendar-query.ts` / `today-calendar-state.ts`).
- `ActivityCard`: bọc `<Suspense>` riêng (thẻ gọi `useViewer()`, trang Tổng quan không bọc sẵn); demo → store như cũ; configured → dữ liệu API; có skeleton khi tải, khối lỗi + nút Thử lại, và trạng thái 0 công việc. *(Làm rõ ở bước 5 theo R11: chế độ demo giữ nguyên **nguồn dữ liệu và số liệu**, nhưng phần trình bày có thêm hai dòng chữ — dòng chân "Dữ liệu mẫu · Chế độ demo" và dòng "Chưa có công việc nào" khi chưa có việc nào.)*
- Unit test cho client API, tuỳ chọn query và bộ chọn trạng thái.

**Ngoài phạm vi:**
- Chuyển các thẻ / trang còn lại khỏi store demo (T59 / backlog B3).
- Sửa server: route, `src/server/`, Prisma, schema — hai route đã có từ T006 / T008 và dùng nguyên trạng.
- Thêm tham số `?from=` cho `GET /api/activities` để cắt đúng cửa sổ 7 ngày (xem *Việc để sau*).
- Hiển thị dòng thời gian hoạt động dạng danh sách; ghi thêm loại `Activity` mới.
- Thêm scope Google; không có route mới nên không đụng `docs/02`.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Chế độ demo: thẻ vẽ từ store như hiện nay và **không** gửi request nào tới `/api/tasks` hoặc `/api/activities`. *Đạt theo test (`enabled: !isDemo` cho cả hai query, có ca `isDemo: true → enabled false`) và ba reviewer truy hết chuỗi lá chắn. **Chưa mở mắt ở chế độ demo** — máy đang có `.env.local` nên app chạy configured; không tháo file của người dùng.*
- [x] Chế độ configured: % hoàn thành, bốn số đếm và biểu đồ 7 ngày tính từ dữ liệu hai route. *Kiểm thật trên dev ở chế độ configured: `GET /api/tasks` và `GET /api/activities?limit=200` đều 200; thẻ hiện 0 % · 0/0 việc theo **DB**, trong khi thẻ "Công việc của tôi" ngay cạnh vẫn hiện 15 việc của store demo — chứng tỏ đã đổi đúng nguồn dữ liệu.*
- [x] Khi đang tải hiện skeleton; lỗi mà chưa có dữ liệu → khối lỗi + nút Thử lại; refetch nền lỗi mà đã có dữ liệu cũ thì giữ nguyên số đang hiện. *Đạt theo test của `activityCardViewState` (cả hai chiều). **Chưa dựng được lỗi thật trên trình duyệt** — hai route đều trả 200 trên máy dev.*
- [x] Lỗi 401 hiện câu "Phiên đăng nhập đã hết hạn…" và **không** có nút Thử lại; lỗi mạng / 5xx thì có. *Đạt theo test `activityCardErrorInfo` + `pickActivityCardError` (401 thắng kể cả khi nằm ở query thứ hai). Chưa kiểm bằng mắt.*
- [x] Người dùng chưa có công việc nào: % = 0, bốn số đếm = 0, biểu đồ đủ 7 cột giá trị 0. *Kiểm thật bằng mắt trên dev — tài khoản dev chưa có công việc nào trong DB nên đây đúng là ca cần kiểm: thẻ hiện 0 % · 0/0 việc · "Chưa có công việc nào" · bốn ô 0 · 7 cột (T4…Nay) giá trị 0, layout không vỡ.*
- [x] Phản hồi sai hình dạng bị coi là lỗi, thẻ không render dữ liệu rác. *Đạt theo test (hơn 30 ca sai hình dạng cho hai route), kèm câu lỗi riêng cho ca 200-sai-hình-dạng (R2).*
- [x] Bốn lệnh `typecheck` / `lint` / `test` / `build` xanh; có unit test mới cho client API, tuỳ chọn query và bộ chọn trạng thái. *`verifier` chạy lần cuối: **91 file / 2752 test**, cả bốn xanh (+135 test so với `develop`).*
- [x] `prisma/`, `src/server/`, `src/app/api/` không có thay đổi nào trong diff. *Hai reviewer kiểm bằng `git diff develop...HEAD --name-only`, rỗng ở cả ba thư mục.*

**Tài liệu bị ảnh hưởng:** 04 kiến trúc (thẻ Tổng quan đầu tiên đọc dữ liệu nghiệp vụ thật qua API, không còn chỉ store demo) · 06 API (ghi nhận hai route nay có bên gọi ở client). Không đụng 01, 02, 03.

## 2. Kế hoạch từng phần

Lập bởi agent `Plan` (repo không có agent `planner`; `Plan` là agent kiến trúc tương đương). Khuôn bắt buộc: bộ file `today-calendar-*` của T020.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Client API hai route: lớp lỗi `ActivityCardRequestError` (`status`, `code`), `fetchTasks(signal)`, `fetchActivities({ limit }, signal)`, `activitiesUrl`, `shouldRetryActivityCard` (server đã trả lời → không thử lại; lỗi mạng tối đa 1 lần). Kiểm hình dạng bằng `z.array(taskSchema)` / `z.array(activitySchema)` trên `body.data` — **`data` là mảng trực tiếp**, không bọc thêm key như `/api/calendar/today` | mới `src/features/dashboard/activity-card-api.ts` | `feature-builder` | mới `activity-card-api.test.ts`: 200 đúng hình dạng (URL, `Accept`, `signal`), `data: []` → `[]`, bảng `it.each` các kiểu sai hình dạng (body không phải object, `data` null / là object, phần tử null / thiếu `status` / `type` lạ / `linkedFileIds` sai kiểu, một phần tử sai giữa nhiều phần tử đúng), JSON hỏng, 400 / 401 / 500 / 503 giữ `status` + `message`, body lỗi không phải JSON → câu mặc định, `code` sai kiểu bị bỏ, huỷ giữa chừng → ném lại `signal.reason`, `activitiesUrl` encode `limit`, `shouldRetryActivityCard` |
| P2 | Tuỳ chọn TanStack Query: `ACTIVITY_CARD_STALE_TIME_MS`, khoá `["api-tasks"]` / `["api-activities", { limit }]`, `ACTIVITY_CARD_ACTIVITY_LIMIT = ACTIVITY_LIST_MAX` (200), `tasksQueryOptions({ isDemo })` và `activitiesQueryOptions({ isDemo, limit })` — cả hai `enabled: !isDemo`, `retry: shouldRetryActivityCard`. Khoá **không** chứa ngày (hai route trả toàn bộ dữ liệu, `today` chỉ dùng lúc tính ở client) | mới `src/features/dashboard/activity-card-query.ts` | `feature-builder` | mới `activity-card-query.test.ts`: demo → `enabled === false` cho **cả hai**, configured → `true`, khoá đúng tiền tố + `{ limit }`, đổi `limit` → khoá khác, khoá không chứa ngày, `staleTime` / `retry` đúng, `queryFn` gọi đúng URL và truyền `signal`, `ACTIVITY_CARD_ACTIVITY_LIMIT === ACTIVITY_LIST_MAX` |
| P3 | Bộ chọn trạng thái thuần: `ActivityCardViewState = "demo" \| "loading" \| "error" \| "ready"`; `activityCardViewState` theo thứ tự demo → lỗi khi **chưa đủ** dữ liệu (`hasData` là **AND** của hai query) → đang tải → `ready`; `pickActivityCardError` **ưu tiên lỗi 401** rồi mới tới lỗi của tasks; `activityCardErrorInfo` chép ba câu + quy tắc `canRetry` của `today-calendar-state.ts`. Thêm `activityWindowComplete(activities, limit, windowStartISO)` cho cảnh báo trần 200 (quyết định Q3) | mới `src/features/dashboard/activity-card-state.ts` | `feature-builder` | mới `activity-card-state.test.ts`: demo thắng mọi trạng thái; một query lỗi khi chưa có dữ liệu → `error` (cả hai chiều); **cả hai đã có dữ liệu + refetch nền lỗi → `ready`**; một `pending` → `loading`; cả hai `success` kể cả rỗng → `ready`; `pickActivityCardError` chọn 401 dù nó ở query thứ hai; `activityCardErrorInfo` cho 401 / 4xx khác / 5xx / lỗi mạng / message rỗng; `activityWindowComplete` đủ / thiếu / chưa chạm trần |
| P4 | Khung chờ + khối lỗi (chỉ phần thân, khung `card` do thẻ giữ), theo khuôn `today-calendar-states.tsx`. Skeleton cao xấp xỉ thân thật (dòng %, thanh tiến trình, lưới 2×2, khối biểu đồ `h-36`) để không nhảy layout; `role="status"`. `ActivityCardError` dùng `activityCardErrorInfo`, nút "Thử lại" `disabled={retrying}`, ẩn khi `canRetry` false, `role="alert"` | mới `src/features/dashboard/activity-card-states.tsx` | `feature-builder` | không (`.tsx` không nằm trong `include` của vitest; logic đã phủ ở P3) |
| P5 | Hook `useActivityCard()`: `useViewer()` → `isDemo`; hai `useQuery` từ P2; gom bằng `activityCardViewState` + `pickActivityCardError`; `retry()` refetch **cả hai**; `retrying = tasks.isFetching \|\| activities.isFetching`; trả `tasks: Task[]`, `activities: Activity[]` (`?? []`) để thẻ tự gọi `summarizeTasks` / `completionsByDay` | mới `src/features/dashboard/use-activity-card.ts` | `feature-builder` | không (hook React; logic thuần ở P2 / P3, như `use-today-calendar.ts`) |
| P6 | Viết lại `ActivityCard`: khung `<section>` giữ nguyên lớp CSS (thêm `flex flex-col`) + `<h2>` + `<Suspense fallback={<ActivityCardSkeleton />}>`. Thân rẽ nhánh: demo → component riêng gọi `useWorkspace()` (hành vi cũ, thêm dòng chân "Dữ liệu mẫu"), configured → component gọi `useActivityCard()`. Tách phần trình bày thành `ActivityBody({ summary, history, windowComplete })` dùng chung; thêm dòng mờ "Chưa có công việc nào" khi `total === 0` và chú thích trần 200. `useWorkspace()` **chỉ** gọi ở nhánh demo | sửa `src/features/dashboard/activity-card.tsx` | `feature-builder` | không (component) — kiểm tay theo tiêu chí nghiệm thu |
| P7 | Tài liệu: `docs/04-architecture.md` (bộ file mới của `features/dashboard`), `docs/06-api.md` (ghi bên gọi client cho `GET /api/tasks` + `GET /api/activities`, sửa dòng "Giao diện vẫn dùng store demo; nối vào API ở T59" và mục *Giai đoạn 2* đang nói "còn lại … nối card Hoạt động vào API (T41)") | sửa `docs/04-architecture.md`, `docs/06-api.md` | tự làm | không |

Thứ tự: P1 → (P2 ∥ P3) → (P4 ∥ P5) → P6 → P7.

**Quyết định thiết kế** (planner nêu 5 câu hỏi, chốt như sau):

- Q1 tên lớp lỗi → `ActivityCardRequestError` riêng cho thẻ, không mượn `ApiRequestError` của `features/docs` (tránh phụ thuộc chéo feature chỉ vì một lớp lỗi).
- Q2 kiểm hình dạng → dùng `taskSchema` / `activitySchema` có sẵn trong `domain/validation.ts` (đúng vai trò của file đó, ít code hơn guard thủ công). Đã đối chiếu: hai schema khớp đúng kiểu `Task` / `Activity` mà route trả về.
- Q3 trần 200 hoạt động → phương án (b): hàm thuần `activityWindowComplete` có test, thiếu thì hiện chú thích mờ "Chỉ tính 200 hoạt động gần nhất" dưới biểu đồ. Không im lặng đếm thiếu, cũng không đụng server.
- Q4 trạng thái 0 công việc → không thêm state `empty`; vẫn vẽ thẻ (0 % / 4 số 0 / 7 cột 0) kèm dòng mờ "Chưa có công việc nào".
- Q5 vị trí khoá query → để trong `activity-card-query.ts`; chuyển sang `components/layout/query-keys.ts` khi T59 có bên thứ hai cần invalidate.

Rủi ro / phụ thuộc:
- **Trần `limit = 200`**: `/api/activities` trả mọi loại hoạt động mới-nhất-trước nhưng biểu đồ chỉ đếm `task_done`, nên người dùng nhiều hoạt động có thể bị đếm thiếu ở các ngày đầu cửa sổ. Xử lý theo Q3; cách đúng hẳn là thêm `?from=` cho route — ngoài phạm vi, để lại cho T59.
- **`hasData` phải là AND của hai query**: nếu OR, activities lỗi ngay lần đầu sẽ vẽ biểu đồ rỗng như thể là dữ liệu thật.
- **Ưu tiên 401 khi chọn lỗi hiển thị**: lấy "lỗi của tasks trước" một cách máy móc sẽ làm trường hợp tasks lỗi mạng + activities 401 hiện nút Thử lại, vi phạm tiêu chí nghiệm thu.
- **`useViewer()` cần `<Suspense>`**: trang Tổng quan render `<ActivityCard />` trần trong grid; quên bọc thì cả grid biến mất lúc tải.
- **Chế độ demo**: hai lớp chặn — `enabled: !isDemo` (có test) và nhánh demo là component riêng không gọi hook query.
- **Recharts**: `vitest.config.ts` chỉ include `src/**/*.test.ts` ở `environment: node`, cả repo không có test component — rủi ro thật là vô tình đặt tên `.test.tsx` (sẽ không chạy mà tưởng xanh). Giữ nguyên cấu hình, không thêm jsdom.
- **Múi giờ**: `completionsByDay` quy `createdAt` (ISO UTC) về ngày địa phương, `today` cũng từ giờ máy — nhất quán, không cần `?tz=`.
- **Nhảy layout**: thẻ nằm trong grid `items-stretch`; skeleton và khối lỗi phải giữ chiều cao gần thẻ thật.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-01) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 client API | `5901c03` | 66 (`activity-card-api.test.ts`) | ✅ | ✅ | ✅ | ✅ |
| P2 query options | `f4d529c` | 17 (`activity-card-query.test.ts`) | ✅ | ✅ | ✅ | ✅ |
| P3 bộ chọn trạng thái | `09a5374` | 43 (`activity-card-state.test.ts`) | ✅ | ✅ | ✅ | ✅ |
| P4 khung chờ / khối lỗi | `1137aff` | — (`.tsx`, vitest không include) | ✅ | ✅ | ✅ | ✅ |
| P5 hook | `777bf5c` | — (hook React; logic ở P2 / P3) | ✅ | ✅ | ✅ | ✅ |
| P6 nối thẻ | `673d9fe` | — (component) | ✅ | ✅ | ✅ | ✅ |
| P7 tài liệu | (commit này) | — | ✅ | ✅ | ✅ | ✅ |

Ghi chú cách kiểm: P1 chạy đủ bốn lệnh ngay sau khi làm xong. P2 và P3 chạy song song nên mỗi bên chỉ chạy `typecheck` + test của chính mình, rồi `verifier` chạy đủ bốn lệnh một lần cho cả P1–P3 (**xanh, 90 file / 2743 test**). P4 và P5 cũng chạy song song (typecheck + eslint từng file, hai phần này không thêm test). P6 chạy lại đủ bốn lệnh (**xanh, 2743 test**). Tổng test mới: **126** (2617 → 2743).

Thực hiện bởi agent `feature-builder` (mỗi phần một lượt), P7 tự làm.

## 4. Review code

Reviewer đã chạy trên `git diff develop...HEAD`: `layer-reviewer`; vai *typescript-reviewer* và *security-reviewer* chạy bằng `general-purpose` kèm brief tương ứng (repo chưa có hai agent chuyên trách — giống T020 / T021). Không có phát hiện CRITICAL hay HIGH. Đã gộp trùng (3 reviewer cùng nêu trần `limit` và ca phản hồi 200 sai hình dạng) và tự tái hiện lại các phát hiện đáng ngờ bằng cách đọc code.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `activity-card-state.ts:90` | `activityWindowComplete` coi `length < limit` là "chưa chạm trần". Nhưng `src/server/activities.ts:26` lọc bản ghi `type` lạ **sau** `take: limit` (đã đọc lại, đúng; `docs/06-api.md` cũng ghi "có thể trả ít hơn `limit`"), nên danh sách ngắn hơn 200 vẫn có thể đã bị cắt → chú thích cảnh báo tắt đúng lúc cần | typescript + security |
| R2 | MEDIUM | `activity-card-api.ts:73` + `activity-card-state.ts:65-68` | Phản hồi **200 nhưng sai hình dạng** sinh lỗi `status: 200`, không lọt nhánh 4xx nên hiện câu "Có thể máy chủ đang bận hoặc mạng chập chờn" — sai bản chất. `MALFORMED_MESSAGE` thành chuỗi chết, không bao giờ hiện | typescript + security |
| R3 | MEDIUM | `activity-card-api.ts:44-48` + `domain/validation.ts:34-38` | `taskSchema.title` dùng `name` = `.trim().min(1).max(200)`, trong khi `Task.title` ở Postgres là `String` không giới hạn (đã đối chiếu `prisma/schema.prisma:141`). Một hàng dữ liệu không đi qua `createTaskInputSchema` (seed, import, sửa tay) làm **cả thẻ** kẹt ở khối lỗi. Kèm theo: `.trim()` khiến "kiểm hình dạng" âm thầm sửa dữ liệu | typescript |
| R4 | MEDIUM | `activity-card.tsx:42` vs `activity-card-query.test.ts` | `ActivityCardBody` rẽ nhánh component **trước** khi gọi hook, nên ở demo `useActivityCard` không mount và `enabled: !isDemo` không còn quyết định gì. Xoá `isDemo ?` thì toàn bộ 126 test vẫn xanh trong khi demo bắt đầu gọi API — tiêu chí nghiệm thu số 1 không có lá chắn test nào | typescript |
| R5 | MEDIUM | `activity-card.tsx:19-21, 67-68` | Không có test khoá `addDays(today, -(HISTORY_DAYS-1))` khớp ngày đầu của `completionsByDay(..., HISTORY_DAYS)`. Cả hai đều là hàm thuần, test được | typescript |
| R6 | LOW | `activity-card.tsx:21` | `HISTORY_DAYS = 7` khai lại trong feature vì `domain/stats.ts` chỉ có tham số mặc định `days = 7` → hai nguồn sự thật | layer |
| R7 | LOW | `activity-card.tsx:129` | Câu chú thích in hằng `ACTIVITY_CARD_ACTIVITY_LIMIT` trong khi phép tính dùng `limit` từ hook → sẽ nói sai số nếu hai bên lệch | typescript |
| R8 | LOW | `activity-card-states.tsx` (`ActivityCardSkeleton`) | Thiếu `flex-1` ở gốc trong khi `ActivityCardError` có, nên thẻ thấp hơn một chút lúc Suspense fallback | typescript |
| R9 | LOW | `activity-card-state.test.ts:58-63`, `activity-card-query.test.ts:34,74` | Test tautology: một ca `it.each` trùng khít ca ngay trên và nhãn hứa kiểm "danh sách rỗng" trong khi hàm không nhận danh sách; hai assertion so hằng với chính định nghĩa của nó | typescript |
| R10 | LOW | `activity-card-state.test.ts:139-193` | Thiếu ca biên múi giờ cho `activityWindowComplete`: dữ liệu thật là ISO UTC, helper test lại dựng 12:00 giờ địa phương nên không khoá được ca `…T18:00:00Z` rơi sang ngày khác ở UTC+7 | typescript |
| R11 | MEDIUM | `activity-card.tsx` (`DemoActivity`, `ActivityBody`) | Chế độ demo đổi giao diện (thêm dòng chân "Dữ liệu mẫu · Chưa nối dữ liệu thật" và dòng "Chưa có công việc nào"), trong khi mục 1 viết "demo giữ nguyên hành vi cũ" — cần chốt giữ hay bỏ, và sửa mục 1 cho khớp | layer |
| R12 | LOW | `activity-card-state.ts:34-35` | Thứ tự `error` trước `loading`: tasks lỗi còn activities đang pending → khối lỗi hiện nút "Đang thử lại…" đang quay dù người dùng chưa bấm gì | typescript |
| R13 | LOW | `activity-card.tsx:44-47` | Phiên hỏng → `useViewer()` trả `SIGNED_OUT` với `isDemo: false`, thẻ bắn 2 request chắc chắn 401 song song với `SessionGuard` đang chuyển về `/login`. Thẻ Lịch thoát được nhờ cổng thứ hai `calendarConnected`; thẻ này không có | security |
| R14 | LOW | `activity-card-api.ts:69` | `fetch` chỉ có `signal` của TanStack, **không có hạn chờ tuyệt đối**: kết nối treo thì thẻ nằm mãi ở khung chờ. Repo đã có khuôn `AbortSignal.timeout` ở `create-doc-api.ts` | security |
| R15 | LOW | `activity-card-api.ts:82` | Gọi `GET /api/tasks` không lọc → tối đa 2000 `Task` đầy đủ (kèm `description` tới 5000 ký tự) chỉ để tính 6 con số | typescript + security |

Ngoài bảng, ba reviewer cùng xác nhận đã soi và **sạch**: ranh giới lớp và quy tắc import; chế độ demo chặn hai tầng; `<Suspense>` đặt đúng; thứ tự hook và không có early return trước hook; `retry` không gây vòng lặp refetch (là hàm module-level); `AbortSignal` xuyên suốt tới `fetch`, phân biệt đúng "JSON hỏng" với "bị huỷ"; không `console.*`, không secret, không `process.env`; không có chuỗi nào từ API chảy vào `style` / `href` / `dangerouslySetInnerHTML` (thẻ chỉ render số đếm, `task.title` và `activity.message` không bao giờ ra màn hình); thông điệp lỗi server đều là hằng cố định nên không lộ thông tin nội bộ; 401 không có vòng lặp thử lại; cửa sổ `today - 6` khớp `days = 7`; `pickActivityCardError` đúng cả khi 401 nằm ở query thứ hai; kiểu `data` không bị mất qua `useQuery`; ca "chưa có công việc nào" không NaN; diff không đụng `prisma/`, `src/server/`, `src/app/api/`.

## 5. Fix bug

Không có CRITICAL / HIGH. Sửa toàn bộ MEDIUM trừ R1 (cách sửa đúng nằm ở server, ngoài phạm vi), kèm các LOW nhỏ và trong phạm vi. Tất cả trong một commit, do `feature-builder` làm.

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 trần `limit` vs bộ lọc sau `take` | **bỏ qua: cần đổi server.** Chỉ chắc chắn được khi server có `?from=` hoặc cờ `hasMore`; đã ghi "Hạn chế đã biết" vào JSDoc `activityWindowComplete`, logic không đổi | `21841df` |
| R2 phản hồi 200 sai hình dạng | **đã sửa**: thêm nhánh `status < 400` trong `activityCardErrorInfo` → câu riêng "Dữ liệu trả về không đúng định dạng…", giữ `canRetry: true` vì mạng đứt giữa lúc đọc body cũng rơi vào nhánh này. +3 test | `21841df` |
| R3 `taskSchema.title` chặt hơn DB | **đã sửa**: `taskReadSchema = taskSchema.extend({ title: z.string() })` cho đường **đọc**; schema gốc vẫn là schema ghi. Hết cả việc `.trim()` âm thầm sửa dữ liệu. +4 test, −1 (ca "title rỗng → sai hình dạng" không còn đúng vì DB cho phép). Đã kiểm `activitySchema`: không có trường nào chặt hơn DB | `21841df` |
| R4 `enabled: !isDemo` là code chết | **đã sửa**: `ActivityCardBody` gọi `useActivityCard()` vô điều kiện rồi rẽ theo `state` (khuôn `TodayCalendarBody`), bỏ `ApiActivity`. `enabled` nay là lá chắn thật và 4 test `enabled` có nghĩa; `useWorkspace()` vẫn chỉ ở `DemoActivity` | `21841df` |
| R5 thiếu test khoá cửa sổ ↔ số ngày | **đã sửa**: thêm `src/domain/stats.test.ts` với đúng một bất biến (`history[0].date === addDays(today, -(COMPLETION_HISTORY_DAYS - 1))`) | `21841df` |
| R6 hằng số ngày hai nguồn | **đã sửa**: `domain/stats.ts` export `COMPLETION_HISTORY_DAYS = 7` và dùng làm mặc định; thẻ import thay cho hằng cục bộ | `21841df` |
| R7 chú thích in hằng thay vì `limit` | **đã sửa**: gộp hai prop thành `truncatedAtLimit: number \| null` (`null` = cửa sổ đủ, số = trần đã cắt và in đúng số đó), tránh tổ hợp prop vô nghĩa ở nhánh demo | `21841df` |
| R8 skeleton thiếu `flex-1` | **đã sửa** | `21841df` |
| R9 test tautology | **đã sửa**: bỏ ca `it.each` trùng khít và ba assertion so hằng với chính định nghĩa của nó; giữ các dòng ghim giá trị thật (`200`, `60_000`) | `21841df` |
| R10 thiếu ca biên múi giờ | **đã sửa**: thêm ca mốc `…T18:00:00.000Z`, ngày kỳ vọng tính bằng `toISODate` nên không phụ thuộc múi giờ máy chạy | `21841df` |
| R11 demo đổi giao diện | **đã sửa một phần**: dòng chân đổi thành "Dữ liệu mẫu · Chế độ demo" (câu cũ dễ hiểu nhầm là lỗi kết nối). Giữ dòng "Chưa có công việc nào" ở cả hai chế độ và **sửa mục 1 cho khớp**: demo giữ nguyên *nguồn dữ liệu và số liệu*, phần trình bày có thêm hai dòng chữ | `21841df` |
| R12 nút "Đang thử lại…" quay khi chưa bấm | **bỏ qua: để sau.** Thuần thẩm mỹ, chỉ xảy ra trong lúc query thứ hai chưa settle | — |
| R13 phiên hỏng vẫn bắn 2 request | **bỏ qua: để sau (T59).** `SessionGuard` vẫn chuyển về `/login`; chặn đúng cần cổng thứ hai kiểu `calendarConnected` mà thẻ này không có | — |
| R14 chưa có hạn chờ tuyệt đối | **bỏ qua: để sau (T73).** Giống `today-calendar-api.ts`; T73 đã gom việc rate limit / cache / hạn chờ cho các route đọc | — |
| R15 over-fetch `/api/tasks` | **bỏ qua: để sau (T59).** Cần endpoint tổng hợp hoặc lọc phía server | — |

Thay đổi test: **+9 / −2 (net +7)**. Kết quả 4 lệnh sau khi sửa: `typecheck` ✅ · `lint` ✅ · `test` ✅ **91 file / 2750 test** · `build` ✅.

## 6. Review lại

Vòng 1: chạy lại đúng ba reviewer của bước 4 trên diff bước sửa (`git diff cfe9c63..HEAD`).

**Không còn CRITICAL / HIGH / MEDIUM.** Cả ba xác nhận từng phát hiện đã sửa là **đúng và không hồi quy**:

- R4 — `useActivityCard()` nay mount ở mọi chế độ, `enabled: !isDemo` là lá chắn thật; phép thử "xoá một dòng" làm test đỏ. `QueryProvider` bọc vô điều kiện nên nhánh demo không thể ném "No QueryClient set". `useWorkspace()` vẫn chỉ ở `DemoActivity`.
- R3 — `taskReadSchema` cho output trùng khít `Task`; `.extend` của Zod bất biến nên `taskSchema` gốc không đổi; mọi ràng buộc khác (enum, `dueDate`, strip key lạ) giữ nguyên. Đã truy: `title` đúng là **trường duy nhất** mà client kiểm chặt hơn DB (`domain/task-record.ts` chuẩn hoá hết các trường còn lại). `title` không render ở đâu nên nới lỏng không mở đường XSS; chuỗi dài không gây DoS mới vì `response.json()` đã nạp body **trước** khi schema chạy.
- R2 — thứ tự nhánh đúng, 5xx giữ nguyên hành vi cũ, câu mới là hằng tĩnh nên không lộ thông tin nội bộ; không tạo vòng thử lại (`shouldRetryActivityCard` vẫn chặn mọi `ActivityCardRequestError`, `refetchOnWindowFocus: false`).
- R5/R6/R7/R8/R9/R10 — đạt. Test chạy thử với `TZ` = UTC / Asia/Bangkok / Pacific/Kiritimati / America/Los_Angeles / Pacific/Niue đều xanh, không flake.

Phát hiện mới, **toàn bộ LOW** (F5 trùng phát hiện của `layer-reviewer`):

| # | Mức | File | Vấn đề | Xử lý |
|---|---|---|---|---|
| F1 | LOW | `domain/stats.test.ts`, `activity-card.tsx` | Test R5 chỉ khoá một phía: công thức `windowStart` ở thẻ vẫn là bản chép thứ hai, sửa thành `-COMPLETION_HISTORY_DAYS` thì test vẫn xanh. Giá trị kỳ vọng lại chính là biểu thức của cài đặt | **đã sửa**: export `completionWindowStart(today, days)` từ `domain/stats.ts`, thẻ gọi hàm đó thay vì chép phép tính; test ghim ngày viết cứng (`2026-11-25`) và thêm ca `days = 14`. +2 test |
| F2 | LOW | `activity-card.tsx` | `COMPLETION_HISTORY_DAYS` mới gom ở phần logic; chữ hiển thị vẫn viết cứng "7 ngày qua" ở `<h3>` và `aria-label` → đổi hằng thành 14 thì biểu đồ 14 cột mà nhãn vẫn nói 7 | **đã sửa**: cả hai chỗ in từ hằng |
| F3 | LOW | `activity-card-state.test.ts` | Ca biên múi giờ không flake, nhưng vì kỳ vọng tính bằng chính `toISODate` nên chỉ phân biệt được đúng/sai ở vùng offset ≥ +6; trên CI (UTC) nó vô hiệu | **bỏ qua: để sau.** Sửa đúng cần ghim `TZ` trong `vitest.config.ts`, ảnh hưởng toàn bộ suite — không làm ở cuối vòng review |
| F4 | LOW | `activity-card-api.ts` | Chú thích gọi sai tên hằng: `taskSchema.title` bị chặn bởi `SPACE_NAME_MAX` (schema `name` dùng chung), không phải `TASK_TITLE_MAX`; hai hằng tình cờ cùng bằng 200 | **đã sửa**: chú thích gọi đúng tên |
| F5 | LOW | `docs/04-architecture.md` | Dòng kiến trúc viết ở P7 vẫn ghi "kiểm hình dạng bằng taskSchema / activitySchema", lệch sau khi R3 đưa `taskReadSchema` vào | **đã sửa**: ghi rõ `taskReadSchema` và lý do |

Nit đã sửa kèm: mục 5 ghi "5 test `enabled`", thực tế là **4** (demo / configured × 2 query).

Bốn lệnh sau vòng sửa LOW: `typecheck` ✅ · `lint` ✅ · test `src/domain` + `src/features/dashboard` ✅ (25 file / 1079 test). Bộ đầy đủ chạy lại ở bước 7.

## 7. Final

**Tóm tắt:** Thẻ "Hoạt động của tôi" ở trang Tổng quan trước đây đọc store demo trong localStorage ở mọi chế độ. Nay ở chế độ `configured` nó lấy số liệu thật: công việc từ `GET /api/tasks` (không lọc) và hoạt động từ `GET /api/activities?limit=200`, rồi vẫn dùng `summarizeTasks` / `completionsByDay` sẵn có để tính % hoàn thành, bốn số đếm và biểu đồ 7 ngày. Chế độ demo giữ nguyên nguồn dữ liệu và số liệu, chỉ thêm dòng chân "Dữ liệu mẫu · Chế độ demo". Thẻ có khung chờ, khối lỗi kèm nút Thử lại (ẩn khi thử lại vô ích, ví dụ 401), dòng "Chưa có công việc nào" và chú thích khi trần 200 hoạt động có thể đã cắt mất đầu cửa sổ 7 ngày.

Không thêm route, không thêm scope Google, không đụng `prisma/`, `src/server/`, `src/app/api/`. Sáu file mới trong `src/features/dashboard/` theo đúng khuôn `today-calendar-*` của T020, cộng `completionWindowStart` + `COMPLETION_HISTORY_DAYS` xuất từ `domain/stats.ts` để thẻ không chép lại phép tính cửa sổ.

Review hai vòng (layer + typescript + security; hai vai sau chạy bằng `general-purpose` vì repo chưa có agent chuyên trách) bắt được ba vấn đề thật trong code mới: `enabled: !isDemo` đã thành code chết nên tiêu chí "demo không gọi API" không còn lá chắn nào (cấu trúc rẽ nhánh component trước khi gọi hook); `taskSchema` dùng cho đường **đọc** chặt hơn cột `Task.title` của Postgres nên một hàng dữ liệu lạ đủ làm cả thẻ kẹt ở khối lỗi; và phản hồi 200-nhưng-sai-hình-dạng bị trình bày nhầm là "máy chủ đang bận" kèm nút Thử lại vô ích. Cả ba đã sửa.

**Tiêu chí nghiệm thu:** 8/8 đạt (đánh dấu ở mục 1, kèm ghi rõ cái nào kiểm bằng mắt và cái nào chỉ có test).

**Tài liệu đã cập nhật:** `docs/04-architecture.md` (bộ file `activity-card-*`, thẻ Tổng quan đầu tiên đọc dữ liệu nghiệp vụ thật qua API, đường đọc dùng `taskReadSchema`), `docs/06-api.md` (bên gọi client của hai route và hạn chế trần `limit` 200 so với cửa sổ 7 ngày), `docs/tasks/README.md`.

**Merge vào develop:** commit `da6648e`, 2026-12-01

**Sheet nhiệm vụ:** dòng T41 chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- **R1 / F3 đã ghi nhận trong code và tài liệu:** `activityWindowComplete` dựa vào `length < limit`, nhưng server lọc bản ghi `type` lạ **sau** `take: limit` nên một lượt đã chạm trần vẫn có thể trả ít hơn 200 → cảnh báo có thể bị bỏ sót. Sửa đúng cần `?from=` hoặc cờ `hasMore` ở `GET /api/activities`.
- Ca biên múi giờ của `activityWindowComplete` chỉ phân biệt được đúng/sai ở vùng offset ≥ +6; muốn chắc phải ghim `TZ` trong `vitest.config.ts` (ảnh hưởng toàn bộ suite).
- Phiên hỏng → `useViewer()` trả `isDemo: false` nên thẻ vẫn bắn 2 request chắc chắn 401 song song với `SessionGuard` đang chuyển về `/login` (T59).
- `fetch` chưa có hạn chờ tuyệt đối, chỉ có `signal` của TanStack (T73, cùng chỗ với rate limit / cache).
- `GET /api/tasks` gọi không lọc → tối đa 2000 công việc đầy đủ chỉ để tính sáu con số; nên có endpoint tổng hợp hoặc lọc phía server (T59).
- Khối lỗi hiện nút "Đang thử lại…" đang quay khi query thứ hai chưa settle dù người dùng chưa bấm (thuần thẩm mỹ).
- **Chưa kiểm bằng mắt:** chế độ demo (máy có `.env.local`), khung chờ, khối lỗi và câu 401 — hai route đều trả 200 trên máy dev nên không dựng được lỗi thật.
