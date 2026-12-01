# T021 · Trang Lịch làm việc: xem theo tuần / tháng từ Google Calendar

| | |
|---|---|
| Nhánh | `feat/T021-calendar-page` |
| Tạo từ | `develop` @ `27fc87a` |
| Trạng thái | done |
| Ngày tạo | 2026-11-30 |

Nguồn: sheet nhiệm vụ, dòng **T38** "Trang Lịch làm việc (xem theo tuần/tháng)" (ghi chú: "calendar-view dùng SAMPLE_EVENTS. Backlog B7"). Dòng đã ở `Đang làm` từ trước, giữ nguyên.

## 1. Docs – yêu cầu

**Mục tiêu:** Trang `/calendar` hiện lịch thật từ Google Calendar theo **tuần** và **tháng**, thay thẻ "Sự kiện hôm nay" đang vẽ `SAMPLE_EVENTS`. Cửa sổ đang xem nằm trong URL để chia sẻ / tải lại được, và `<title>` tab khớp tiêu đề trang. T020 đã mở đường: scope `calendar.readonly`, `server/google/calendar-events.ts`, `domain/calendar-events.ts`, `domain/time-zone.ts` — nhiệm vụ này mở rộng từ "một ngày" sang "một khoảng ngày".

**Phạm vi:**
- `domain/`: hàm thuần cho cửa sổ tuần / tháng theo múi giờ thiết bị (tuần bắt đầu **thứ Hai**), sinh lưới ô ngày (tuần: 7 ô; tháng: 6×7 ô gồm ngày tràn của tháng trước / sau), rải sự kiện vào từng ngày nó phủ (sự kiện cả ngày nhiều ngày xuất hiện ở mỗi ngày trong cửa sổ), và parser `?view=` / `?date=` dùng chung server + client (khuôn `features/docs/docs-params.ts`).
- Kiểu dữ liệu: sự kiện có khoảng ngày (`date`, `endDate` dạng `YYYY-MM-DD`) bên cạnh `CalendarEvent` hiện có; `CalendarEvent` của thẻ Tổng quan **không đổi hình dạng**.
- `server/google/calendar-events.ts`: thêm hàm đọc sự kiện trong một khoảng `timeMin → timeMax` bất kỳ (cùng khuôn kiểm scope trước khi nạp `googleapis`, hạn tổng 10 s, log an toàn, không bao giờ ném). Chỉ lịch `primary`, chỉ trang đầu.
- API route mới `GET /api/calendar/events?from=&to=&tz=`: 200 danh sách sự kiện trong khoảng; 400 `from` / `to` thiếu / sai / quá rộng / gửi lặp; 401; 403 `calendar_not_connected`; 502 Google lỗi / quá hạn; 503 demo.
- `features/calendar/`: lưới tuần + lưới tháng, thanh điều hướng (Trước / Sau / Hôm nay, chuyển Tuần ⇄ Tháng ghi vào URL), các trạng thái đang tải / rỗng / lỗi + Thử lại / mời kết nối Calendar, TanStack Query với key theo cửa sổ + múi giờ.
- Chế độ demo: dữ liệu mẫu rải quanh tuần hiện tại, **không** gọi API, có dòng chân nói rõ chưa kết nối (như thẻ Tổng quan).
- `CalendarConnectPrompt` (đang ở `features/dashboard/today-calendar-states.tsx`) chuyển sang `components/layout/` để hai feature dùng chung, `features/dashboard` re-export — theo tiền lệ `drive-connect-prompt.tsx`.
- `generateMetadata` ở `app/(app)/calendar/page.tsx` cho tiêu đề tab theo cửa sổ đang xem, dùng cùng parser với view.
- Giữ nguyên khối "Hạn chót hôm nay" (store demo) trên trang; chỉ không để nó vỡ.
- Cập nhật `docs/04-architecture.md`, `docs/06-api.md`, `docs/tasks/README.md`.

