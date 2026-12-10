# T038 · Phân trang `events.list` cho lưới Lịch tuần / tháng

| | |
|---|---|
| Nhánh | `fix/T038-calendar-events-pagination` |
| Tạo từ | `develop` @ `241240c` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T88** "Lịch: phân trang events.list (lịch dày đang mất các ngày cuối cửa sổ)".

## 1. Docs – yêu cầu

**Bối cảnh:** `getCalendarEventsInRange` (`src/server/google/calendar-events.ts`, T021) gọi `events.list` **một lần** với `maxResults = RANGE_EVENTS_LIMIT = 250` và bỏ `nextPageToken`. Mặt nạ `fields` (`CALENDAR_EVENT_FIELDS`) cũng không xin `nextPageToken`, nên Google không trả nó. Vì `orderBy: "startTime"`, lịch có hơn 250 sự kiện trong cửa sổ 42 ngày sẽ mất các ngày **cuối** cửa sổ mà không báo gì.

**Mục tiêu:** lưới tuần / tháng hiện đủ sự kiện của cả cửa sổ cho lịch dày, bằng cách đọc tiếp các trang theo `nextPageToken`, có trần an toàn; khi chạm trần thì giao diện nói rõ là danh sách bị cắt.

**Phạm vi:**
- Server: `getCalendarEventsInRange` đọc nhiều trang (`pageToken`), cỡ trang `RANGE_EVENTS_PAGE_SIZE = 250`, tối đa `RANGE_EVENTS_MAX_PAGES = 8` trang → trần tổng `RANGE_EVENTS_LIMIT = 2000` (= cỡ trang × số trang, dùng chung cho lát cắt domain). Tất cả các trang nằm trong hạn tổng 10 s sẵn có và cùng một `signal`.
- Mặt nạ `fields` thêm `nextPageToken`.
- Kết quả range mang thêm `truncated: boolean` (`true` khi đã đọc đủ `RANGE_EVENTS_MAX_PAGES` trang mà Google vẫn còn `nextPageToken`). `GET /api/calendar/events` trả `{ events, truncated }`.
- Một trang bất kỳ lỗi / quá hạn → cả lần đọc là `error` (502) như hiện nay; không trả nửa chừng. `nextPageToken` lặp lại hoặc rỗng → dừng (trần số trang chặn vòng lặp vô hạn).
- Client (`features/calendar/calendar-events-api.ts`) kiểm `truncated` (thiếu → `false` để tương thích; sai kiểu → phản hồi sai hình dạng). Trang Lịch hiện một dòng ghi chú nhỏ khi `truncated` (sau R7: "Lịch quá dày: chỉ hiện tối đa 2000 sự kiện đầu của khoảng này"), chữ đặt trong `domain/labels.ts`.
- Chế độ demo không đổi.

**Ngoài phạm vi:**
- `GET /api/calendar/today` / `getTodayCalendarEvents`: thẻ chỉ hiện tối đa 20 dòng nên vẫn một trang (chỉ thêm `nextPageToken` vào mặt nạ là vô hại).
- Lịch phụ ngoài `primary`, cache / rate limit (T73), sửa nhãn sự kiện nhiều ngày và "+N" (dòng T89).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] AC1 · Google trả 3 trang (token A → B → hết): `getCalendarEventsInRange` gọi `events.list` 3 lần, lần 2 / 3 mang đúng `pageToken`, mọi tham số khác (cửa sổ, `singleEvents`, `orderBy`, `timeZone`, `fields`, `maxResults = 250`) giữ nguyên, cùng `signal`; kết quả gộp đủ sự kiện của cả 3 trang, `truncated: false`.
- [x] AC2 · Google luôn trả `nextPageToken`: dừng sau đúng 8 lần gọi, `truncated: true`, số sự kiện ≤ 2000.
- [x] AC3 · Trang 2 ném lỗi (hoặc treo quá hạn tổng) → `error`, log một dòng an toàn như cũ; `invalid_grant` ở trang 2 → `not_connected`.
- [x] AC4 · `nextPageToken` rỗng hoặc trùng token vừa gửi → dừng, không gọi thêm.
- [x] AC5 · `CALENDAR_EVENT_FIELDS` có `nextPageToken`; `getTodayCalendarEvents` vẫn gọi đúng một lần, không gửi `pageToken`.
- [x] AC6 · Route `GET /api/calendar/events` trả `data.truncated` đúng theo kết quả server; các mã 400 / 401 / 403 / 502 / 503 không đổi.
- [x] AC7 · Client: phản hồi thiếu `truncated` → coi là `false`; `truncated` không phải boolean → lỗi phản hồi sai hình dạng; trang Lịch hiện dòng ghi chú khi `truncated`, không hiện khi `false`.
- [x] AC8 · `toRangeCalendarEvents` mặc định cắt ở 2000 (trần mới), test cũ về thứ tự / lọc vẫn xanh.
- [x] AC9 · typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 06 API (`GET /api/calendar/events`: bỏ câu "chỉ trang đầu", thêm `truncated`, trần 2000), 04 kiến trúc nếu có nhắc giới hạn trang đầu.

## 2. Kế hoạch từng phần

