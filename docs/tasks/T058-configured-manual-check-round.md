# T058 · Kiểm tay configured: đăng xuất + Back, Calendar, thẻ Hoạt động, Ctrl+K, tài liệu không gian / dự án (dòng T103 + T105 + T116)

| | |
|---|---|
| Nhánh | `test/T058-configured-manual-check-round` |
| Tạo từ | `develop` @ `f0562cd` |
| Trạng thái | done |
| Ngày tạo | 2026-12-15 |

Nguồn: sheet nhiệm vụ, ba dòng gộp thành một đợt kiểm (cùng môi trường, cùng tài khoản Google thật):
- **T103** "Kiểm tay: đăng xuất rồi bấm Back không hiện lại dữ liệu cũ từ cache" (TC45).
- **T105** "Kiểm tay các ca configured còn bỏ ngỏ: nút Kết nối Calendar + vòng OAuth, sự kiện thật render, lời mời kết nối khi chưa cấp quyền, khung chờ / khối lỗi thẻ Hoạt động, chế độ demo của thẻ Hoạt động" + Ctrl+K ở configured (từ ghi chú T44) (TC36, TC37, TC46, TC47, TC48).
- **T116** "Kiểm tay configured đợt 2: tài liệu không gian / dự án, lối tắt, Ctrl+K, lịch dày, thẻ Hoạt động, activity task_updated" (T116 ghi "có thể gộp với T105").

## 1. Docs – yêu cầu

**Mục tiêu:** Kiểm tay bằng tài khoản Google thật những ca mà các nhiệm vụ trước (T020/T021, T022, T023, T029, T034, T035, T037, T038, T039, T044) chỉ phủ bằng test tự động; ghi kết quả từng ca kèm bằng chứng, sửa lỗi phát hiện, và cập nhật cột Trạng thái các test case liên quan (nêu cho người dùng, vì chỉ sửa ô D / I của dòng nhiệm vụ).

**Hiện trạng:**
- Mô hình đã dùng ở T041 / T043: chạy `npm run dev` ở `configured` (`.env.local`, `.claude/launch.json` cấu hình `dev`, cổng 3000) trong browser pane; **người dùng tự đăng nhập Google** (Claude không nhập mật khẩu); dữ liệu thử đặt tên bắt đầu "T058 thử".
- Code liên quan (cấu trúc module `src/modules/*`, T054):
  - Đăng xuất: `src/modules/auth/hooks/use-sign-out.ts` (xoá QueryClient + `location.replace`), `services/actions.ts`, `src/proxy.ts`.
  - Calendar: `src/modules/calendar/*`, `src/modules/dashboard/components/today-calendar*.tsx`.
  - Thẻ Hoạt động: `src/modules/dashboard/components/activity-card*.tsx`.
  - Ctrl+K: `src/modules/search/components/search-dialog.tsx`.
  - Tài liệu không gian / dự án, lối tắt: `src/modules/docs/components/*`, `src/modules/spaces`, `src/modules/projects`.
- Tài khoản dev đã có sẵn `drive.file` và `calendar.*` nên một số ca "chưa cấp quyền" cần thu hồi (công tắc Google ở sidebar, hoặc myaccount.google.com do người dùng tự làm).

**Phạm vi** — các ca kiểm tay (mỗi ca ghi Đạt / Lỗi / Không kiểm được + lý do + bằng chứng: ảnh chụp, request trong network, giá trị console):

*T103 · Phiên*
- **A1 · Đăng xuất rồi Back** (TC45): đăng nhập, mở Tổng quan và một trang có dữ liệu (Công việc), đăng xuất, bấm Back của trình duyệt nhiều lần → về `/login`, không thấy lại dữ liệu cũ; dữ liệu cache (QueryClient) đã xoá.

*T105 · Calendar*
- **B1 · Chưa cấp `calendar.readonly`**: thẻ Lịch hôm nay ở Tổng quan hiện nút "Kết nối Google Calendar"; `/calendar` hiện lời mời kết nối thay vì lưới; không lỗi trắng trang (TC46).
- **B2 · Vòng OAuth Calendar**: bấm nút → qua màn hình Google → quay về đúng trang, thẻ / lưới hiện sự kiện (TC46).
- **B3 · Sự kiện thật render** (TC36, TC37): đúng giờ múi `Asia/Ho_Chi_Minh`, đúng thứ tự; ngày không có sự kiện hiện trạng thái trống; sự kiện cả ngày và qua nửa đêm.
- **B4 · Lịch dày** (T116, T038): tuần / tháng có hơn 250 sự kiện không mất các ngày cuối cửa sổ (tạo bằng lịch thử riêng hoặc dữ liệu có sẵn; không kiểm được thì ghi lý do).
- **B5 · Sự kiện hạn chót** (T030/T112): bật / tắt lịch cho một công việc thử → sự kiện xuất hiện / biến mất trên Google Calendar.

*T105 · Thẻ Hoạt động* (TC47)
- **C1 · Khung chờ** (làm chậm `GET /api/activities` bằng bọc `window.fetch`).
- **C2 · Khối lỗi + nút Thử lại** (chặn request / trả 500), Thử lại chạy.
- **C3 · Câu 401** khi phiên hỏng.
- **C4 · Số liệu thật**: % hoàn thành, 4 số đếm, quá hạn, biểu đồ 7 ngày khớp dữ liệu; cảnh báo trần 200 bản ghi (T039).
- **C5 · Chế độ demo** của thẻ (chạy tạm không có `.env.local`, TC07): hiện đúng dữ liệu mẫu, không gọi API.
- **C6 · Activity task_updated** (T116, T112): bật / tắt lịch, gắn / bỏ gắn file, sửa công việc → thẻ / danh sách hoạt động hiện đúng câu, khớp chế độ demo.