**Ngoài phạm vi:**
- Lưới theo giờ (time grid có hàng 00:00–23:00), kéo thả, đổi kích thước sự kiện, xem theo ngày.
- Tạo / sửa / xoá sự kiện (`calendar.events` — dòng T39).
- Lịch phụ ngoài `primary`, chọn lịch, màu theo lịch; phân trang `nextPageToken`.
- Hiện hạn chót công việc **trên lưới** lịch và nối hạn chót với Calendar (T60 / T39).
- Cache phía server, rate limit, CSP (T73); nối giao diện vào API dữ liệu (T59).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Chế độ `configured` + đã cấp `calendar.readonly` (**người dùng tự kiểm trên trình duyệt ngày 2026-12-01 rồi cho merge**; Claude không tự dựng được vì cần phiên Google thật): `/calendar` vẽ lưới **tuần hiện tại** với sự kiện thật từ Google Calendar; bấm "Tháng" vẽ lưới 6×7 của tháng hiện tại.
- [x] URL mang trạng thái: `/calendar?view=month&date=2026-03-15` vẽ đúng tháng 3/2026; `?view=` / `?date=` thiếu, rác (`?view=year`, `?date=2026-13-40`) hoặc gửi lặp → về mặc định tuần + hôm nay, không lỗi; `<title>` tab khớp tiêu đề `<h1>` ở cả 10 URL kiểm thử.
- [x] Nút "Trước" / "Sau" / "Hôm nay" đổi cửa sổ và URL; mỗi cửa sổ là một query key riêng (đổi qua lại không gọi lại API trong thời gian `staleTime`).
- [x] Sự kiện cả ngày kéo dài nhiều ngày hiện ở **mỗi** ngày nó phủ trong cửa sổ; sự kiện ngoài cửa sổ không hiện; sự kiện có giờ hiện giờ bắt đầu theo múi giờ thiết bị.
- [x] Chế độ demo: hiện dữ liệu mẫu, Network **không** có request `/api/calendar/events`, có dòng chân "Chưa kết nối Google Calendar".
- [ ] ⏳ Chưa cấp quyền Calendar: trang hiện lời mời "Kết nối Google Calendar", bấm vào chạy `connectGoogleCalendar` và quay lại đúng `/calendar` kèm `?view=`/`?date=` đang xem.
- [x] `GET /api/calendar/events`: 200 `{ events }` trong khoảng; 400 khi thiếu / sai `from`,`to`, `to` trước `from`, khoảng quá trần, hoặc một tham số gửi lặp; 403 `code: "calendar_not_connected"`; 502 khi Google lỗi / quá hạn; 503 ở chế độ demo. Có test cho từng mã.
- [x] Trạng thái đang tải (khung chờ), lỗi (có nút "Thử lại" cho lỗi tạm) và cửa sổ không có sự kiện đều vẽ được, kiểm bằng dữ liệu rỗng / lỗi giả.
- [x] Logic mới trong `domain/` có unit test; 4 lệnh (`typecheck`, `lint`, `test`, `build`) xanh.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc · 06 API (02 Google: **không** — không thêm scope mới, `calendar.readonly` đã có từ T020)

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Múi giờ: thêm `dayInTimeZone(iso, tz)` (ngày lịch của một mốc), `rangeInTimeZone(from, to, tz)` (00:00 ngày `from` → 00:00 ngày sau `to`, dùng lại `instantForWallClock`), chuyển `deviceTimeZone()` từ `features/dashboard` xuống domain. `dayRangeInTimeZone` viết lại thành `rangeInTimeZone(today, today, tz)`, **giữ nguyên hành vi + test T020** | sửa `src/domain/time-zone.ts` + `.test.ts`; sửa `src/features/dashboard/use-today-calendar.ts` | `feature-builder` | `rangeInTimeZone`: 1 ngày trùng khít `dayRangeInTimeZone` cũ; 7 và 42 ngày ở UTC / Asia/Saigon / America/New_York; biên trùng mốc DST (Asia/Beirut 29/03, Africa/Cairo 24/04, America/Havana 01/11, Atlantic/Azores 25/10, Australia/Lord_Howe) → lệch đúng ±1 h / ±30 ph; tz rác → mặc định. `dayInTimeZone`: 17:30Z → 00:30 ngày sau giờ VN; biên 00:00 / 23:59; ISO rác → `null`; không phụ thuộc `process.env.TZ` |
| P2 | Kiểu + số học ngày + cửa sổ: `CalendarView`, `WEEK_START_DAY = 1` (thứ Hai), `addIsoDays` / `isoWeekday` tính bằng `Date.UTC`, `startOfWeek`, `calendarWindow(view, anchor)` cho `{ view, anchor, from, to }` (inclusive hai đầu; tuần 7 ngày, tháng **42 ngày** từ thứ Hai của tuần chứa ngày 1), `shiftCalendarWindow(±1)`, `isoDaysBetween`, `CALENDAR_RANGE_MAX_DAYS = 42`. `types.ts`: `CalendarRangeEvent extends CalendarEvent { date; endDate }` + `RangeEventsResponse`; `CalendarEvent` **không đổi** | tạo `src/domain/calendar-window.ts` + `.test.ts`; sửa `src/domain/types.ts` | `feature-builder` | `startOfWeek` cả 7 thứ (Chủ nhật lùi 6 ngày); `calendarWindow` tuần 7 / tháng đúng 42 ô kể cả tháng 2/2026; `shiftCalendarWindow` qua biên tháng, biên năm, 31/01 → 28/02, 31/03 → 30/04, 29/02/2028; `addIsoDays` / `isoWeekday` cho cùng kết quả với `TZ=UTC` và `TZ=Pacific/Kiritimati` |
| P3 | Lưới ô ngày + rải sự kiện: `calendarCells(window, today)` cho các ô `{ date, inCurrentMonth, isToday }` (tuần 7, tháng 6×7 cố định), `eventsByDay(events, window)` — sự kiện xuất hiện ở **mọi** ngày từ `date` đến `endDate` còn trong cửa sổ, cả ngày lên trước rồi theo `start` rồi `title`; `CELL_EVENT_LIMIT = 3` + `hiddenCount` | tạo `src/domain/calendar-grid.ts` + `.test.ts` | `feature-builder` | `calendarCells`: `inCurrentMonth` theo tháng của `anchor`, số ô tràn đầu / cuối, `isToday` nhiều nhất một ô. `eventsByDay`: cả ngày 3 ngày → 3 ô; tràn ra ngoài cửa sổ → cắt; ngoài hẳn → không ô nào; `endDate < date` → chỉ `date`; thứ tự trong ô; quá `CELL_EVENT_LIMIT` → cắt + `hiddenCount`; không sửa mảng đầu vào |
| P4 | Map sự kiện thô sang `CalendarRangeEvent`: `toRangeCalendarEvents(raw, { timeZone, limit })`, `RANGE_EVENTS_LIMIT = 250`. Cả ngày: `endDate = addIsoDays(end.date, -1)` — **quy `end.date` exclusive của Google về inclusive đúng tại đây**; thiếu / nhỏ hơn `start` → `endDate = date`. Có giờ: `date` / `endDate` theo `dayInTimeZone`, kết thúc đúng 00:00 địa phương → lùi một ngày. Dùng lại `toRawCalendarEvent` / `eventColor` / `formatTimeInZone` / `CALENDAR_EVENT_FIELDS`. Thêm `sampleRangeEvents(today)` cho demo (màu trong bảng `EVENT_COLORS`) | sửa `src/domain/calendar-events.ts` + `.test.ts`; sửa `src/domain/seed.ts` | `feature-builder` | cả ngày 1 ngày / 3 ngày / thiếu `end` / `end` nhỏ hơn `start`; có giờ trong ngày, qua nửa đêm, kết thúc đúng 00:00; múi giờ phía đông; `cancelled` / thiếu `id` / `start` rỗng bị bỏ; `limit` không nguyên → `RANGE_EVENTS_LIMIT`, không dương → `[]`; input rác không ném. `sampleRangeEvents`: nằm trong tuần của `today`, màu thuộc bảng, tất định |
| P5 | Schema query route mới: `listCalendarEventsQuerySchema` (`from`, `to` bắt buộc, `YYYY-MM-DD` có thật, năm 1900–2100 theo khuôn `projectDueDateSchema`; `tz` optional, dài tối đa 64) + refine `to` không trước `from` **và** số ngày không quá `CALENDAR_RANGE_MAX_DAYS`; `LIST_CALENDAR_EVENTS_QUERY_KEYS` | sửa `src/domain/validation.ts` + `.test.ts` | `feature-builder` | thiếu `from` / `to`; `2026-13-40`, `2026-02-30`, `26-1-1`, rỗng; năm 1899 / 2101; `to` trước `from`; đúng 42 ngày pass, 43 fail; `from` bằng `to` pass; `tz` vắng pass; key lạ bị bỏ |
| P6 | `getCalendarEventsInRange(userId, window, deps)` trong cùng file T020: tách phần dùng chung (kiểm scope → `getCalendar` → `events.list`) để `getTodayCalendarEvents` **không đổi hành vi**; bản mới dùng `maxResults = RANGE_EVENTS_LIMIT` + `toRangeCalendarEvents`. Giữ khuôn: kiểm scope trước khi nạp `googleapis`, `runWithDeadline` 10 s, `singleEvents` + `orderBy`, chỉ `primary`, chỉ trang đầu, log an toàn, không bao giờ ném | sửa `src/server/google/calendar-events.ts` + `.test.ts` | `google-integrator` | chưa có scope → `not_connected`, không gọi `getCalendar`; tham số `events.list` đúng (kiểu `Params$Resource$Events$List`, không `as unknown as`); `GoogleScopeMissingError` → `not_connected` không log; 403 / 500 → `error` + log một dòng không chứa token; quá hạn → `error` + abort; `items` vắng / sai kiểu → `ok` + `[]`; **test cũ của `getTodayCalendarEvents` xanh nguyên** |
| P7 | Route `GET /api/calendar/events?from=&to=&tz=`: `await connection()` → `getApiUserId()` (401 / 503) → `queryToObject` (key lặp → 400) → `safeParse` (400) → `tz` qua `isSupportedTimeZone` (rác → mặc định, **không** 400) → `rangeInTimeZone` → `import()` động `getCalendarEventsInRange` → 200 `{ events }` / 403 `calendar_not_connected` / 502; `handleUnexpected` | tạo `src/app/api/calendar/events/route.ts` + `route.test.ts` | `api-builder` | khuôn `api/calendar/today/route.test.ts`: `connection()` trước khi đọc phiên; 401 / 503 / 400 không nạp module Google; 200 body + hàm server nhận đúng userId / cửa sổ / tz; 400 cho thiếu `from`, thiếu `to`, `from` rác, `to` trước `from`, 43 ngày, `from` lặp, `to` lặp; `tz` rác / lặp vẫn 200; 403 kèm `code`; 502; 500 khi ném |
| P8 | Parser URL dùng chung server + client (khuôn `docs-params.ts`, không `"use client"`): `parseCalendarViewParam` (mặc định `week`; mảng khác 1 phần tử, rỗng, `year` → mặc định), `parseCalendarDateParam` (ngày có thật 1900–2100; thiếu / rác / lặp → `null`), `calendarPageTitle({ view, date })` **không đọc đồng hồ** (`date` null → "Lịch tuần này" / "Lịch tháng này"; có `date` → "Tuần 10/11 – 16/11/2026" / "Tháng 11/2026"), `calendarHref` | tạo `src/features/calendar/calendar-params.ts` + `.test.ts` | `feature-builder` | `?view=` 7 ca; `?date=` 6 ca; `calendarPageTitle` 4 tổ hợp + tuần vắt qua 2 tháng / 2 năm; **bất biến: chuỗi và mảng-1-phần-tử ra cùng tiêu đề**; `calendarHref` encode đúng, `date` null → không có `?date=` |
| P9 | Lớp dữ liệu client (khuôn `today-calendar-*`): `calendar-events-api.ts` (`calendarEventsUrl`, `fetchCalendarEvents`, guard hình dạng kèm `isEventColor` + kiểm `date` / `endDate`, `CalendarEventsRequestError`, `shouldRetryCalendarEvents`), `calendar-events-query.ts` (key `["calendar-range", { tz, from, to }]`, `staleTime` 5 phút, `enabled` chỉ khi không demo và đã cấp quyền), `calendar-events-state.ts` (6 trạng thái `demo / connect / loading / error / empty / list`, 403 `calendar_not_connected` → `connect`; `calendarErrorInfo`) | tạo `src/features/calendar/calendar-events-api.ts`, `calendar-events-query.ts`, `calendar-events-state.ts` + 3 `.test.ts` | `feature-builder` | api: URL 3 tham số đã encode; 403 giữ `status` + `code`; JSON hỏng / `events` sai kiểu / `color` lạ / `date` sai định dạng → lỗi hình dạng; abort ném lại `signal.reason`; `shouldRetry`. query: demo / chưa cấp quyền → `enabled` false; hai cửa sổ ra hai key, cùng cửa sổ ra key bằng nhau; tz nằm trong key. state: 6 trạng thái + refetch nền lỗi còn dữ liệu cũ → `list`; `canRetry` false với 401 / 4xx |
| P10 | Chuyển `CalendarConnectPrompt` sang `components/layout/calendar-connect-prompt.tsx` (nhận `title` / `description` optional như `DriveConnectPrompt`), `features/dashboard/today-calendar-states.tsx` re-export — tiền lệ `drive-connect-prompt.tsx`. Không đổi `today-calendar.tsx` | tạo `src/components/layout/calendar-connect-prompt.tsx`; sửa `src/features/dashboard/today-calendar-states.tsx` | `feature-builder` | không có test tự động cho `.tsx`; chịu trách nhiệm typecheck / lint / build xanh + grep không còn import đường dẫn cũ |
| P11 | Lưới (thuần trình bày, nhận props, không gọi hook dữ liệu): `event-chip.tsx` (vạch màu + giờ hoặc `ALL_DAY_LABEL` + tiêu đề 1 dòng), `day-cell.tsx` (số ngày, mờ khi không thuộc tháng, viền khi là hôm nay, `+N` khi còn sự kiện ẩn), `week-grid.tsx` / `month-grid.tsx` (7 cột, nhãn `T2…CN`; tháng 6 hàng cố định). **Key React ghép `cell.date` với `event.id`** | tạo `src/features/calendar/event-chip.tsx`, `day-cell.tsx`, `week-grid.tsx`, `month-grid.tsx` | `feature-builder` | không có test tự động; quyết định đã nằm ở P3. Chịu trách nhiệm 4 lệnh xanh |
| P12 | Nối dây: `use-calendar-events.ts` (`useSearchParams().getAll` → P8, neo ngày là `?date=` hoặc `useUI().today`, `calendarWindow`, `deviceTimeZone()`, `useQuery`, `calendarCells` + `eventsByDay`, chọn trạng thái), `calendar-toolbar.tsx` (Trước / Sau / Hôm nay + Tuần ⇄ Tháng, tất cả là `<Link href={calendarHref(...)}>`; "Hôm nay" trỏ URL không có `?date=`), `calendar-states.tsx` (khung chờ + khối lỗi có Thử lại + `CalendarConnectPrompt`), viết lại `calendar-view.tsx` (`<h1>` lấy `calendarPageTitle` + dòng phụ ghi cửa sổ thật, nhánh demo dùng `sampleRangeEvents` không gọi API + dòng chân, **giữ khối "Hạn chót hôm nay"**, bỏ `SAMPLE_EVENTS` và bỏ import chéo `EventList`), `generateMetadata` ở `page.tsx` dùng cùng `calendarPageTitle` | tạo `src/features/calendar/use-calendar-events.ts`, `calendar-toolbar.tsx`, `calendar-states.tsx`; sửa `src/features/calendar/calendar-view.tsx`, `src/app/(app)/calendar/page.tsx` | `feature-builder` | không có test tự động; **kiểm tay 10 URL** so `<title>` với `<h1>` và Network không có `/api/calendar/events` ở demo. Chịu trách nhiệm 4 lệnh xanh, `build` không ra `blocking-prerender-metadata-runtime` |
| P13 | Tài liệu: `04` (hai module domain mới, hàm mới của `time-zone` / `calendar-events`, nhánh `features/calendar/`, `components/layout/calendar-connect-prompt.tsx`, route mới), `06` (hàng `GET /api/calendar/events`: query, trần 42 ngày, 5 mã lỗi, ghi rõ `tz` không bao giờ 400 còn `from` / `to` thì có; `RangeEventsResponse`), `README.md`, mục 3 + đánh dấu tiêu chí mục 1 | sửa `docs/04-architecture.md`, `docs/06-api.md`, `docs/tasks/README.md`, `docs/tasks/T021-calendar-page.md` | tự làm | — |