(Agent `planner` không có trong phiên này; kế hoạch do Claude lập từ đọc code.)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Hằng mới `RANGE_EVENTS_PAGE_SIZE = 250`, `RANGE_EVENTS_MAX_PAGES = 8`, `RANGE_EVENTS_LIMIT = 2000`; `CALENDAR_EVENT_FIELDS` thêm `nextPageToken`; `RangeEventsResponse` thêm `truncated: boolean` | `src/domain/calendar-events.ts`, `src/domain/types.ts` (+ test) | `feature-builder` | trần mặc định 2000 của `toRangeCalendarEvents`; mặt nạ có `nextPageToken`; quan hệ LIMIT = PAGE_SIZE × MAX_PAGES |
| P2 | Vòng đọc nhiều trang cho range trong `readCalendarEvents` (spec range có `maxPages`, today giữ 1 trang); `RangeEventsResult` ok mang `truncated`; dừng khi token rỗng / trùng; cập nhật JSDoc "giới hạn đã biết" | `src/server/google/calendar-events.ts` (+ test) | `google-integrator` | AC1–AC5, kèm đột biến: bỏ `pageToken`, bỏ trần trang, bỏ kiểm token trùng |
| P3 | Route trả `{ events, truncated }` | `src/app/api/calendar/events/route.ts` (+ test) | `api-builder` | AC6 |
| P4 | Client kiểm `truncated` (thiếu → false); hook / view đưa cờ xuống; dòng ghi chú ở trang Lịch; chữ trong `domain/labels.ts` | `src/features/calendar/calendar-events-api.ts`, `use-calendar-events.ts`, `calendar-view.tsx`, `src/domain/labels.ts` (+ test `.test.ts` / `.test.tsx`) | `feature-builder` | AC7 |
| P5 | Cập nhật docs 06 (và 04 nếu có) | `docs/06-api.md` | tự làm | — |

Thứ tự: P1 → P2 → P3 → P4 → P5 (P3 và P4 cùng phụ thuộc P1–P2, khác file nên có thể song song).

Rủi ro / phụ thuộc:
- 8 trang trong hạn tổng 10 s: mỗi trang thường vài trăm ms; quá hạn thì `error` như hiện nay (không tệ hơn trước cho lịch thưa vì lịch thưa chỉ 1 trang).
- Phản hồi tối đa 2000 sự kiện (~400 KB JSON) cho tháng cực dày: chấp nhận.
- `toSortedEvents` xếp sự kiện cả ngày lên trước rồi mới cắt; với trần mới, số sự kiện thô ≤ 2000 nên lát cắt không bỏ gì.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-09) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `22b75fd` | domain: PAGE_SIZE / MAX_PAGES / LIMIT = 2000, mặt nạ có `nextPageToken` (đột biến: bỏ token khỏi mặt nạ, MAX_PAGES = 1, LIMIT = 250 → đỏ). Server: `maxResults` đổi sang `RANGE_EVENTS_PAGE_SIZE` để P1 xanh một mình. `truncated` trong `RangeEventsResponse` dời sang P3 (thêm sớm thì route lỗi kiểu) | ✅ | ✅ | ✅ 4285 | ✅ |
| P2 | `fb53afd` | server: đọc theo `pageToken`, tối đa 8 trang, `truncated` ở kết quả range; today giữ một trang. 15 test mới (AC1–AC5 + biên). Đột biến: bỏ `pageToken`, bỏ trần trang, bỏ kiểm token trùng, `truncated` luôn false, bỏ `throwIfAborted` giữa trang → đều đỏ | ✅ | ✅ | ✅ 4300 | ✅ |
| P3 | `fb23792` | route trả `{ events, truncated }`, `RangeEventsResponse.truncated`; 2 test route mới (true / false giữ khoá). Đột biến `truncated: false` cứng → đỏ | ✅ | ✅ | ✅ 4330 | ✅ |
| P4 | `576c9c1` | client: `truncated` vắng → false, sai kiểu → lỗi hình dạng; `calendarTruncated` (hàm thuần); ghi chú ở trang Lịch, chuỗi `CALENDAR_TRUNCATED_NOTE` trong `labels.ts`; `calendar-view.test.tsx` mới (jsdom). Đột biến: bỏ kiểm kiểu, luôn ẩn ghi chú → đỏ. Ghi nhận: lớp chặn `calendarTruncated` theo trạng thái thừa trên giao diện (lưới không vẽ ở lỗi / tải), chỉ test thuần phủ | ✅ | ✅ | ✅ 4330 | ✅ |
| P5 | `08c8e46` | docs 06 (`GET /api/calendar/events`: `truncated`, trần 2000, bỏ "chỉ trang đầu"), 02 (giới hạn Calendar), 04 (cây file) | — | — | — | — |

## 4. Review code

