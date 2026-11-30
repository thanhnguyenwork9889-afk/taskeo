# T020 · Thẻ Lịch làm việc hôm nay lấy từ Google Calendar (scope calendar.readonly)

| | |
|---|---|
| Nhánh | `feat/T020-calendar-today` |
| Tạo từ | `develop` @ `87d443a` |
| Trạng thái | 5-fix |
| Ngày tạo | 2026-11-30 |

Nguồn: sheet nhiệm vụ, dòng **T37** "Thêm scope calendar.readonly + thẻ Lịch làm việc hôm nay" (đã ở `Đang làm` từ trước, giữ nguyên).

## 1. Docs – yêu cầu

**Mục tiêu:** Thẻ "Lịch làm việc hôm nay" ở trang Tổng quan hiện sự kiện thật trong ngày từ Google
Calendar của người dùng, thay `SAMPLE_EVENTS`. Quyền `calendar.readonly` xin thêm theo từng bước
(incremental authorization) giống cách Drive làm ở T010, và người dùng bật quyền ngay trong thẻ.

**Phạm vi:**
- Server: `connectGoogleCalendar` (server action) xin thêm `GOOGLE_SCOPES.calendarRead` qua
  `buildIncrementalAuthorizationParams`, `login_hint` theo email phiên, `redirectTo` chỉ nhận
  đường dẫn nội bộ — cùng khuôn `connectGoogleDrive`.
- Server: `getViewer()` trả thêm `calendarConnected` (chỉ boolean, chuỗi scope không ra client).
- Server: đọc sự kiện hôm nay của lịch `primary` qua Calendar API `events.list`
  (`singleEvents`, `orderBy: startTime`, `fields` gọn), kiểm scope trước khi nạp `googleapis`,
  hạn tổng 10 s có huỷ request, lỗi phân loại + log một dòng an toàn — cùng khuôn
  `drive-storage.ts` / `drive-provision.ts`.
- API: `GET /api/calendar/today` → 200 `{ events: CalendarEvent[] }` | 401 | 403
  `error.code = "calendar_not_connected"` | 502 (Google lỗi / quá hạn) | 503 (demo / cấu hình thiếu).
- Domain: hàm thuần đổi sự kiện Google → `CalendarEvent` (giờ `HH:mm` theo múi giờ **thiết bị người
  dùng**, client gửi qua `?tz=` — xem quyết định (c) ở mục 2; sự kiện cả ngày, phụ đề, màu, bỏ sự
  kiện đã huỷ, giới hạn số lượng).
- Client: thẻ `TodayCalendar` ở chế độ configured dùng dữ liệu thật qua TanStack Query với các
  trạng thái mời kết nối / đang tải / lỗi + Thử lại / rỗng / danh sách; chế độ demo giữ
  `SAMPLE_EVENTS` và **không** gọi API.
- Lời mời kết nối Calendar nằm trong thẻ (quyết định của người dùng 2026-11-30, phương án 1):
  sidebar không đổi; ngắt kết nối vẫn qua công tắc Google Drive hiện có, hộp xác nhận của nó đã
  nói rõ là thu hồi mọi quyền Google.

**Ngoài phạm vi:**
- Trang `/calendar` (xem theo tuần / tháng) và `calendar-view.tsx` — dòng T38, vẫn dùng `SAMPLE_EVENTS`.
- Scope `calendar.events`, tạo / đẩy sự kiện từ công việc — dòng T39.
- Công tắc Calendar riêng ở sidebar hay gộp khối "Google" (hai phương án còn lại, để sau nếu cần).
- Chọn nhiều lịch / lịch phụ: chỉ đọc lịch `primary`.
- Rate limit, cache phía server, `Cache-Control` (T73); test component bằng jsdom.
- Thêm scope vào OAuth consent screen trên Google Cloud Console (việc người dùng tự làm, ghi trong 02).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [ ] `connectGoogleCalendar` gửi scope gộp `openid email profile …/calendar.readonly` kèm
      `access_type=offline`, `prompt=consent`, `include_granted_scopes=true` (test đơn vị).
- [ ] Chưa cấp `calendar.readonly` → `GET /api/calendar/today` trả 403 với
      `error.code = "calendar_not_connected"` và không gọi Google (test route).