**Thứ tự:** (P1 ∥ P2 ∥ P10) → (P3 ∥ P4 ∥ P5 ∥ P8) → (P6 ∥ P9 ∥ P11) → P7 → P12 → P13.

Ràng buộc cứng: P2 là phần duy nhất sửa `src/domain/types.ts`; P4 là phần duy nhất sửa `src/domain/calendar-events.ts`; P6 xong trước P7; P8 + P9 + P10 + P11 xong trước P12.

**Quyết định thiết kế đã chốt:**

- **D1 kiểu dữ liệu:** `CalendarRangeEvent extends CalendarEvent { date; endDate }`, `endDate` inclusive — kế thừa nên `CalendarEvent`, `SAMPLE_EVENTS` và thẻ Tổng quan không phải sửa.
- **D2 trần khoảng:** route nhận `from` / `to` dạng `YYYY-MM-DD`; trần `CALENDAR_RANGE_MAX_DAYS = 42` (đúng lưới tháng), rộng hơn thì 400. `RANGE_EVENTS_LIMIT = 250` cho cả `maxResults` lẫn lát cắt domain; chỉ trang đầu nên lịch quá dày sẽ mất phần đuôi cửa sổ (ghi vào `06`).
- **D3 `end.date` exclusive:** quy về inclusive **một chỗ duy nhất** (`toRangeCalendarEvents`); route, lưới và client không biết tới quy ước exclusive.
- **D4 lưới tháng 6 hàng cố định (42 ô):** chiều cao trang không nhảy khi đổi tháng, trần route trùng khít, hàm thuần đơn giản. Giá phải trả: tháng 2 bắt đầu đúng thứ Hai có một hàng toàn ngày tràn.
- **D5 `view` / `date` + tiêu đề:** mặc định `view=week`, neo ngày là hôm nay; tham số gửi lặp coi như không gửi (client dùng `getAll`). `calendarPageTitle` **không đọc đồng hồ**: `?date=` vắng thì tiêu đề là "Lịch tuần này" / "Lịch tháng này", có `?date=` mới ra tiêu đề cụ thể — nhờ vậy `<title>` khớp `<h1>` mà server không phải đoán múi giờ thiết bị. Cửa sổ thật hiện ở dòng phụ dưới `<h1>`.
- **D6 không dùng lại `EventList`:** nó là danh sách dọc có cột giờ, không nhét được vào ô lưới; vẽ `event-chip.tsx` riêng và bỏ luôn import chéo `calendar-view.tsx` sang `features/dashboard` hiện có.
- **D7 tuần bắt đầu thứ Hai:** nằm trong `startOfWeek` (`WEEK_START_DAY = 1`), tính bằng `Date.UTC` nên không phụ thuộc `TZ` của máy / CI.
- **D8 chép hay chia sẻ:** `CalendarEventsRequestError` + `calendarErrorInfo` chép lại trong `features/calendar` (tiền lệ ghi trong `today-calendar-state.ts`); `deviceTimeZone()` chuyển xuống `domain/time-zone.ts` vì đã có người gọi thứ hai.
- **D9 query key:** `["calendar-range", { tz, from, to }]` — không đưa `view` vào key (view chỉ đổi cách vẽ), nên tuần ⇄ tháng tự là hai key khác.