Reviewer đã chạy: `layer-reviewer`; `typescript-reviewer` + `security-reviewer` không có trong phiên nên một agent `general-purpose` đóng hai vai (diff đụng `src/server/google`, `src/app/api`).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `docs/04-architecture.md:65` | Còn ghi `RANGE_EVENTS_LIMIT = 250`, mâu thuẫn dòng 45 (giờ là 2000) | layer |
| R2 | LOW | `docs/tasks/README.md` dòng T038 | Trạng thái `3-build` lệch file nhiệm vụ (`4-review`) | layer |
| R3 | LOW | file nhiệm vụ mục 1 | AC1–AC9 chưa đánh dấu | layer |
| R4 | LOW | `src/server/google/calendar-events.ts:163-222` | `readCalendarEvents` > 50 dòng (phần lớn là comment); có thể tách vòng phân trang | layer |
| R5 | LOW | `src/server/google/calendar-events.ts:198-207` | Trang 8 có token mà phía sau rỗng → `truncated: true` báo dư (không mất dữ liệu) | typescript |
| R6 | LOW | `src/server/google/calendar-events.ts:204` | Chỉ so với token vừa gửi; chu kỳ A → B → A (Google trả sai) đọc lại trang tới trần 8, gộp trùng | typescript |
| R7 | LOW | `src/domain/labels.ts:143` | Ghi chú nói "chỉ hiện 2000 sự kiện đầu" trong khi số thật có thể ít hơn (phần tử lạ bị bỏ, trang cuối < 250) | typescript |
| R8 | LOW | `src/app/api/calendar/events/route.ts:84` | Một request = tới 8 lần `events.list`, route chưa rate limit → nhân quota | security |

## 5. Fix bug

Commit trước bước 5: `f57feaf`.

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: docs 04 ghi `RANGE_EVENTS_LIMIT = 2000 (= 250 × 8)` | `8c6819a` |
| R2 | đã sửa trong commit review: README `5-fix` | `f57feaf` |
| R3 | để bước 7 (đánh dấu khi đối chiếu tiêu chí) | — |
| R4 | bỏ qua: phần vượt 50 dòng chủ yếu là comment, vòng phân trang gọn trong closure; tách ra không thêm an toàn | — |
| R5 | ghi nhận: JSDoc `readCalendarEvents` nói rõ `truncated` = *có thể* còn sự kiện; báo dư không mất dữ liệu | (commit này) |
| R6 | đã sửa: nhớ mọi token đã gửi (`Set`), dừng khi gặp lại; test mới chu kỳ A → B → A (đột biến về `next === pageToken` → đỏ) | (commit này) |
| R7 | đã sửa: câu ghi chú "chỉ hiện **tối đa** 2000 sự kiện đầu…" | (commit này) |
| R8 | để sau: rate limit / cache route lịch là T73 (trần 8 trang + hạn 10 s đã chặn) | — |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 4331 · build ✅

## 6. Review lại

Vòng 1 (`git diff f57feaf..HEAD`, cùng hai reviewer như bước 4): không có CRITICAL / HIGH / MEDIUM. R1, R5, R6, R7 xác nhận đã sửa đúng (đột biến R6 kiểm lại: về `next === pageToken` thì test chu kỳ đỏ). Phát hiện LOW mới, đã sửa luôn trong commit final: thiếu dòng trống giữa hai test; JSDoc `readCalendarEvents` dòng quá dài và câu "A → B → A →" dễ đọc nhầm; câu ví dụ ở mục 1 chưa có "tối đa"; JSDoc chưa nói gặp lại token thì không báo `truncated`. Để sau (LOW): test R6 chưa kiểm thứ tự `pageToken` đã gửi.

## 7. Final

**Tóm tắt:** lưới Lịch tuần / tháng (`GET /api/calendar/events`) đọc `events.list` theo `nextPageToken`, 250 sự kiện / trang, tối đa 8 trang (trần 2000), trong hạn tổng 10 s và cùng `signal`; trang nào lỗi thì cả lần là 502. Dừng khi token vắng / rỗng / đã gửi. Mặt nạ `fields` có `nextPageToken` (thiếu thì Google không trả token). Phản hồi thêm `truncated` (có thể còn sự kiện sau trần); client nhận `truncated` vắng → `false`, sai kiểu → lỗi hình dạng; trang Lịch hiện "Lịch quá dày: chỉ hiện tối đa 2000 sự kiện đầu của khoảng này". Thẻ "Hôm nay" giữ một trang. Demo không đổi.

**Tiêu chí nghiệm thu:** AC1–AC9 đạt, đều bằng test tự động (có đột biến cho từng phần, ghi ở mục 3 / 5). Chưa kiểm tay ở configured với lịch thật > 250 sự kiện.

**Tài liệu đã cập nhật:** 06 (`GET /api/calendar/events`), 02 (giới hạn Calendar), 04 (cây file, hằng `RANGE_EVENTS_*`), `docs/tasks/README.md`.

**Merge vào develop:** commit `dc5a19e`, 2026-12-09

**Sheet nhiệm vụ:** dòng T88 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- Kiểm tay ở configured với tài khoản có lịch dày (> 250 sự kiện trong 42 ngày).
- R4: tách vòng phân trang khỏi `readCalendarEvents` nếu hàm còn dài thêm.
- R8: rate limit / cache route lịch (một request = tới 8 lần `events.list`) — gộp vào T73.
- Test R6 kiểm thêm thứ tự `pageToken` đã gửi.