- [ ] Chế độ demo / cấu hình thiếu → 503; đã cấu hình mà chưa đăng nhập → 401 (test route).
- [ ] Google lỗi hoặc quá hạn tổng 10 s → 502, log đúng một dòng chỉ gồm `userId`, tên lỗi đã
      phân loại và mã HTTP (không `message` / `config` / URL / token) (test).
- [ ] Hàm thuần đổi sự kiện: sự kiện có giờ → `start`/`end` dạng `HH:mm` theo múi giờ truyền vào
      (test có cả ngày DST, không phụ thuộc `TZ` của máy chạy test); sự kiện cả ngày → nhãn cả ngày;
      sự kiện `status: "cancelled"` bị bỏ; thứ tự theo giờ bắt đầu (test domain).
- [ ] Thẻ "Lịch làm việc hôm nay" ở configured: chưa cấp quyền → nút "Kết nối Google Calendar";
      đang tải → khung chờ; lỗi → khối lỗi có "Thử lại"; không có sự kiện → "Lịch trống hôm nay";
      có sự kiện → danh sách (test hàm chọn trạng thái thuần).
- [ ] Chế độ demo giữ `SAMPLE_EVENTS` và query `enabled: false` (test tuỳ chọn query).
- [ ] Dòng "Dữ liệu mẫu · Chưa kết nối Google Calendar" không còn hiện khi đã kết nối ở configured.
- [ ] 4 lệnh (typecheck, lint, test, build) xanh.
- [ ] Kiểm thật trên dev ở chế độ configured: cấp quyền Calendar, thẻ hiện đúng sự kiện hôm nay
      của tài khoản, console sạch.