Rủi ro / phụ thuộc:
- **DST ở biên tuần / tháng:** cửa sổ 7 / 42 ngày không bằng n×24 h; `rangeInTimeZone` phải dùng `instantForWallClock` cho **cả hai** đầu. Zone nhảy giờ đúng 00:00 (Asia/Beirut, Africa/Cairo) từng là R1 của T020 nên P1 phải ghim test ở cả `from` và `to`. `addIsoDays` / `isoWeekday` tính bằng `Date.UTC`, **không** dùng `addDays` của `domain/dates.ts` (hàm đó đi qua giờ địa phương).
- **`cacheComponents` + `searchParams` trong `generateMetadata`:** `DynamicMarker` ở `app/(app)/layout.tsx` đã khai cho cả nhóm nên không sửa layout; vẫn phải chạy `next build` ở P12 và xác nhận không có `blocking-prerender-metadata-runtime`.
- **Key React trùng:** một sự kiện nhiều ngày xuất hiện ở nhiều ô với cùng `event.id`.
- **Chế độ demo không chạm Prisma / googleapis:** hai lớp chặn (`enabled` ở query, nhánh demo ở view); màu dữ liệu mẫu hiện có (`#4C91C9`, `#CB9840`) không nằm trong `EVENT_COLORS` nên `sampleRangeEvents` phải dùng màu trong bảng.
- **`<title>` lệch `<h1>`:** chỉ an toàn khi hai bên gọi cùng hàm với cùng input và hàm không đọc đồng hồ, nên P8 phải có test bất biến.
- **`<Suspense>`:** `use-calendar-events.ts` gọi `useViewer()`, trang `/calendar` không bọc sẵn nên `calendar-view.tsx` phải tự bọc phần thân.
- **Không hồi quy T020:** P1 và P6 đụng đường code của thẻ Tổng quan, nên điều kiện nội bộ là toàn bộ test cũ của `time-zone`, `calendar-events` (domain + server) và `api/calendar/today` xanh **không sửa một dòng**.
- **Không có test tự động cho `.tsx`** (`vitest.config.ts` chỉ lấy `*.test.ts`, môi trường node) nên mọi quyết định phải nằm trong hàm thuần P2 / P3 / P8 / P9.
- **Chưa cache / rate limit (T73):** mỗi lần đổi cửa sổ ngoài `staleTime` là một `events.list` thật.
- **Bất đối xứng mã lỗi có chủ ý:** `tz` sai thì im lặng về mặc định, `from` / `to` sai thì 400. Ghi rõ trong `06`.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-11-30) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `eb5d809` | +28 (`time-zone`: biên cửa sổ trùng mốc DST ở cả hai đầu, mốc lịch sử 2025) | ✅ | ✅ | ✅ | ✅ |
| P2 | `7ca9ee7` | +40 (`calendar-window`, có vòng lặp đổi `process.env.TZ` để chứng minh độc lập múi giờ máy) | ✅ | ✅ | ✅ | ✅ |
| P10 | `ad336f5` | 0 — vitest chỉ nhận `src/**/*.test.ts` (`environment: node`), không test `.tsx` | ✅ | ✅ | ✅ | ✅ |
| P3 | `e55e823` | +27 (`calendar-grid`, có ca 250 sự kiện × 42 ngày và kiểm không mutate input) | ✅ | ✅ | ✅ | ✅ |
| P4 | `e241738` | +40 (`calendar-events` 27 · `seed` 13) | ✅ | ✅ | ✅ | ✅ |
| P5 | `c2b075b` | +28 (`validation`) | ✅ | ✅ | ✅ | ✅ |
| P8 | `f6fc334` | +93 (`calendar-params`, có mutation-check và bất biến chuỗi vs mảng-1-phần-tử) | ✅ | ✅ | ✅ | ✅ |
| P6 | `826aa13` | +18 (`calendar-events` server, có bản kiểm log không chứa token) | ✅ | ✅ | ✅ | ✅ |
| P9 | `8b733db` | +103 (api 63 · query 12 · state 28) | ✅ | ✅ | ✅ | ✅ |
| P11 | `0e940bd` | 0 — không test `.tsx` | ✅ | ✅ | ✅ | ✅ |
| P7 | `5b61f52` | +29 (`route.test.ts`) | ✅ | ✅ | ✅ | ✅ |
| P12 | `cff26a6` | 0 — không test `.tsx`; kiểm tay 10 URL + mở thật ở chế độ demo | ✅ | ✅ | ✅ | ✅ |
| P13 | (commit này) | 0 — chỉ tài liệu | — | — | — | — |