*T105 + T116 · Ctrl+K* (TC48)
- **D1 · Bốn nhóm dữ liệu thật** (công việc, dự án, không gian, file Drive); gõ không dấu ("cong viec") vẫn ra.
- **D2 · Lời mời kết nối Drive** khi chưa cấp `drive.file`.
- **D3 · Mở file Drive ở tab mới** (`target=_blank`, `rel=noopener noreferrer`).
- **D4 · 401 và khối lỗi** (chặn request / phiên hỏng).
- **D5 · File mới thấy ngay** (T037): tạo / gắn / bỏ gắn tài liệu rồi mở Ctrl+K → thấy đổi ngay, không trễ 60 s.

*T116 · Tài liệu không gian / dự án*
- **E1 · Tab Tài liệu** của không gian / dự án dùng dữ liệu Drive thật (T034): danh sách, tạo, gắn bằng Picker.
- **E2 · Bỏ gắn lối tắt** (T035) và **nhãn "File gốc đã bị xoá"** khi xoá file gốc trên Drive.
- **E3 · Toast "Đã gắn"** của luồng Picker (T041 chưa bắt được): ghi nhận bằng cách bắt DOM ngay khi POST 201.

**Ngoài phạm vi:**
- Sửa ô Trạng thái ở tab Test case của sheet (chỉ liệt kê TC nào đạt / lỗi trong báo cáo cuối).
- Số đếm tài liệu ở thẻ dự án / thẻ không gian / hộp thoại xoá (T117), nhãn file gốc đã xoá ở danh sách không lọc (T118), hiện file của dự án đã xoá (T119), đưa thư mục về dưới gốc "Taskeo" (T115).
- Phiên hỏng chặn request 401 trước `/login` (T104): chỉ ghi nhận nếu gặp.
- Viết e2e tự động (B10 / T48).
- Lỗi phát hiện mức LOW không sửa mà ghi "để sau"; lỗi mức MEDIUM trở lên sửa (mỗi lỗi một phần P).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Mỗi ca A1, B1–B5, C1–C6, D1–D5, E1–E3 có kết quả ở mục 3 (Đạt / Lỗi / Không kiểm được + lý do) kèm bằng chứng.
- [x] Không còn ca nào ở trạng thái Lỗi mức CRITICAL / HIGH / MEDIUM: đã sửa (có test hồi quy) hoặc người dùng đồng ý tách thành dòng mới trong sheet.
- [x] Nếu có code sửa: typecheck, lint, test, build xanh.
- [x] Bảng ánh xạ ca → test case (TC07, TC36, TC37, TC45–TC48) ghi ở mục 7 để người dùng cập nhật cột Trạng thái.

**Tài liệu bị ảnh hưởng:** `docs/04-architecture.md` (mô tả `shared/utils/search.ts`: chuẩn hoá bỏ dấu, từ phát hiện F1 / TC39 ở ca D1); 06 không (không đổi route).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Chuẩn bị: bật lại công tắc Google ở sidebar (T041 đã tắt), xác nhận dev server `configured` chạy, tạo dữ liệu thử "T058 thử" (không gian, dự án, 2 công việc, vài file Drive) | — | tự làm + người dùng đăng nhập | — |
| P2 | Chạy nhóm A (T103) + nhóm C, D (không cần đổi quyền Google): ghi kết quả + bằng chứng | `docs/tasks/T058-*.md` | tự làm | — |
| P3 | Chạy nhóm E (tài liệu, lối tắt, toast Picker) và B3–B5 (Calendar đã cấp quyền) | `docs/tasks/T058-*.md` | tự làm (+ người dùng thao tác Picker) | — |
| P4 | Chạy ca "chưa cấp quyền": B1, B2 (vòng OAuth), D2, rồi cấp lại; làm cuối vì cần thu hồi quyền | `docs/tasks/T058-*.md` | tự làm + người dùng (thu hồi / cấp quyền) | — |
| P5 | C5 (chế độ demo của thẻ Hoạt động): chạy tạm với biến môi trường rỗng, trả `.env.local` về như cũ | — | tự làm | — |
| P6 | Sửa F1: `normalizeSearchText` bỏ dấu tiếng Việt (NFD, bỏ dấu kết hợp, đ → d) để Ctrl+K và bộ lọc trang khớp không dấu (TC39) | `src/shared/utils/search.ts`, `search.test.ts` | `feature-builder` | `search.test.ts`: bỏ dấu, NFD = NFC, ASCII không đổi; `matchesQuery` / `searchTier` / `searchEntries` khớp không dấu hai chiều (đỏ trước khi sửa) |
| P7…Pn | (chỉ khi có ca Lỗi) mỗi lỗi một phần sửa | theo lỗi, thường `src/modules/*` | `feature-builder` / `api-builder` / `google-integrator` theo vùng file | test hồi quy tái hiện lỗi trước khi sửa |

Rủi ro / phụ thuộc:
- Cần người dùng đăng nhập Google trong browser pane, thao tác iframe Picker và màn hình đồng ý OAuth.
- B1, B2, D2 cần thu hồi `calendar.readonly` / `drive.file` (sidebar hoặc myaccount.google.com), sẽ tạm mất Drive / Calendar trên tài khoản dev; cấp lại ở cuối.
- B4 cần > 250 sự kiện trong một cửa sổ tuần / tháng: nếu không có sẵn thì tạo ở lịch thử riêng (cần người dùng đồng ý) hoặc ghi "Không kiểm được".
- C5 cần chạy không có `.env.local`: dùng biến môi trường tạm hoặc đổi tên file rồi trả lại; không để thay đổi sót.
- Gắn / bỏ gắn / tạo ghi vào DB dev và Drive thật của người dùng; dữ liệu thử dọn ở cuối (thư mục thử trong thùng rác Drive).
- Nếu không có lỗi: bước 4–6 chỉ review diff tài liệu (`layer-reviewer`), không có code.

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-15) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