**Tài liệu bị ảnh hưởng:** 02 Google (bảng scope theo giai đoạn + mục Calendar), 06 API (route mới).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | `connectGoogleCalendar` (khuôn `connectGoogleDrive`: `buildIncrementalAuthorizationParams([calendarRead])`, `login_hint` = email phiên, `redirectTo` qua `toSafeRedirectPath`, demo/misconfigured → `/`, 401 → `/login`). Thêm `getGoogleConnections(userId) → { driveConnected, calendarConnected }` đọc `Account.scope` **một lần** (thay `isDriveConnected` gọi `hasGoogleScope` hai lần). `Viewer` thêm `calendarConnected: boolean`, `DEMO_VIEWER` = false | sửa `src/server/auth/actions.ts`, `src/server/auth/session.ts`, `src/server/google/granted-scopes.ts` | `google-integrator` | `actions.test.ts`: scope gộp `openid email profile …/calendar.readonly` + `access_type=offline` + `prompt=consent` + `include_granted_scopes=true`; có / không có email → `login_hint`; `redirectTo` ngoại lai → `/`; demo + chưa đăng nhập không gọi `signIn`. `granted-scopes.test.ts`: một truy vấn, đúng `GOOGLE_ACCOUNT_ORDER`, hai boolean độc lập, `scope` null. `session.test.ts`: `calendarConnected` true/false, không có id → false, viewer không lộ chuỗi scope |
| P2 | Hàm thuần múi giờ: `DEFAULT_TIME_ZONE`, `isSupportedTimeZone(value)`, `dayRangeInTimeZone(now, timeZone) → { timeMin, timeMax }` (RFC3339 UTC của 00:00 hôm nay → 00:00 hôm sau trong múi giờ đó, bằng `Intl`, không thư viện ngoài), `formatTimeInZone(iso, timeZone) → "HH:mm"` | tạo `src/domain/time-zone.ts` + `.test.ts` | `feature-builder` | `Asia/Ho_Chi_Minh` / `UTC` / `America/New_York`; ngày có DST (biên không phải 24 h); `now` đúng nửa đêm; zone sai / rỗng → false; `formatTimeInZone` đệm 0, 24 h, ISO sai → `""`. Mọi test truyền zone tường minh, không dựa `process.env.TZ` |
| P3 | Hằng dùng chung + hàm thuần đổi sự kiện: `CALENDAR_NOT_CONNECTED_CODE = "calendar_not_connected"`, `TODAY_EVENTS_LIMIT = 20`, `CALENDAR_EVENT_FIELDS` (mặt nạ `fields`), `ALL_DAY_LABEL = "Cả ngày"`, `EVENT_COLOR_BY_ID` (11 `colorId` của Google → hex) + `DEFAULT_EVENT_COLOR = "#7960CE"`, `RawCalendarEvent`, `toTodayCalendarEvents(raw, { timeZone, limit })`. `types.ts`: `CalendarEvent` thêm **`allDay?: boolean` (tuỳ chọn)** + `TodayEventsResponse` | tạo `src/domain/calendar-events.ts` + `.test.ts`; sửa `src/domain/types.ts` | `feature-builder` | có giờ → `HH:mm` theo zone; cả ngày → `start = "Cả ngày"`, `end = ""`, `allDay: true`; `cancelled` bị bỏ; thiếu `id` / thiếu cả `dateTime` và `date` bị bỏ; thứ tự theo mốc bắt đầu dù input đảo; vượt `limit` bị cắt; `summary` rỗng → nhãn mặc định; `subtitle` từ `location`; `colorId` biết / lạ / vắng → màu đúng + mặc định; input rác (`null`, `undefined`) không ném |
| P4 | Đọc sự kiện hôm nay qua Calendar API (khuôn `picker-token.ts` + `drive-storage.ts`): `CALENDAR_TOTAL_TIMEOUT_MS = 10_000`, `CalendarEventsDeps { hasCalendarScope, getCalendar, totalTimeoutMs? }`, `defaultDeps.getCalendar` **import động** `./client` rồi `googleapis` (`timeout: 5_000, retry: false`), type `CalendarEventsClient` chỉ `events.list` (import **type-only** `calendar_v3`), `getTodayCalendarEvents(userId, { timeZone, timeMin, timeMax }, deps) → ok \| not_connected \| error`. Kiểm scope **trước** khi nạp `googleapis`; `runWithDeadline` + `throwIfAborted` + truyền `signal`; `events.list({ calendarId: "primary", singleEvents: true, orderBy: "startTime", showDeleted: false, timeMin, timeMax, timeZone, maxResults, fields })`; lỗi qua `classifyDriveError` / `driveErrorLogFields` / `isSilentDriveError` | tạo `src/server/google/calendar-events.ts` + `.test.ts` | `google-integrator` | chưa có scope → `not_connected`, **không** gọi `getCalendar`; tham số `events.list` đúng; `GoogleNotConnectedError` / `GoogleScopeMissingError` → `not_connected`, không log; 403/500 → `error` + log một dòng chỉ `userId` + tên lỗi + status; lỗi mang token trong `message` → log không chứa token; quá hạn → `error` + `TimeoutError` + request bị abort; `items` vắng → `[]` |
| P5 | Route `GET /api/calendar/today`: `await connection()` dòng đầu → `getApiUserId()` (401 / 503) → đọc `?tz=` (thiếu / sai / gửi lặp → `DEFAULT_TIME_ZONE`, **không** sinh 400) → `dayRangeInTimeZone` → `import()` động hàm server → 200 `{ events }` / 403 `code = "calendar_not_connected"` / 502; `handleUnexpected` | tạo `src/app/api/calendar/today/route.ts` + `route.test.ts` | `api-builder` | theo khuôn `api/drive/storage/route.test.ts` (hoisted mocks + `freshRoute`): `connection()` trước khi đọc phiên; 401 / 503 **không** nạp `@/server/google/calendar-events`; 200 body `{ data: { events }, error: null }` + gọi hàm server đúng `userId` / window / zone; 403 kèm `code`; 502 khi `error`; 500 chung khi ném; `?tz=` lạ và `?tz=` lặp → vẫn 200 với zone mặc định |
| P6 | Lớp client 1–3: `today-calendar-api.ts` (`todayCalendarUrl({ tz })`, `fetchTodayEvents`, guard hình dạng, `CalendarRequestError { status, code }`, `shouldRetryTodayCalendar`), `today-calendar-query.ts` (`todayCalendarQueryOptions({ isDemo, calendarConnected, timeZone, today })`, `staleTime` 5 phút, `enabled: !isDemo && calendarConnected`), `today-calendar-state.ts` (`todayCalendarViewState` → `demo \| connect \| loading \| error \| empty \| list`, 403 `calendar_not_connected` → `connect`; `todayCalendarErrorInfo`). Khoá `calendarTodayQueryKey` vào `query-keys.ts`; `ViewerInfo` + `SIGNED_OUT` thêm `calendarConnected` | tạo `src/features/dashboard/today-calendar-api.ts`, `today-calendar-query.ts`, `today-calendar-state.ts` (+ 3 `.test.ts`); sửa `src/components/layout/query-keys.ts` (+ test), `src/components/layout/ui-context.tsx` | `feature-builder` | api: URL có `tz`; 403 giữ `status`/`code`; JSON hỏng / `events` không phải mảng / phần tử sai → lỗi hình dạng; abort → ném lại `signal.reason`; `shouldRetry`. query: demo → `enabled: false`, chưa kết nối → `false`, đủ điều kiện → `true`, `queryKey` có ngày + tz. state: 6 trạng thái + refetch nền lỗi còn dữ liệu cũ vẫn `list`; `canRetry` false với 401 / 4xx. query-keys: khoá mới |
| P7 | Giao diện thẻ: `today-calendar-states.tsx` (`CalendarConnectPrompt` — form `action={connectGoogleCalendar}` + hidden `redirectTo` từ `currentLocation`, `useFormStatus`; `TodayCalendarSkeleton`; `TodayCalendarError` có "Thử lại" theo khuôn `DriveFilesError`), `use-today-calendar.ts` (`useViewer()` + `useQuery` + chọn trạng thái, `timeZone` từ `Intl.DateTimeFormat().resolvedOptions().timeZone`), `today-calendar.tsx` (bọc `<Suspense>`; nhánh demo giữ `SAMPLE_EVENTS` + dòng "Dữ liệu mẫu" và **không** gọi API; nhánh configured dùng dữ liệu thật, bỏ dòng "Dữ liệu mẫu"); `EventList` xử lý `allDay`, **giữ nguyên chữ ký** để `calendar-view.tsx` (T38) không vỡ | tạo `src/features/dashboard/today-calendar-states.tsx`, `use-today-calendar.ts`; sửa `src/features/dashboard/today-calendar.tsx` | `feature-builder` | không có test tự động (`vitest.config.ts` chỉ nhận `src/**/*.test.ts`, `environment: "node"` → không test `.tsx`); mọi quyết định trạng thái đã nằm ở hàm thuần P6. Phần này chịu trách nhiệm 4 lệnh xanh + kiểm thật trên dev |
| P8 | Tài liệu: `02` — bảng scope ghi `calendar.readonly` đã dùng (T020) + mục mới "Lịch hôm nay từ Google Calendar": việc người dùng tự làm trên Cloud Console (**bật Google Calendar API** ở Library **và** thêm scope vào Data Access), luồng `connectGoogleCalendar`, granular consent, `events.list` + `fields` + hạn 10 s + log an toàn, chỉ lịch `primary`, quyết định múi giờ, màu là xấp xỉ. `06` — thêm `GET /api/calendar/today` + mã `calendar_not_connected`. `04` — thêm các file mới vào cây | sửa `docs/02-google-cloud.md`, `docs/06-api.md`, `docs/04-architecture.md` | tự làm | — |