Số test: 2181 (trước T021) → **2587**, +406.

Bốn lệnh chạy bằng `verifier` sau mỗi mốc gộp song song: P1+P2+P10 (2249 test), P3+P4+P5+P8 (2437), P6+P9+P11 (2558), P7 (2587), P12 (2587 — P12 không thêm test tự động). Mốc nào cũng xanh cả bốn lệnh. Trong build cuối, `/api/calendar/events` là `ƒ` và `/calendar` vẫn `◐ Partial Prerender`, không có cảnh báo `blocking-prerender-metadata-runtime`.

Ghi chú khi làm:
- P1 kiểm chứng thêm ngoài bộ test (theo đúng cách T020 đóng R1): so `rangeInTimeZone(d, d, zone)` với một cài đặt tham chiếu độc lập trên 418 múi giờ × mọi ngày 2024–2026 (~458.000 cửa sổ) — 0 ca lệch. File quét là file tạm, đã xoá.
- `deviceTimeZone()` **không** re-export từ `features/dashboard`: grep cho thấy chỉ có một nơi gọi, nên P12 import thẳng từ `@/domain/time-zone`.
- `rangeInTimeZone` là hàm total: `to` trước `from` → cửa sổ một ngày; ngày sai dạng → lấy đầu còn lại, cả hai sai → `1970-01-01`. Việc báo lỗi vẫn thuộc Zod ở P5, hàm domain chỉ là lưới an toàn.
- P5 chọn **không** `.strict()` cho `listCalendarEventsQuerySchema`, đúng lệ ba schema query sẵn có trong `validation.ts` (chỉ schema **body** mới strict); hàng bảo vệ thật là `queryToObject` ở route.
- P7 giữ được bất đối xứng "`tz` lặp → 200, `from`/`to` lặp → 400" bằng cách gọi `queryToObject` **hai lần** với hai tập key rời nhau. Hệ quả: nhánh `tz` của schema không bao giờ được dùng tới (giá trị `tz` không đi qua Zod) — giữ lại cho tài liệu và cho client.
- P12 tách hook làm hai (`useCalendarWindow` ngoài `<Suspense>`, `useCalendarEvents` trong) để tiêu đề và thanh điều hướng không nháy khi đổi cửa sổ; cả hai nói về cùng một cửa sổ vì hook thứ hai **nhận** tham số chứ không đọc URL lần nữa.
- Chưa kiểm được trên trình duyệt ở chế độ `configured`: lời mời kết nối, khung chờ, khối lỗi và cửa sổ trống mới chỉ có unit test của `calendarViewState` bảo đảm (xem mục 7).

## 4. Review code

Reviewer đã chạy (song song trên `git diff develop...HEAD`): `layer-reviewer`, `typescript-reviewer`, `security-reviewer`.
Cả ba đều kết luận **không có CRITICAL, không có HIGH**. 18 phát hiện sau khi gộp và bỏ trùng.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `domain/calendar-events.ts` `timedRange` | Phép "kết thúc đúng 00:00 địa phương thì lùi một ngày" so **nhãn** `formatTimeInZone(...) === "00:00"` nên sai ở ngày DST. Asia/Beirut 2025-03-30 (ngày bắt đầu lúc 01:00 vì 00:00 không tồn tại): sự kiện kết thúc `2025-03-29T22:00:00Z` đúng lúc ngày 30/03 bắt đầu nhưng nhãn là "01:00" → không lùi → hiện thừa ở ô 30/03. America/Havana 2025-11-02 (nửa đêm lặp): sự kiện kết thúc `2025-11-02T05:00:00Z` có nhãn "00:00" → lùi → **mất** khỏi ô 02/11 dù nó phủ 00:00–01:00 của ngày đó | typescript |
| R2 | MEDIUM | `features/calendar/calendar-params.ts:29` | `CALENDAR_VIEW_LABEL` ("Tuần" / "Tháng") nằm trong feature, trong khi quy ước là nhãn theo enum lấy từ `domain/labels.ts` (tiền lệ: `docs-params.ts` import `DOC_KIND_LABEL`) | layer |
| R3 | MEDIUM | `domain/calendar-grid.ts` `eventsByDay`, `features/calendar/event-chip.tsx` | Sự kiện **có giờ** kéo dài nhiều ngày hiện ở ô giữa với nhãn giờ bắt đầu ("22:00") dù hôm đó nó chạy cả ngày, và bị xếp theo chuỗi "22:00" nên rơi xuống dưới các sự kiện buổi sáng. Ô giữa không biết mình ở phần nào của sự kiện | typescript |
| R4 | MEDIUM | `app/api/calendar/events/route.ts`, `server/google/calendar-events.ts` | Chưa rate limit, chưa cache: mỗi request hợp lệ tốn 1 truy vấn scope + 1 lần lấy / refresh token + 1 `events.list`. Route không truyền `request.signal` xuống nên request bị client huỷ vẫn chạy hết (tối đa 10 s). Quota Google là của project chung nên một user lạm dụng có thể làm 502 lan sang `/api/calendar/today` | security |
| R5 | LOW | `features/calendar/day-cell.tsx:20`, `calendar-states.tsx:26` | `CELL_MIN_HEIGHT` và `SKELETON_CELL_HEIGHT` là hai bản chép chuỗi class giống hệt, chỉ có comment giữ đồng bộ; lệch một bên thì lưới giật chiều cao khi dữ liệu về | layer (P12 cũng tự ghi nhận) |
| R6 | LOW | `domain/validation.ts:285`, `domain/time-zone.ts:15` | Số 64 có hai hằng: `TIME_ZONE_MAX_LENGTH` (mới) và `MAX_TIME_ZONE_LENGTH` (sẵn có, không export) | layer |
| R7 | LOW | `features/calendar/use-calendar-events.ts` | `deviceTimeZone()` chạy mỗi lần render, dựng một `Intl.DateTimeFormat` mới (~34 KB native mỗi cái theo chính ghi chú của `time-zone.ts`) chỉ để làm query key | typescript |
| R8 | LOW | `features/calendar/calendar-events-api.ts:62-69` | Guard `isIsoDate` chỉ kiểm regex nên `"2026-99-99"` lọt qua; lưới chuẩn hoá bằng `Date.UTC` nên sự kiện rơi vào ngày lạ thay vì bị từ chối | typescript |
| R9 | LOW | `features/calendar/calendar-states.tsx:38-40` | Khung chờ có `role="status"` nhưng chứa `WeekdayHeader` với `sr-only` "Thứ Hai…Chủ nhật", nên trình đọc màn hình đọc cả bảy thứ mỗi lần vào vùng trạng thái | typescript |
| R10 | LOW | `features/calendar/calendar-events-query.ts:20` | `calendarRangeQueryKey<P>` không ràng buộc `P`, nhận mọi thứ làm phần hai của key | typescript |
| R11 | LOW | `features/calendar/week-grid.tsx:19`, `calendar-toolbar.tsx:19`, `calendar-states.tsx:70` | Chữ tiếng Việt theo `CalendarView` viết cứng rải rác: `CALENDAR_WEEKDAYS`, `DIRECTION_LABEL`, `EMPTY_WINDOW_MESSAGE` | layer |
| R12 | LOW | `docs/04-architecture.md` dòng `seed.ts` và dòng `features/dashboard` | Dòng `seed.ts` chưa nhắc `sampleRangeEvents`; mô tả `today-calendar-states.tsx` vẫn nói "lời mời kết nối Calendar" trong khi file giờ chỉ re-export | layer |
| R13 | LOW | `features/calendar/calendar-params.ts`, `domain/validation.ts` | `?date=` nhận tới 2100 nhưng cửa sổ dựng từ nó có thể vượt biên và bị route trả 400: `?view=month&date=2100-12-15` → `to=2101-01-09` → 400, giao diện hiện "Yêu cầu không hợp lệ" không có nút thử lại | typescript |
| R14 | LOW | `app/api/calendar/events/route.ts` `timeZoneFromQuery`, `domain/time-zone.ts` | `?tz=` được gửi **nguyên chuỗi client** (không canonical) xuống `events.list`; `asia/saigon` hay `US/Pacific` qua được `isSupportedTimeZone` nhưng Google có thể từ chối → 502 thay vì về mặc định. T020 đã biết và cố ý (canonical của ICU là bí danh cũ) | security + typescript |
| R15 | LOW | `domain/calendar-events.ts` `toSortable`, `features/calendar/event-chip.tsx` | `summary` / `location` do người mời đặt, ra client không giới hạn độ dài và không lọc ký tự điều khiển hai chiều (U+202E…) — gây phình phản hồi và đánh lừa thị giác, **không** phải XSS (React escape cả text lẫn thuộc tính) | security |
| R16 | LOW | `domain/calendar-events.ts` `timedRange` | Nhãn chỉ có phút nên `end = 00:00:30` cũng bị lùi một ngày (hệ quả cùng gốc với R1) | typescript |
| R17 | LOW | `server/http.ts:66-73` (ngoài diff) | `handleUnexpected` log cả `message` và `stack`; hiện không có đường nào đưa lỗi gaxios tới đó, nhưng là điểm cần nhớ nếu sau này thêm bước gọi Google ngoài `readCalendarEvents` | security |
| R18 | LOW | `features/calendar/calendar-events-{api,query,state}.ts` | Mức chép từ `features/dashboard/today-calendar-*` (lỗi, thông điệp, `shouldRetry`) — reviewer đánh giá **còn chấp nhận được** (mới 2 bản, có tiền lệ ghi trong `today-calendar-state.ts`, không có lớp trung gian hợp lệ để đặt chung), nhưng chưa có mốc nào nói khi nào phải tách | layer |