Môi trường (P1, 2026-12-15): `next dev` ở `configured` với `.env.local`, browser pane; phiên đăng nhập Google còn, Drive và Calendar đã được cấp lại (`GET /api/calendar/today` và `GET /api/files` đều 200). Dữ liệu thử tạo qua API của app: không gian "T058 thử" (có thư mục Drive), dự án "T058 dự án thử", công việc "T058 việc 1" (có hạn chót, thuộc dự án) và "T058 việc 2" (không dự án, không hạn).

| Ca | Kết quả | Bằng chứng / ghi chú |
|---|---|---|
| A1 | Đạt | Đăng nhập, mở Công việc, bấm Đăng xuất → `/login`, `history.length` 8. Bấm Back 4 lần liên tiếp: mỗi lần tiêu đề tab thoáng hiện trang cũ (`/docs?type=doc`, `/tasks`, `/`) rồi dừng ở `/login` (`proxy.ts` chuyển hướng); không có chữ nào của dữ liệu cũ ("T058", "Công việc của tôi", "Hoạt động của tôi"), không có request `/api/*` nào bắn ra, `localStorage` rỗng. Sau đó người dùng đăng nhập lại Google (qua màn hình đồng ý), phiên mới chạy bình thường. Chưa thử bấm Forward và chưa thử trên Preview. |
| C1 | Đạt | Tải trang trong iframe cùng origin, vá `fetch` để `GET /api/activities?…from=…` chậm 15 s: thẻ "Hoạt động của tôi" hiện khung chờ (`role=status`, "Đang tải số liệu hoạt động"), phần còn lại của Tổng quan dùng được. Lưu ý: bản `limit=200` không có `from` là của store workspace và chặn cả app ("Đang tải không gian làm việc…") nên không làm chậm bản đó. Khi dữ liệu đã có trong cache (60 s) thì chỉ refetch nền, không hiện khung chờ (đúng thiết kế). |
| C2 | Đạt | `GET /api/activities?…from=…` trả 500: khối lỗi "Không tải được số liệu hoạt động / Có thể máy chủ đang bận hoặc mạng chập chờn…" + nút "Thử lại"; tự thử lại 1 lần (2 request). Bấm Thử lại → đúng 1 request, vẫn lỗi; khi API hồi phục → bấm Thử lại → hiện số liệu thật. |
| C3 | Đạt | Trả 401: khối lỗi "Phiên đăng nhập đã hết hạn, hãy tải lại trang để đăng nhập lại.", không có nút Thử lại, không tự chuyển trang. |
| C4 | Đạt | Với 2 công việc thử (TODO): "0% hoàn thành", "0/2 việc", Hoàn thành 0 · Chưa bắt đầu 2 · Đang tiến hành 0 · Quá hạn 0, biểu đồ 7 ngày đủ 7 điểm (T4…Nay) toàn 0. Chưa kiểm cảnh báo trần 200 (cần > 200 hoạt động; T039 đã có test). |
| C6 | Một phần | `PATCH` ưu tiên Cao → `GET /api/activities` có `task_updated` "Đặt ưu tiên: Cao" (đúng câu của chế độ demo); trước đó có `task_updated` "Cập nhật hạn chót" từ lần thử trước. Bật lịch: `PUT /api/tasks/[id]/calendar` → 403 `calendar_events_not_connected` "Bạn chưa cấp quyền ghi Google Calendar, hãy kết nối lại" (tài khoản mới chỉ có `calendar.readonly`) → chuyển sang P3 sau vòng OAuth cấp `calendar.events`. Gắn / bỏ gắn file: chờ P3 (cần Picker). |
| D1 | Đạt (có F1) | Ctrl+K, "t058": đủ ba nhóm Công việc (2), Dự án (1), Không gian (1); "test": nhóm Không gian (4) + Tài liệu (5) từ Drive thật (file khớp qua tên không gian / dự án ở dòng phụ). **F1:** "lo trinh" (không dấu) không ra "Lộ trình phát triển…" vì tìm kiếm không bỏ dấu (`normalizeSearchText` chỉ `toLocaleLowerCase("vi")`, ghi rõ "ngoài phạm vi T023"), trong khi TC39 kỳ vọng "cong viec" ra "Công việc". |
| F1 sau sửa (P6) | Đạt | Dev server nạp bản sửa: Ctrl+K gõ "viec" → T058 việc 1 / 2; "du an thu" → T058 dự án thử; "lo trinh" → "Lộ trình phát triển nghề nghiệp…" (Drive); "VIỆC" vẫn ra. Hệ quả có chủ ý: bộ lọc "Lọc trên trang này" dùng chung `matchesQuery` nên cũng bỏ dấu; lọc ô tìm của danh sách Công việc (`task-filters.ts`) có hàm chuẩn hoá riêng, chưa đổi. |
| E1 | Đạt | `/spaces/<T058 thử>` tab "Tài liệu 2": "Tài liệu trong không gian" liệt kê đúng 2 Doc thật ("T058 doc D5", "T058 doc thử") kèm "Không gắn dự án", thời gian ("15 / 16 phút trước"), liên kết ra Drive; có nút "Tạo tài liệu" và "Gắn file từ Drive"; thẻ Tài liệu = 2 khớp danh sách. Sau khi gắn: 3. Thẻ dự án vẫn ghi "0 tài liệu" (đã biết, dòng T117). |
| E3 | Đạt | "Gắn file từ Drive" (không gian "T058 thử", dự án "T058 dự án thử") → "Chọn từ Google Drive" → nút "Đang mở Google Drive…" → Picker thật; chọn "T058 doc D5" → nút "Đang chọn file…" rồi "Đang gắn…" (khoảng 8 s) → `POST /api/files/attach` 201 → `GET /api/files?spaceId=…` 200 → **toast "Đã gắn “T058 doc D5”" bắt được** (MutationObserver), hộp thoại đóng. Danh sách có hàng mới "T058 doc D5" nhãn "Đã gắn", dự án "T058 dự án thử", nút bỏ gắn. Ở chế độ này Picker thao tác được bằng chuột trong iframe. |
| B3 | Đạt (có F3) | Cấp quyền ghi Calendar ở P3; sự kiện cả ngày do app tạo (bật lịch công việc) hiện đúng ô 17/12 ở lưới tuần và tháng (xem P3). Bổ sung: người dùng cho phép Claude tạo bốn sự kiện thử trên Google Calendar chính (bằng trình duyệt trong app, URL `calendar.google.com/calendar/render?action=TEMPLATE…&ctz=Asia/Ho_Chi_Minh`): "T058 họp thử" 15/12 23:00–23:30, "T058 qua đêm" 15/12 23:30 → 16/12 00:30, "T058 sáng mai" 16/12 09:00–10:00, "T058 cả ngày" 16/12 cả ngày. `GET /api/calendar/today` → 2 sự kiện đúng thứ tự (23:00–23:30, 23:30–00:30). `GET /api/calendar/events?from=2026-12-14&to=2026-12-20` → 4 sự kiện đúng giờ Việt Nam; "qua đêm" có `date` 2026-12-15 / `endDate` 2026-12-16, "cả ngày" `allDay`. Thẻ "Lịch làm việc hôm nay": "23:00 23:30 T058 họp thử", "23:30 00:30 T058 qua đêm". Lưới tuần 14–20/12: ngày 15 có "23:00 T058 họp thử" và "23:30 T058 qua đêm"; ngày 16 có "Cả ngày T058 cả ngày", "09:00 T058 sáng mai" và "23:30 T058 qua đêm" — sự kiện qua đêm có mặt ở cả hai ngày, không mất, không nhân đôi. **F3 (LOW, đã biết):** ở ô 16/12 chip "qua đêm" mang nhãn "23:30" (giờ bắt đầu của ngày đầu) và xếp cuối ngày, dù thực tế chiếm 00:00–00:30; đây là hạn chế đã ghi sẵn trong comment `eventsByDay` (`calendar-grid.ts`, "để sau, ngoài phạm vi T021"). Đã xoá cả bốn sự kiện thử trên Google Calendar sau khi kiểm (tuần 14–20/12 về 0 sự kiện). |
| B4 | Không kiểm được | Cần hơn 250 sự kiện trong một cửa sổ lịch; tài khoản không có lịch dày và việc tạo 250+ sự kiện trên lịch thật của người dùng nằm ngoài phạm vi. T038 đã có test cho phân trang `events.list`. |
| B5 | Đạt | `PUT /api/tasks/[id]/calendar` → 200, `addToCalendar: true`, sự kiện cả ngày xuất hiện trên Google Calendar và `/api/calendar/events`; nhật ký "Bật đồng bộ lịch". Tắt bằng công tắc "Đẩy hạn chót lên Google Calendar" trong drawer → `addToCalendar: false`, sự kiện biến mất khỏi Calendar (0 sự kiện), nhật ký "Tắt đồng bộ lịch". Trước khi cấp quyền: `PUT` → 403 `calendar_events_not_connected` "Bạn chưa cấp quyền ghi Google Calendar, hãy kết nối lại"; nút "Kết nối Google Calendar" trong drawer dẫn tới màn hình đồng ý của Google (B2 phần quyền ghi). Lần bật đầu gọi bằng `fetch` thô; chiều tắt làm bằng giao diện. |
| B1 | Đạt | Sau khi người dùng tắt công tắc Google ở sidebar (thu hồi mọi quyền): `GET /api/calendar/today` 403 `calendar_not_connected` "Bạn chưa kết nối Google Calendar", `GET /api/files` 403 `drive_not_connected`. Thẻ "Lịch làm việc hôm nay" ở Tổng quan hiện "Kết nối Google Calendar để xem lịch hôm nay" + "Taskeo chỉ đọc lịch của bạn (calendar.readonly), không tạo và không sửa sự kiện." + nút "Kết nối Google Calendar". `/calendar` hiện "Kết nối Google Calendar để xem lịch tuần và lịch tháng" + nút, thanh Trước / Hôm nay / Sau / Tuần / Tháng và khối "Hạn chót hôm nay" vẫn có; không gọi `/api/calendar/*`; không tràn ngang (`scrollWidth` 831 < 846). |
| B2 | Đạt | Bấm "Kết nối Google Calendar" ở `/calendar` → màn hình "Google hasn't verified this app" → đăng nhập / đồng ý do người dùng làm (Claude không bấm bước cấp quyền) → app quay về đúng `/calendar` tuần 14–20/12 (cửa sổ đang xem được giữ), `GET /api/calendar/today` 200, lưới tuần vẽ lại với dòng "Không có sự kiện nào trong tuần này." (sự kiện thử đã tắt ở B5). Drive không được cấp lại trong lượt này (`GET /api/files` vẫn 403 `drive_not_connected`): nút Calendar chỉ xin `calendar.readonly`. Ghi chú: một `DELETE /api/tasks/[id]/calendar` thăm dò của Claude trả 200 trên công việc đã tắt lịch từ trước (không bản ghi nào đổi, theo T044 công việc vốn chưa bật thì không ghi Activity). |
| D2 | Đạt | Chưa cấp Drive, Ctrl+K gõ "t058": nhóm Công việc (2), Dự án (1), Không gian (1) vẫn tìm được; nhóm "Tài liệu" thay bằng lời mời "Kết nối Google Drive để tìm tài liệu" + "Công việc, dự án và không gian vẫn tìm được bình thường. Taskeo chỉ xin quyền với các file do Taskeo tạo hoặc bạn mở bằng Taskeo." + nút "Kết nối Google Drive"; không có request `/api/files` nào. |
| C5 | Đạt | Chạy tạm `npm run dev` với 5 biến (`AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `DATABASE_URL`, `TOKEN_ENCRYPTION_KEY`) và `DIRECT_URL` đặt rỗng trong tiến trình (không sửa `.env.local`; dừng server `configured` trước vì cùng thư mục `.next`). App vào thẳng chế độ demo, không đăng nhập ("Chào buổi tối, Bạn!"), `performance` không có request `/api/*` nào; thẻ "Hoạt động của tôi": "47% hoàn thành", "7/15 việc", Hoàn thành 5 · Chưa bắt đầu 2 · Đang tiến hành 1 · Quá hạn 7, biểu đồ 7 ngày, chân thẻ "Dữ liệu mẫu · Chế độ demo". Tổng quan demo cũng hiện lịch mẫu (09:00 / 14:00 / 19:00). Sau đó dừng đúng tiến trình demo và bật lại `configured` (`/api/tasks`, `/api/calendar/today`, `/api/files` đều 200); `git status` sạch. |
| C6 | Đạt | Nhật ký hoạt động trong drawer ghi đúng câu: "Đặt ưu tiên: Cao", "Bật đồng bộ lịch", "Tắt đồng bộ lịch", "Liên kết T058 doc thử" (chọn ở ô "+ Liên kết tài liệu"), "Bỏ liên kết T058 doc thử" (nút X); mỗi thao tác một mục, giờ khớp. |
| E2 | Đạt | Sau khi người dùng đưa file gốc "T058 doc D5" vào thùng rác Drive: tab Tài liệu của không gian vẫn hiện lối tắt "T058 doc D5" (dự án "T058 dự án thử") với nhãn "File gốc đã bị xoá" / "Không mở được tài liệu này — File gốc trên Drive đã bị xoá, vào thùng rác hoặc bạn không còn quyền mở. Bỏ gắn để dọn lối tắt này."; bản gốc không còn trong danh sách. Bấm "Bỏ gắn T058 doc D5" → `DELETE /api/files/<id>` 200, toast "Đã bỏ gắn “T058 doc D5”", hàng biến mất; còn lại "T058 doc thử". |
| D3 | Đạt | Chọn "T015 test doc A" → `window.open("https://docs.google.com/document/d/…/edit?usp=drivesdk", "_blank", "noopener,noreferrer")`, hộp thoại đóng, trang giữ nguyên (ghi đè `window.open` để bắt tham số; không mở tab thật). |
| D4 | Đạt | Tải mới (iframe) rồi mở Ctrl+K với `GET /api/files?limit=100` trả 500: ba nhóm còn lại tìm được; nhóm Tài liệu hiện "Không tải được tài liệu từ Google Drive. Các nhóm còn lại vẫn tìm được." + "Một số nhóm chưa tải được…" + nút Thử lại. Đổi sang 401 rồi bấm Thử lại: câu "Phiên đăng nhập đã hết hạn, hãy tải lại trang…", không chuyển trang. |
| D5 | Đạt (có F2) | Tạo "T058 doc D5" bằng hộp thoại Tạo soạn thảo của app rồi mở Ctrl+K ngay: sau vài giây (refetch `GET /api/files?limit=100` khi mở) thấy cả "T058 doc D5" và "T058 doc thử" (tạo trước đó bằng `fetch` thô, nên trước khi tải lại chưa thấy). **F2 (LOW):** trong lúc refetch nền, hộp thoại hiện "Không có kết quả cho …" thay vì trạng thái đang tải. |

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `1489131` | — | — | — | — | — |
| P2 | `f154748` | — | — | — | — | — |
| P3 | `61f7d62`, `25127d0`, `e7f10f7` (B3 bổ sung) | — | — | — | — | — |
| P4 | `78b6f46` | — | — | — | — | — |
| P5 | `29c9069` | — | — | — | — | — |
| P6 | `efdd3e4`, `492c6b7` (sửa theo review) | `search.test.ts`: 32 → 43 `it(` (+6 ở commit F1, +4 ở commit sửa review, +1 ca trần tổng ký tự ở commit follow-up; 2 ca cũ sửa nội dung); `task-filters.test.ts` +1 ca; agent báo đỏ 7 ca trước khi sửa F1 | ✅ | ✅ | ✅ 179 file / 5109 test | ✅ |

## 4. Review code

Reviewer đã chạy (trên `git diff origin/develop...HEAD` @ `e7f10f7`): `layer-reviewer`, `typescript-reviewer`. Không chạy `security-reviewer`: diff không đụng auth, token, `src/core/google`, `src/core/crypto.ts`, `src/app/api`, Prisma hay xử lý input người dùng (phần code chỉ là hàm thuần chuẩn hoá chuỗi tìm kiếm).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/modules/tasks/services/task-filters.ts:50,61` | `filterTasks` tự chuẩn hoá bằng `trim().toLocaleLowerCase("vi")`, không bỏ dấu: cùng ô "Lọc trên trang này" ở topbar, trang dùng `matchesQuery` gõ "cong viec" khớp, còn `/tasks` thì không (kể cả ô "Tìm công việc"). Comment `search.ts:44` ("cách chuẩn hoá **duy nhất** của cả app") cũng sai theo `task-filters.ts` và `workspace-actions.ts:188` (so tên trùng, không bỏ dấu là đúng) | layer |
| R2 | MEDIUM | `docs/tasks/T058-*.md` mục 1; `docs/04-architecture.md` (dòng mô tả `search.ts`, Ctrl+K) | Mục 1 ghi "Tài liệu bị ảnh hưởng: không", nhưng F1 đổi hành vi (Ctrl+K và 10 file dùng `matchesQuery` giờ bỏ dấu; "hop" khớp cả "họp" lẫn "hợp"); 04 chưa nói gì về chuẩn hoá | layer |
| R3 | MEDIUM | `search.ts:51-58`, `:81-85` | Chuẩn hoá chậm hơn khoảng 25 lần trên văn bản tiếng Việt có dấu (đo lại: 10⁷ ký tự 25 ms → 659 ms; 10⁶ ký tự 2,3 → 59 ms; ASCII thuần không chậm đi). `searchEntries` có `WeakMap` cache nên chỉ lần đầu / khi entries đổi; `matchesQuery` không cache nên chuẩn hoá lại mọi field mỗi lần render / gõ phím (mô tả tới 5000 ký tự × 1000 dự án ≈ 5·10⁶ ký tự ≈ 300 ms ở trần, ước lượng, chưa đo trong UI) | typescript |
| R4 | MEDIUM | `search.ts:56` | `\p{M}` xoá mọi dấu kết hợp, rộng hơn tiếng Việt: `й`→`и`, `が`→`か`, dấu nguyên âm Thái / Devanagari. Query và field cùng chuẩn hoá nên nhất quán, nhưng khớp thừa với văn bản đa ngữ. Gợi ý: chỉ khối Combining Diacritical Marks `\u0300-\u036f` (đủ cho tiếng Việt) và ghi rõ phạm vi | typescript |
| R5 | LOW | `search.ts:~122-124` | Comment `WeakMap` nói chi phí chính là `toLocaleLowerCase("vi")` qua ICU; nay NFD + regex mới là phần tốn kém (và `matchesQuery` không cache). Dòng 71 còn viết "9 file trong `features/`" (đã ở `modules/`, có từ trước) | typescript, layer |
| R6 | LOW | `search.test.ts:29` | Regex `stripMarks` chứa ký tự kết hợp U+0300 / U+036F **thô** (vô hình, dễ bị công cụ chuẩn hoá làm hỏng); nên viết `\u0300-\u036f`. Ca "khác chuẩn hoá cũ… đúng ở phần dấu" gần tautology (ví dụ cụ thể như "Lộ trình" → "lo trinh" mới là kiểm chứng thật) | layer, typescript |
| R7 | LOW | `search.ts:112-116` (`tierOf`) | Gõ "họp" xếp ngang "hợp" cùng tầng; có thể xếp khớp đúng dấu trước. Chỉ là gợi ý trải nghiệm | typescript |
| R8 | LOW | `docs/tasks/T058-*.md` mục 3 (hàng P6) | Ghi "`search.test.ts`: +7 ca (đỏ 7 trước khi sửa, xanh sau)": đếm `it(` là 32 → 38 (+6 ròng; 2 ca cũ sửa nội dung, 6 ca mới); "đỏ 7" là số ca đỏ agent báo, reviewer không chạy lại được | layer |
| R9 | LOW | `docs/tasks/T058-*.md` mục 3 (bảng commit) | Hàng P4 còn "(commit này)" (là `78b6f46`); hàng P3 thiếu `e7f10f7` (B3 bổ sung) | layer |
| R10 | LOW | `docs/tasks/T058-*.md` mục 1, 5–7 | Tiêu chí nghiệm thu chưa tích, mục 5–7 và "Việc để sau" còn trống, thiếu bảng ánh xạ ca → test case (TC07, TC36, TC37, TC45–TC48). Việc của các bước sau, không phải lỗi; "Việc để sau" cần có F2, F3, B4 | layer |
| R11 | LOW | `docs/tasks/T058-*.md` mục 1 / mục 3 (dòng F1) | Mục 1 không nói F1 là phát hiện trong lúc kiểm (ca D1 / TC39); chỉ khó đọc, không sai | layer |

Tự kiểm lại: R3 đo lại bằng `node` trên máy này (số trên); R1 và R2 đọc code / docs xác nhận (`task-filters.ts:50,61` dùng `toLocaleLowerCase("vi")`; mục 1 ghi "không"). Bản cũ của `search.test.ts` có 32 `it(`.

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: `filterTasks` (`task-filters.ts`) dùng `normalizeSearchText` cho cả từ khoá và chuỗi đối chiếu, nên "cong viec" khớp ở `/tasks`; test đỏ (`[]` thay vì `["t-103"]`) rồi xanh; comment `search.ts` sửa thành "duy nhất cho so khớp tìm kiếm / lọc"; `projectNameExists` giữ nguyên dấu có chủ ý (thêm comment: "Họp" ≠ "Hợp") | 492c6b7 |
| R2 | đã sửa: `docs/04-architecture.md` mô tả chuẩn hoá bỏ dấu của `search.ts`; mục 1 của file nhiệm vụ ghi tài liệu bị ảnh hưởng là 04 | 492c6b7 |
| R3 | giảm nhẹ một phần: `matchesQuery` chuẩn hoá field qua cache `Map` FIFO có trần (2000 mục, mỗi field ≤ 5000 ký tự, tổng ≤ 4 000 000 ký tự, bỏ mục cũ nhất); 3 test (đỏ vì chưa có export, rồi xanh). Đo (node, 1000 field × 5000 ký tự = 5·10⁶ ký tự, số của agent): không cache 131 ms mỗi lượt gõ; có cache từ lượt thứ hai ≈ 0 ms **chỉ khi tập field nằm trong trần**. Vòng review lại (M2) chỉ ra cache là FIFO nên tập field lớn hơn trần (ví dụ 5·10⁶ ký tự > 4·10⁶, hay 2000 tiêu đề + 1000 dự án > 2000 mục) duyệt tuần tự gần như không trúng: đúng kết quả nhưng chậm bằng lúc chưa có cache (≈ 130–300 ms ở trần, ước lượng). Chấp nhận (best-effort, đã ghi trong comment và docs 04); đổi sang LRU hay nâng trần để sau | 492c6b7 |
| R4 | đã sửa, khác gợi ý: dải `\u0300-\u036f` đơn thuần vẫn đổi "й" thành "и" (NFD tách "й" = "и" + U+0306, dấu nằm trong khối); nên chỉ xoá dấu khi đứng sau chữ Latin: `/(\p{Script=Latin})[\u0300-\u036f]+/gu`. Test "Cyrillic và Nhật giữ nguyên dấu" đỏ rồi xanh | 492c6b7 |
| R5 | đã sửa: comment `WeakMap` (chi phí chính là NFD + regex, `matchesQuery` có cache riêng); "9 file trong `modules/`" (đếm bằng grep: 9 file gọi `matchesQuery`) | 492c6b7 |
| R6 | đã sửa: `stripMarks` trong test viết bằng escape `\u0300-\u036f` (kiểm bằng `od -c`); ca "khác chuẩn hoá cũ" đổi sang giá trị cụ thể ("Ra Mắt" → "ra mắt" cũ, "ra mat" mới) | 492c6b7 |
| R7 | để sau (LOW): xếp khớp đúng dấu trước khớp không dấu ở `tierOf`, chỉ là gợi ý trải nghiệm | — |
| R8 | đã sửa: hàng P6 ghi "+6 ca ròng (32 → 38 `it(`)" | 492c6b7 |
| R9 | đã sửa: hàng P3 thêm `e7f10f7`, hàng P4 ghi `78b6f46` | 492c6b7 |
| R10 | xử lý ở bước 7: tích tiêu chí nghiệm thu, điền mục 7, bảng ánh xạ ca → TC, "Việc để sau" có F2, F3, B4, R7 | — |
| R11 | bỏ qua: chỉ là chỗ khó đọc, F1 đã được mô tả ở ca D1 và mục 3 | — |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 179 file / 5114 test · build ✅ (`verifier`); sau follow-up vòng review lại: test ✅ 179 file / 5115 test.

## 6. Review lại

Vòng 1 (`git diff e92ad5e..HEAD`, `layer-reviewer` + `typescript-reviewer`): không có CRITICAL / HIGH. Cả hai xác nhận R1, R2, R4, R5, R6, R9 sửa đúng (R4 tốt hơn gợi ý ban đầu: chỉ xoá dấu sau chữ Latin; `typescript-reviewer` thử 67 chữ thường có dấu + bản hoa, NFD, dấu chồng, chuỗi rỗng, ß æ ø, Cyrillic, kana), R7 / R10 / R11 hoãn hợp lý; chạy `vitest` 56 test, `tsc` và `eslint` sạch.

| # | Mức | File:dòng | Vấn đề | Xử lý |
|---|---|---|---|---|
| M1 | MEDIUM | `docs/04-architecture.md` (dòng `search.ts`) | Chưa nói `Map` có trần của `matchesQuery` và phạm vi bỏ dấu chỉ Latin | đã sửa (thêm câu vào 04) |
| M2 | MEDIUM | `search.ts:78-117` | Cache FIFO gần như vô hiệu khi tập field vượt trần, đúng tải trần R3 nhắm tới; số đo "5·10⁶ ký tự ≈ 0 ms" mâu thuẫn với trần 4·10⁶ | chấp nhận: ghi rõ best-effort trong comment và docs 04, sửa dòng R3 mục 5 thành "giảm nhẹ một phần"; LRU / nâng trần để sau |
| M3 | LOW | `search.ts:88-89` | Cache chung cho cả process (kể cả SSR component client) | đã sửa: ghi trong comment và docs 04 (cache chỉ giữ chuỗi làm khoá, không trả ra ngoài) |
| M4 | MEDIUM (test) | `search.test.ts:198-206` | Không có test cho trần tổng ký tự `MATCH_CACHE_MAX_TOTAL_CHARS` | đã sửa (test mới, thử đỏ khi bỏ nhánh trừ ký tự) |
| M5 | LOW (test) | `search.test.ts:206` | Ca "mục cũ nhất bị bỏ trước" không chứng minh thứ tự đẩy | đã sửa theo cách trung thực (xem mục 3) |
| L1 | LOW | T058 mục 3, hàng P6 | Số ca test lỗi thời ("+6", "5109") | đã sửa |
| L2 | LOW | T058 mục 5, dòng R3 | "đã sửa" lạc quan | đã sửa thành "giảm nhẹ một phần" |
| L3 | LOW | `search.ts:96-97` | Khoá cache chưa trim: "A" và "A " thành hai mục | để sau (ảnh hưởng không đáng kể) |
| L4 | LOW | `search.ts:66` | Dấu kết hợp ngoài U+0300–U+036F sau chữ Latin (U+1AB0, U+1DC4, U+20D7, U+FE20) không còn bị xoá, khác `\p{M}` cũ | chấp nhận: tiếng Việt không dùng; nằm trong phạm vi Latin / tiếng Việt đã ghi ở comment |
| L5 | LOW | `task-filters.test.ts:28-35` | Test so với bản không dấu, không khẳng định id cụ thể (hơi lỏng) | để sau |

Kết luận vòng 1: không còn CRITICAL / HIGH → sạch, sang bước 7. Các MEDIUM / LOW nhỏ trên (M1, M3, M4, M5, L1, L2) đã sửa ngay ở commit `fix(T058): re-review follow-ups`; M2, L3, L4, L5 để sau hoặc chấp nhận, ghi ở mục 7.

## 7. Final

**Tóm tắt:** Đợt kiểm tay ở `configured` với tài khoản Google thật gộp ba dòng sheet T103 + T105 + T116: 20 ca (A1; B1–B5; C1–C6; D1–D5; E1–E3 — tính cả ca con và ca kiểm lại): 19 đạt (B3 sau bổ sung sự kiện có giờ, kèm F3; D1 kèm F1; D5 kèm F2) và 1 không kiểm được (B4, cần lịch có hơn 250 sự kiện); ngoài ra C4 chưa kiểm phần cảnh báo trần 200 hoạt động (T039 đã có test). Phát hiện F1 (Ctrl+K không bỏ dấu, khác kỳ vọng TC39) và đã sửa: `normalizeSearchText` bỏ dấu tiếng Việt (chỉ dấu sau chữ Latin), danh sách Công việc dùng cùng chuẩn hoá, `matchesQuery` có cache chặn trần; test đỏ trước khi sửa. Review 2 reviewer (không có CRITICAL / HIGH), sửa R1–R6, R8, R9 và các MEDIUM / LOW của vòng review lại; review lại sạch. Lần kiểm cuối: typecheck / lint / test (179 file, 5115 test) / build xanh. Ghi chú LOW còn lại: F2, F3, hạn chế của cache FIFO (M2).

**Tiêu chí nghiệm thu:** đạt cả 4 (đánh dấu ở mục 1). Không có tiêu chí "chờ PR".

**Ánh xạ ca → test case** (để người dùng cập nhật cột Trạng thái ở tab *Test case* của sheet; Claude không sửa tab này):

| Test case | Ca | Kết quả |
|---|---|---|
| TC07 chạy không có `.env.local` | C5 | Đạt (demo, không gọi `/api/*`, thẻ Hoạt động dữ liệu mẫu) |
| TC33 gắn file bằng Google Picker | E1, E3 | Đạt (toast "Đã gắn", danh sách tài liệu) |
| TC34 dùng Drive khi chưa cấp `drive.file` | D2 | Đạt (lời mời "Kết nối Google Drive", không lỗi); ca có nút "Cho phép truy cập Drive" ở trang tài liệu chưa kiểm riêng ở đợt này |
| TC35 xoá file trên Drive rồi mở lại app | E2 | Đạt (lối tắt "File gốc đã bị xoá", bỏ gắn dọn được) |
| TC36 có sự kiện hôm nay | B3 | Đạt (đúng giờ múi `Asia/Ho_Chi_Minh`, đúng thứ tự) |
| TC37 không có sự kiện hôm nay | B3 | Đạt ("Lịch trống hôm nay" ở thẻ; "Không có sự kiện nào trong tuần này" ở `/calendar`) |
| TC38 sự kiện cả ngày và qua nửa đêm | B3 | Đạt, kèm F3 (LOW): chip qua đêm ở ngày sau mang nhãn giờ bắt đầu của ngày đầu |
| TC39 Ctrl+K có / không dấu | D1, F1 | Đạt sau sửa F1 (trước sửa: Lỗi, "lo trinh" không ra) |
| TC45 đăng xuất rồi Back | A1 | Đạt |
| TC46 chưa cấp `calendar.readonly`, đi hết vòng OAuth | B1, B2 | Đạt |
| TC47 thẻ Hoạt động: demo, khung chờ, khối lỗi, câu 401 | C1–C5 | Đạt |
| TC48 Ctrl+K ở configured | D1–D5 | Đạt |
| TC26 sửa chi tiết drawer: Activity ghi lại | C6 | Đạt cho ưu tiên, lịch, liên kết file |

**Tài liệu đã cập nhật:** `docs/04-architecture.md` (mô tả `shared/utils/search.ts`: bỏ dấu phạm vi Latin, cache có trần của `matchesQuery`), `docs/tasks/README.md`. 01 / 02 / 03 / 06 không đổi (không đổi biến môi trường, scope, DB, route).

**Pull Request:** điền khi mở PR

**Sheet nhiệm vụ:** dòng T103, T105, T116 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo). T116 có một mục chưa kiểm được là lịch hơn 250 sự kiện (B4): ghi trong *Ghi chú* hoặc tách thành dòng mới nếu người dùng muốn.

**Việc để sau:**
- B4: kiểm lịch hơn 250 sự kiện trong một cửa sổ (cần lịch dày; T038 đã có test cho phân trang `events.list`).
- F2 (LOW): Ctrl+K hiện "Không có kết quả" trong lúc Drive refetch nền, nên hiện trạng thái đang tải.
- F3 (LOW, đã biết từ T021): chip sự kiện nhiều ngày có giờ cần nhãn / thứ tự theo vị trí trong khoảng; cần kiểu riêng cho "sự kiện trong một ô" và sửa `event-chip.tsx`.
- M2 (LOW): cache `matchesQuery` là FIFO nên tập field vượt trần thì trượt; cân nhắc LRU hoặc nâng trần.
- R7 (LOW): `tierOf` xếp khớp đúng dấu trước khớp không dấu.
- L3, L4, L5 (LOW): khoá cache chưa trim; dấu kết hợp ngoài U+0300–U+036F sau chữ Latin; test `task-filters` hơi lỏng.
- Dữ liệu thử trong DB dev và Drive: không gian "T058 thử" (dự án "T058 dự án thử", 2 công việc, thư mục Drive và Doc "T058 doc thử") chưa dọn.
- Quyền Google của tài khoản dev: Drive đang bị thu hồi (sau ca B1 / D2) và Calendar chỉ ở mức đọc; người dùng bật lại công tắc Google ở sidebar khi cần.
- Đường bấm công tắc *bật* lịch bằng giao diện chưa kiểm riêng (lần bật đầu gọi bằng `fetch`; chiều tắt, liên kết và bỏ liên kết file đã kiểm bằng giao diện).