Thứ tự: `P1 ∥ P2` → `P3` → `P4 ∥ P6` → `P5` (cần P3+P4), `P7` (cần P6+P1) → `P8`.
Song song được: **P1 và P2** (khác vùng file hẳn), rồi **P4 và P6**. P3 là phần duy nhất sửa `src/domain/types.ts`.
Ràng buộc cứng: `Viewer.calendarConnected` (P1) phải có **trước** `ViewerInfo.calendarConnected` (P6), vì
`app/(app)/layout.tsx` truyền `getViewer()` thẳng vào `AppShell` — ngược lại typecheck đỏ.

**Quyết định đã chốt:**
- (a) `CalendarEvent` giữ 6 trường bắt buộc như cũ, chỉ thêm `allDay?: boolean` **tuỳ chọn** → `SAMPLE_EVENTS`
  và `calendar-view.tsx` (T38) không phải sửa. Không thêm `href` / `htmlLink` trong T020.
- (b) Màu sự kiện: **map cục bộ** `EVENT_COLOR_BY_ID` trong `domain/calendar-events.ts`, `colorId` vắng →
  `DEFAULT_EVENT_COLOR`. Không gọi `colors.get` (thêm một request Google mỗi lần tải thẻ, thêm một
  điểm lỗi 502, trong khi màu chỉ dùng làm viền trái). Màu là xấp xỉ bảng chuẩn — ghi vào docs 02.