**Đính chính của người gom:** mục 3 ghi "test cũ xanh không sửa một dòng". Đúng với `time-zone.test.ts` và `calendar-events.test.ts` (domain), nhưng `server/google/calendar-events.test.ts` có đổi một helper (`expectSafeSingleLog` nay bọc `expectSafeLog`) — nội dung kiểm tra không đổi, song lời ghi ban đầu chặt hơn thực tế.

## 5. Fix bug

Không có CRITICAL / HIGH nên không có gì bắt buộc. Sửa cả 4 MEDIUM trong phạm vi (R1 sửa code, R2 sửa code,
R3 ghi hạn chế, R4 chuyển T73) và 7 LOW nhỏ; 7 LOW còn lại ghi vào "việc để sau". Hai nhóm chạy song song,
khác file hoàn toàn: nhóm `domain/` (R1, R16, R6, R3) và nhóm `labels.ts` + `features/calendar/` (R2, R5, R7–R11).

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | **đã sửa.** Tái hiện được cả hai ca trước khi sửa (TDD, test đỏ thật): Beirut ra `endDate = 2025-03-30` (đúng phải `03-29`), Havana ra `2025-11-01` (đúng phải `11-02`). `domain/time-zone.ts` xuất thêm `startOfDayInTimeZone(date, tz)` và gom việc quy nửa đêm về **một** hàm private mà `rangeInTimeZone` / `dayRangeInTimeZone` cùng dùng; `timedRange` nay so **mốc thật** (`endsWhenDayBegins`) thay vì so nhãn `"00:00"` | `3d1d9e4` |
| R2 | **đã sửa.** `CALENDAR_VIEW_LABEL` chuyển sang `domain/labels.ts` (`labels.ts` import type `CalendarView` từ `domain/calendar-window.ts` — domain → domain, không tạo vòng) | `3d1d9e4` |
| R3 | **ghi hạn chế, không đổi hành vi.** JSDoc của `eventsByDay` nay nói rõ ô giữa / ô cuối của sự kiện **có giờ** nhiều ngày vẫn mang giờ bắt đầu của ngày đầu và được xếp theo chuỗi đó. Sửa đúng cần một kiểu riêng "sự kiện trong một ô" → việc để sau | `3d1d9e4` |
| R4 | **bỏ qua: thuộc T73.** Rate limit + cache cho cả hai route calendar đã nằm trong phạm vi T73; reviewer cũng kết luận rủi ro không cao hơn mức "để sau". Ghi vào việc để sau kèm ý truyền `request.signal` xuống `runWithDeadline` | — |
| R5 | **đã sửa.** `CELL_MIN_HEIGHT` ở `day-cell.tsx` nay export, khung chờ dùng lại; bỏ bản chép `SKELETON_CELL_HEIGHT` | `3d1d9e4` |
| R6 | **đã sửa.** `MAX_TIME_ZONE_LENGTH` của `time-zone.ts` nay export và `validation.ts` dùng lại; bỏ hằng trùng. Thông điệp Zod không đổi | `3d1d9e4` |
| R7 | **đã sửa.** `const [timeZone] = useState(deviceTimeZone)` — `useState` chứ không `useMemo` vì `useMemo` chỉ là gợi ý, không bảo đảm giữ nguyên chuỗi dùng làm query key | `3d1d9e4` |
| R8 | **đã sửa.** Guard dùng `projectDueDateSchema` thay cho regex, nên chặn cả ngày không có thật lẫn năm ngoài 1900–2100 (trùng khít luật `from`/`to` của route) | `3d1d9e4` |
| R9 | **đã sửa.** `WeekdayHeader` nhận `decorative?: boolean`; khung chờ dùng `<WeekdayHeader decorative />` nên trình đọc màn hình không đọc lại bảy thứ trong vùng `role="status"` | `3d1d9e4` |
| R10 | **đã sửa.** Bỏ generic, thêm `CalendarRangeKey { tz, from, to }`; giá trị key không đổi | `3d1d9e4` |
| R11 | **đã sửa một phần, có chủ ý.** Chuyển sang `labels.ts`: `CALENDAR_WEEKDAYS`, `CALENDAR_DIRECTION_LABEL`. Giữ tại chỗ: `CALENDAR_CURRENT_WINDOW_TITLE` và `EMPTY_WINDOW_MESSAGE` (câu văn của riêng một màn hình, đúng tiền lệ `DOCS_LIBRARY_TITLE` ở `docs-params.ts`), `CALENDAR_VIEWS` / `DEFAULT_CALENDAR_VIEW` (không phải nhãn mà là tập giá trị `?view=` hợp lệ) | `3d1d9e4` |
| R12 | **đã sửa.** Hai dòng lỗi thời trong `docs/04-architecture.md` (`seed.ts` chưa nhắc `sampleRangeEvents`; mô tả `today-calendar-states.tsx` vẫn nói "lời mời kết nối" thay vì "re-export") | `3d1d9e4` |
| R13 | **bỏ qua: để sau.** Thu hẹp năm của `?date=` hoặc nới `from`/`to` cho riêng route. Chỉ xảy ra sát biên 2100, chưa đáng đánh đổi | — |
| R14 | **ghi tài liệu.** `?tz=` không canonical (`asia/saigon`, `US/Pacific`) có thể bị Google từ chối → 502. T020 đã cố ý không canonical hoá (canonical của ICU là bí danh cũ). Ghi vào `docs/06-api.md` | `3d1d9e4` |
| R15 | **bỏ qua: để sau.** Cắt độ dài `title` / `subtitle` và lọc ký tự hai chiều — phải làm ở `toSortable`, tức đụng cả đường code của thẻ T020, nên tách ra khỏi nhiệm vụ này. Không phải XSS (React escape cả text lẫn thuộc tính) | — |
| R16 | **đã sửa** theo R1: `end = 00:00:30` không còn bị lùi một ngày, có test ghim | `3d1d9e4` |
| R17 | **bỏ qua: ngoài phạm vi.** `server/http.ts` không nằm trong diff; hiện không có đường nào đưa lỗi gaxios tới `handleUnexpected` | — |
| R18 | **chấp nhận, có đặt mốc.** Mức chép từ `features/dashboard/today-calendar-*` còn hợp lý (2 bản, có tiền lệ). Mốc tách: khi có bản thứ ba, hoặc khi một lần sửa lỗi phải chạm cả hai bản | — |

**Phát sinh khi sửa (chưa xử lý, ngoài phạm vi file được sửa):** `features/dashboard/use-today-calendar.ts` có **đúng** lỗi R7 — `deviceTimeZone()` gọi thẳng trong thân hook. Đây là hai nơi gọi duy nhất của hàm đó trong repo. Ghi vào việc để sau.

Kết quả 4 lệnh sau khi sửa (`verifier`): cả bốn xanh — 87 file test, **2617** test (2587 → 2617, +30: `time-zone` +8, `calendar-events` +5, `labels` +7 (file mới), `calendar-events-api` +9, `calendar-events-query` +1). `/api/calendar/events` là `ƒ`, `/calendar` vẫn `◐ Partial Prerender`, không có cảnh báo `blocking-prerender-metadata-runtime`.

## 6. Review lại

**Vòng 1** — cùng ba reviewer của bước 4, chạy lại trên đúng diff của bước 5 (`git diff 0b84d30..HEAD`, một commit `3d1d9e4`).
Kết quả: **không còn CRITICAL / HIGH, và cũng không có MEDIUM mới**. Chỉ còn 5 phát hiện LOW, ghi lại dưới đây và đưa sang "việc để sau".

| Reviewer | Kết luận |
|---|---|
| `typescript-reviewer` | Bản sửa R1 **đúng**. Tự kiểm chứng độc lập: `startOfDayInTimeZone` quét vét cạn mọi zone của `Intl.supportedValuesOf("timeZone")` × mỗi ngày 2024–2026 (**458.128 ca**) — với mọi ngày D, mốc trả về nằm trong D và 1 giây trước đó nằm trong D−1: **0 ca sai**. Hai ca gốc kiểm lại: Beirut 30/03/2025 → `2025-03-29T22:00:00Z` (mốc nhảy giờ), Havana 02/11/2025 → `2025-11-02T04:00:00Z` (lần 00:00 đầu). R7, R8, R10, R5, R9, R2, R11, R6 đều đúng; không hồi quy T020 |
| `layer-reviewer` | Chiều lớp đúng, **không vòng import** (`labels.ts` chỉ `import type` từ `calendar-window.ts`); không còn bản chép nào của `CELL_MIN_HEIGHT` / `TIME_ZONE_MAX_LENGTH`; tài liệu `04` / `06` khớp code sau khi sửa; `git diff --stat` trên `features/dashboard`, `app/`, `components/` **rỗng** (không hồi quy ngoài ý muốn) |
| `security-reviewer` | **Không phát hiện mới.** Guard mới chặt hơn regex cũ (tập con thật sự); `MAX_TIME_ZONE_LENGTH` dùng chung không nới lỏng gì; `Date.parse` trên chuỗi Google không ném / không treo; `import type` không kéo runtime vào bundle; không `console.log`, không scope, route hay xử lý token mới |

5 phát hiện LOW còn lại (không chặn merge, đưa sang mục 7):

| # | Mức | Nội dung |
|---|---|---|
| R19 | LOW | Guard của `calendar-events-api.ts` dùng `projectDueDateSchema` — tên gây hiểu nhầm trong feature lịch, và nó chặn luôn năm ngoài 1900–2100 nên một sự kiện sát rìa lịch làm **cả** phản hồi bị coi là sai hình dạng. Không có hồi quy thật vì route cũng dùng chính schema đó cho `from`/`to`. Nên export `calendarDateSchema` rồi dùng tên đó |
| R20 | LOW | Múi giờ thiết bị nay chốt một lần mỗi lần mount ở trang Lịch (`useState`) nhưng thẻ T020 vẫn đọc mỗi render — đổi múi giờ máy giữa phiên mà không tải lại trang thì hai chỗ lệch nhau |
| R21 | LOW | `CELL_MIN_HEIGHT` là hằng export từ một file `.tsx` có component (Fast Refresh trong dev có thể reload cả trang khi sửa file đó); `CalendarGridSize` và `CalendarView` là hai tên cho cùng một union |
| R22 | LOW | Ranh giới "nhãn của control" (đi `labels.ts`) và "câu của một màn hình" (ở lại feature) hợp lý nhưng mong manh — nên ghi tiêu chí thành một câu trong comment của `labels.ts` |
| R23 | LOW | Cột "Commit" ở mục 5 ban đầu ghi hai loại commit trong khi thực tế chỉ có một — **đã sửa** thành `3d1d9e4` |