- (c) Biên ngày "hôm nay": **client gửi `?tz=`** (IANA từ `Intl…resolvedOptions().timeZone`), server dựng
  cửa sổ 00:00→00:00 theo zone đó và truyền `timeZone` cho `events.list`. Chỉ **1 request Google**, và
  biên ngày trùng đúng ngày thẻ đang in ra (`formatLongToday(now)` vốn là giờ trình duyệt).
  Loại: múi giờ server (Vercel chạy UTC → lệch 7 h), `calendars.get` trước (2 request), cửa sổ ±26 h
  rồi lọc theo `Schema$Events.timeZone` (1 request nhưng "hôm nay" tính theo đồng hồ server).

Rủi ro / phụ thuộc:
- **Người dùng phải làm trước trên Google Cloud Console:** bật **Google Calendar API** (APIs & Services →
  Library) *và* thêm scope `.../calendar.readonly` vào OAuth consent screen → Data Access. Thiếu bật API →
  mọi lời gọi 403 `accessNotConfigured` → thẻ hiện khối lỗi, log một dòng, không crash. Thiếu scope ở
  consent screen → vòng OAuth báo `invalid_scope`.
- Granular consent: bỏ tick ô Calendar → `Account.scope` không có scope → thẻ vẫn hiện lời mời, không lỗi.
- `connectGoogleCalendar` đi qua một vòng đăng nhập; chọn tài khoản khác → `guardSignIn` chặn và chuyển về
  `/?drive=wrong-account` — thông báo mang chữ "Drive" dù vừa bấm kết nối Calendar. Để sau (đổi chữ thuộc
  `drive-notice.ts`, ngoài phạm vi T020).
- Tắt công tắc Google Drive thu hồi **cả** Calendar (Google không thu hồi riêng scope); `calendarConnected`
  tự về false. Hộp xác nhận hiện có đã nói "mọi quyền Google" nên không phải sửa.
- `orderBy: "startTime"` chỉ hợp lệ khi `singleEvents: true`; quên → Google trả 400 → 502 khó đoán.
- Không cache / không rate limit (T73): mỗi lần tải trang chủ (hoặc sau `staleTime`) là một `events.list`.
- P7 không có test tự động → toàn bộ logic trạng thái phải nằm trong hàm thuần của P6.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-11-30) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `cd44cb1` | +21 (`actions`, `granted-scopes`, `session`) | ✅ | ✅ | ✅ | ✅ |
| P2 | `d91c68a` | +20 (`time-zone`, có ca DST 23 h / 25 h) | ✅ | ✅ | ✅ | ✅ |
| P3 | `fc2b4fe` | +27 (`calendar-events` domain) | ✅ | ✅ | ✅ | ✅ |
| P4 | `5c0821e` | +19 (`calendar-events` server) | ✅ | ✅ | ✅ | ✅ |
| P6 | `d5e543c` | +74 (api 40 · query 8 · state 24 · query-keys 2) | ✅ | ✅ | ✅ | ✅ |
| P5 | `5c1812a` | +16 (`route.test.ts`) | ✅ | ✅ | ✅ | ✅ |
| P7 | `9916201` | 0 — vitest chỉ nhận `src/**/*.test.ts` (`environment: "node"`), không test `.tsx`; logic trạng thái đã test ở P6 | ✅ | ✅ | ✅ | ✅ |
| P8 | (commit này) | 0 — chỉ tài liệu | — | — | — | — |

Số test: 1960 (trước T020) → **2137**, +177.

Bốn lệnh chạy bằng `verifier` sau hai mốc gộp song song: sau P1+P2 (2001 test) và sau P4+P6 (2121 test),
cả hai lần đều xanh. P3, P5 và P7 do agent thực hiện tự chạy đủ bốn lệnh và báo xanh (P7 có cả `build`,
thấy `/api/calendar/today` trong bảng route); `verifier` sẽ chạy lại lần cuối ở bước 7.