## 7. Final

**Tóm tắt:**

Trang `/calendar` nay vẽ lưới **tuần** (7 ô, bắt đầu thứ Hai) và **tháng** (6×7 = 42 ô cố định) với sự kiện thật từ
Google Calendar, thay `SAMPLE_EVENTS`. Cửa sổ đang xem nằm hết trong URL (`?view=` / `?date=`) nên chia sẻ, tải lại
và nút Lùi của trình duyệt đều đúng; `<title>` tab luôn khớp `<h1>` nhờ một parser dùng chung cho server và client
và một hàm tiêu đề **không đọc đồng hồ**. Route mới `GET /api/calendar/events` đọc lịch `primary` trong khoảng tối
đa 42 ngày; không thêm scope Google nào (`calendar.readonly` đã có từ T020), không đụng Prisma.

17 commit, 43 file, +5373 / −159 dòng. Số test 2181 → **2617** (+436).

Ba việc đáng ghi lại:
1. **Lỗi DST do review bắt được (R1).** Phép "sự kiện kết thúc đúng 00:00 thì không tính sang ngày sau" ban đầu so
   **nhãn** `"00:00"`. Nhãn sai ở ngày chuyển giờ: Asia/Beirut 30/03/2025 bắt đầu lúc nhãn "01:00" (00:00 không tồn
   tại) nên sự kiện bị hiện thừa một ô; America/Havana 02/11/2025 có **hai** mốc mang nhãn "00:00" nên sự kiện bị
   **mất** một ô. Bản sửa so mốc thật qua `startOfDayInTimeZone`, và gom việc quy nửa đêm về một đường dùng chung
   với `rangeInTimeZone`. Kiểm chứng độc lập: quét vét cạn mọi múi giờ × mỗi ngày 2024–2026 (458.128 ca), 0 ca sai.
   Đây là cùng một họ lỗi với R1 của T020 — lần thứ hai liên tiếp, nên mọi phép so giờ ở vùng này từ nay nên so mốc.
2. **Tiêu đề không đọc đồng hồ (D5).** Server không biết múi giờ thiết bị, nên khi URL chưa có `?date=` thì tiêu đề
   chỉ nói "Lịch tuần này" / "Lịch tháng này"; cửa sổ ngày cụ thể hiện ở dòng phụ dưới `<h1>`. Đó là cách duy nhất
   giữ `<title>` khớp `<h1>` ở cả 10 URL kiểm thử mà không phải đoán "hôm nay".
3. **Bất đối xứng mã lỗi có chủ ý.** `?tz=` sai / gửi lặp → về `Asia/Ho_Chi_Minh` và vẫn 200 (giữ lệ T020); `from` /
   `to` sai / gửi lặp → 400. Route gọi `queryToObject` hai lần với hai tập key rời nhau để làm được điều đó.

**Tiêu chí nghiệm thu:** 8/9 đạt (đánh dấu ở mục 1).

- Tiêu chí 1 (lưới vẽ sự kiện thật ở chế độ `configured`): **người dùng tự mở `/calendar` kiểm ngày 2026-12-01** rồi
  cho phép merge. Claude không tự dựng được vì cần một phiên Google thật.
- Tiêu chí 6 (chưa cấp quyền → lời mời kết nối): ⏳ **chưa kiểm được và sẽ còn tồn lại** — tài khoản dev đã có sẵn
  scope `calendar.readonly` nên không dựng được trạng thái đó mà không thu hồi quyền. Những gì đã kiểm thay cho nó:
  29 test route (đủ 200 / 400 / 401 / 403 / 502 / 503), 28 test chọn trạng thái, và chính component lời mời là bản
  đã chạy thật từ T020, chỉ chuyển chỗ và thêm hai prop. Giống tình huống cuối T020.

**Tài liệu đã cập nhật:** `04-architecture.md` (hai module domain mới, hàm mới của `time-zone` / `calendar-events`,
nhánh `features/calendar/`, `calendar-connect-prompt.tsx`, route mới, nhãn lịch trong `labels.ts`),
`06-api.md` (hàng `GET /api/calendar/events`), `docs/tasks/README.md`. Không đụng `02-google-cloud.md`: không thêm scope.

**Merge vào develop:** commit `6dd6117`, ngày 2026-12-01

**Sheet nhiệm vụ:** dòng T38 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- Kiểm trên trình duyệt ở chế độ `configured` với phiên Google thật: lưới tuần / tháng vẽ sự kiện thật, lời mời kết
  nối khi chưa cấp quyền, khung chờ và khối lỗi (hai tiêu chí ⏳ ở trên).
- **R3** — sự kiện **có giờ** kéo dài nhiều ngày: ô giữa / ô cuối vẫn mang giờ bắt đầu của ngày đầu và được xếp theo
  chuỗi đó. Sửa đúng cần một kiểu riêng "sự kiện trong một ô" (ô đầu / giữa / cuối). Hạn chế đã ghi trong JSDoc của
  `eventsByDay`.
- **R4** — rate limit + cache cho **cả hai** route calendar (T73); kèm ý truyền `request.signal` xuống
  `runWithDeadline` để request bị client huỷ không chạy hết 10 s trên server.
- **R19** — export `calendarDateSchema` rồi dùng thay `projectDueDateSchema` trong guard của `calendar-events-api.ts`
  (tên đúng ngữ nghĩa hơn; hiện nó cũng chặn năm ngoài 1900–2100 nên một sự kiện sát rìa lịch làm cả phản hồi bị coi
  là sai hình dạng).
- **R20** — `features/dashboard/use-today-calendar.ts` vẫn gọi `deviceTimeZone()` mỗi render (đúng lỗi R7 đã sửa ở
  trang Lịch); hai nơi nay dùng hai chính sách khác nhau.
- **R13** — `?date=` sát biên 2100 dựng ra cửa sổ vượt 1900–2100 và bị route trả 400, giao diện hiện "Yêu cầu không
  hợp lệ" không có nút thử lại.
- **R15** — cắt độ dài và lọc ký tự điều khiển hai chiều cho `title` / `subtitle` của sự kiện (phải làm ở `toSortable`
  nên đụng cả đường code thẻ T020).
- **R21 / R22** — dọn nhỏ: `CELL_MIN_HEIGHT` nên ra file riêng thay vì export từ file có component; gộp
  `CalendarGridSize` với `CalendarView`; ghi tiêu chí "nhãn đi `labels.ts`, câu của màn hình ở lại feature".
- **R18** — mốc tách phần chép giữa `features/calendar/*` và `features/dashboard/today-calendar-*`: khi có bản thứ ba,
  hoặc khi một lần sửa lỗi phải chạm cả hai bản.
- Lịch quá dày: chỉ trang đầu (`maxResults = 250`, bỏ `nextPageToken`) nên mất các ngày **cuối** cửa sổ.
- Chưa có xem theo ngày, chưa bấm được vào sự kiện để mở trên Google Calendar, `+N` mới chỉ là con số.