Ghi chú khi làm:
- P1 gộp hai lần đọc scope thành `getGoogleConnections` để `getViewer()` không thành hai truy vấn Account.
- P2 suy offset tại chính mốc nửa đêm (không phải tại `now`), nên ngày chuyển giờ ra 23 h / 25 h;
  test chạy lại với bốn giá trị `TZ` khác nhau để không phụ thuộc máy.
- P3 xếp sự kiện cả ngày thành nhóm riêng: so trực tiếp mốc UTC của `date` với instant của sự kiện
  có giờ sẽ sai ở múi giờ phía đông (00:30 giờ VN = 17:30Z hôm trước).
- P5 chốt `?tz=a&tz=b` → về mặc định chứ không lấy giá trị đầu (các route khác trả 400 cho ca này,
  nhưng thẻ lịch không nên vỡ vì một múi giờ sai).
- P7: trang Tổng quan không bọc `<Suspense>` sẵn nên thẻ tự bọc phần gọi `useViewer()`, theo đúng
  cách `recent-docs-card.tsx` làm.

## 4. Review code

Reviewer đã chạy trên `git diff develop...HEAD`:

- `layer-reviewer` (agent của repo).
- **`typescript-reviewer` và `security-reviewer` không tồn tại** trong `.claude/agents/` của repo, nên hai vai đó chạy bằng `general-purpose` với brief tương ứng. Cả hai được phép chạy `typecheck` / `vitest` / script thử ở scratchpad để tự kiểm giả thuyết, và đều đã làm (reviewer TypeScript quét vét cạn `dayRangeInTimeZone` trên toàn bộ `Intl.supportedValuesOf("timeZone")` × mỗi ngày 2024–2027 = 610.698 cặp, so với một cài đặt tham chiếu).

Không có CRITICAL hay HIGH.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/domain/time-zone.ts:83-91` (`instantForWallClock`) | **Lỗi logic đã xác nhận.** Ở múi giờ chuyển DST **đúng 00:00** (nửa đêm không tồn tại), vòng fixpoint dao động giữa hai giá trị và dừng ở sai phía → cửa sổ ngày lệch **1 giờ**. `dayRangeInTimeZone(2026-03-29T10:00Z, "Asia/Beirut")` → `timeMin = 2026-03-28T21:00Z` (23:00 hôm trước) thay vì `22:00Z` (01:00 ngày 29). Hậu quả: sự kiện 23:30 ngày 28/03 không hiện ở thẻ ngày 28, lại hiện ở thẻ ngày 29. Quét vét cạn: đúng 8 ngày sai / 4 năm (`Asia/Beirut`, `Africa/Cairo`, mỗi zone 1 ngày/năm). Đổi số lượt không cứu được (1 lượt → 14 ngày sai, 3 lượt → 14) | typescript |
| R2 | MEDIUM | `src/domain/time-zone.ts:17-35` (`partFormatters`) | Cache `Map` cấp module **không giới hạn**, khoá là chuỗi `?tz=` **thô**. ICU không phân biệt hoa thường nên `isSupportedTimeZone` nhận mọi biến thể (`asia/ho_chi_minh`, `ASIA/HO_CHI_MINH`, `+07`, `utc`, `US/Pacific`…), mỗi chuỗi thành một entry sống suốt đời process. Đo được **~34 KB RSS/entry, gần hết là bộ nhớ native ngoài heap V8** (8192 biến thể → RSS +271 MB, `heapUsed` chỉ +1,6 MB → GC và `--max-old-space-size` không can thiệp). Người dùng đã đăng nhập gọi lặp với biến thể khác nhau → RSS phình → OOM, ảnh hưởng mọi người dùng. **Không thuộc T73**: entry không bao giờ được thu hồi nên rỉ dưới mọi ngưỡng rate limit vẫn tích tụ | security + typescript |
| R3 | LOW | `src/domain/calendar-events.ts:123-131` + `src/features/dashboard/today-calendar.tsx:16-19` | Sự kiện **có giờ** mà ISO không parse được vẫn được giữ với `start: ""`, `end: ""`, không có `allDay` → `EventTime` rơi vào nhánh `event.start \|\| ALL_DAY_LABEL` → **in "Cả ngày" cho một sự kiện có giờ**. Đã tự tái hiện bằng script | typescript + tự kiểm |
| R4 | LOW | `src/domain/calendar-events.ts:121` | `EVENT_COLOR_BY_ID[raw.colorId ?? ""] ?? DEFAULT_EVENT_COLOR` tra chỉ số vào object literal mà không `Object.hasOwn` → `colorId: "__proto__"` trả `Object.prototype` (không nullish nên không rơi về màu mặc định) → `color` thành object dù kiểu khai là `string`; guard client loại cả mảng → thẻ lỗi vĩnh viễn với status 200 nên "Thử lại" không cứu được. Google chỉ nhận `colorId` 1–11 nên coi là độ bền, không phải lỗ hổng | security |
| R5 | MEDIUM | `docs/02-google-cloud.md` mục Calendar + `src/server/auth/actions.ts` doc comment `connectGoogleCalendar` | **Tài liệu nói quá.** Cả hai nói công tắc "Ngắt kết nối Google Drive" thu hồi cả Calendar, nhưng `drive-switch.tsx` chỉ hiện nhánh "ngắt" khi `driveConnected` là true. Người **chỉ** bật Calendar (không có `drive.file`) thấy công tắc ở trạng thái tắt và **không có đường nào** để ngắt Calendar | layer |
| R6 | MEDIUM | `docs/04-architecture.md:29` | Dòng `actions.ts` trong cây vẫn chỉ liệt kê đăng nhập / đăng xuất / `connectGoogleDrive` / `disconnectGoogleDrive`, thiếu `connectGoogleCalendar` mới thêm | layer |
| R7 | MEDIUM | `docs/02-google-cloud.md` mục "Bảo mật token" + `src/app/api/drive/picker-token/route.ts` | T020 thêm `calendar.readonly` vào grant, nên access token mà app **chủ ý** trả ra trình duyệt cho Google Picker giờ mang luôn quyền đọc **toàn bộ lịch**; route đó chỉ gác theo `drive.file`. Các giảm thiểu đang nêu (`no-store`, chỉ cấp khi có `drive.file`, không log) không làm hẹp token. Google không cho thu hẹp scope của token đã cấp → sửa thật phải tách OAuth client / dòng `Account` riêng, ngoài phạm vi T020 | security |
| R8 | LOW | `src/app/api/calendar/today/route.test.ts:48-50` | **Test có thể đỏ ngẫu nhiên.** `expectedWindow()` gọi `dayRangeInTimeZone(new Date(), tz)` lúc assert, route gọi `new Date()` lúc chạy; nửa đêm rơi giữa hai lần gọi → 8 test fail và không tái hiện được | typescript |
| R9 | LOW | `src/domain/time-zone.test.ts:62-72` | Bộ test DST chỉ dùng `America/New_York` (chuyển lúc 02:00, nửa đêm vẫn bình thường) nên **không khoá** đúng ba ca khó mà comment khẳng định đã xử lý: nửa đêm không tồn tại (chính là R1), nửa đêm lặp hai lần, zone lệch 30/45 phút | typescript |
| R10 | LOW | `src/server/google/calendar-events.test.ts:171-176` | Test "lặp lại code": kỳ vọng tính bằng chính `toTodayCalendarEvents(RAW_ITEMS, …)` nên lỗi map / sắp xếp sẽ không bị bắt; chỉ `expect(expected.length).toBe(3)` là khẳng định thật | typescript |
| R11 | LOW | `src/server/google/calendar-events.test.ts:61, 159-162, 257, 277` | Kiểu không an toàn trong test: `as unknown as CalendarEventsClient` + `vi.fn()` không khai kiểu → `mock.calls[0]?.[0]` là `any`, tham số `events.list` không được kiểm kiểu. Cùng file đã dùng `vi.fn<…>()` đúng cách ở chỗ khác | typescript |
| R12 | LOW | `src/domain/calendar-events.ts:64` | `RawCalendarEvent.status` khai `string \| null` nhưng `toRawCalendarEvent` **không bao giờ gán** → kiểu không khớp dữ liệu hàm thật trả. `RawEventDateTime` / `RawCalendarEvent` cũng `export` dù không dùng ngoài file | typescript |
| R13 | LOW | `src/domain/calendar-events.ts:143-144` | `limit: NaN` → `NaN <= 0` là false rồi `slice(0, NaN)` → mảng rỗng, trái với docstring ("mặc định `TODAY_EVENTS_LIMIT`"). Không caller nào truyền NaN | typescript |
| R14 | LOW | `src/features/dashboard/today-calendar-api.ts:43-45` | Guard client chỉ kiểm `typeof color === "string"`, không kiểm màu thuộc bảng — nếu sau này hợp đồng server đổi, một chuỗi do Google (hay người mời họp) kiểm soát sẽ chảy thẳng vào `style={{ background: color-mix(… ${event.color} …) }}`. Hôm nay **không** khai thác được (xem kết luận dưới bảng) | security |
| R15 | LOW | `src/components/layout/query-keys.ts:11-23` | `CALENDAR_TODAY_QUERY_KEY` chỉ `features/dashboard` dùng. Các khoá khác ở file này tồn tại vì `components/layout` **cũng** dùng để invalidate (`use-create-doc-submit`, `use-attach-doc`…); khoá lịch không có bên dùng ở layout nên không đúng lệ của file | layer |
| R16 | LOW | `src/app/api/calendar/today/route.test.ts:122-126` | `expect(json.error.code).toBe(...)` ngay sau `toEqual` của cả object → assert trùng | typescript |
| R17 | LOW · có trước T020 | `src/server/http.ts:69-76` (`handleUnexpected`) | Log `error.message` + `error.stack`, ngược quy ước "không bao giờ log `message`" mà `drive-errors.ts` dựng lên. Hôm nay không có lỗi gaxios nào tới được đây, nhưng lỗi Prisma mang host/port (có lớp mang cả connection string) thì vào log. Không rò ra phản hồi HTTP | security |
| R18 | LOW · có trước T020 | `src/server/google/granted-scopes.ts:39-42` | `getGrantedGoogleScopes` trả **chuỗi scope thô** và không có nơi gọi nào ngoài test — đúng thứ mà quy ước "chuỗi scope không ra khỏi server" muốn giữ lại | security |

**Kết luận bảo mật (đã kiểm thật, không phải phát hiện):** không rò token (`driveErrorLogFields` chỉ trả `{ error, status }`; lỗi gaxios **không có đường nào** tới `handleUnexpected` vì mọi thứ trong `getTodayCalendarEvents` nằm trong `runWithDeadline` không bao giờ ném); không rò chuỗi scope ra client; `userId` chỉ từ phiên; demo / misconfigured → 503 không nạp Prisma hay `googleapis`; chưa cấp scope → 403 không chạm token; `calendarId` là hằng `"primary"` (không SSRF); `redirectTo` qua `toSafeRedirectPath` (không open redirect); scope xin đúng mức tối thiểu (`calendar.readonly`, không `calendar.events`); **không CSS injection** — `colorId` chỉ làm khoá tra cứu, giá trị `color` luôn từ bảng hằng; hạn 10 s huỷ request thật qua `AbortSignal`.

**Kết luận TypeScript (đã kiểm thật):** không `any`, không `as` nào trong `src/` ngoài test; `items.every(isCalendarEvent)` thu hẹp kiểu thật; `google.calendar(...)` gán được theo cấu trúc cho `CalendarEventsClient` không cần cast; **không có nguy cơ lệch hydration** — `AppShell` trả `ShellSkeleton` khi `workspace`/`value` là `null` và `getServerSnapshot` trả `null`, nên server và lượt hydrate đầu đều không render thẻ này; `<Suspense>` bọc đúng component dùng `use()`; `shouldRetryTodayCalendar` khớp cách `@tanstack/query-core` gọi `retry` (kiểm trong `node_modules`); `dayRangeInTimeZone` đúng ở biên tháng / năm, zone lệch 30/45 phút, DST 30 phút, nửa đêm lặp, `Etc/GMT±n` và mọi zone còn lại trong 4 năm.

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa / bỏ qua: lý do | |

Kết quả 4 lệnh sau khi sửa:

## 6. Review lại

Vòng 1:

## 7. Final

**Tóm tắt:**

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:**

**Merge vào develop:** commit `<hash>`, ngày

**Sheet nhiệm vụ:** dòng T37 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
-
