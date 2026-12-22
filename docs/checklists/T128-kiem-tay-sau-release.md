# T128 · Kiểm tay sau release

Làm trên production https://taskeo-zeta.vercel.app, máy tính, đã đăng nhập. Mất khoảng 20–30 phút.
Đánh dấu `[x]` khi đạt; không đạt thì ghi ở cột cuối trang và chụp màn hình.
**Chỉ dùng dữ liệu thử** có tiền tố `KT128`, và dọn ở mục G.

## A. Drive / Lịch sau hơn 7 ngày (không phải đăng nhập lại)

Đạt nghĩa là quyền Google không hết hạn sau 7 ngày (consent screen đã In production).

- [x] A1. Không đăng xuất, không kết nối lại. Công tắc ở sidebar ghi "Đã kết nối".
- [x] A2. Trang **Kho lưu trữ** hiện file, không có lời mời kết nối.
- [x] A3. Trang **Lịch làm việc** và thẻ "Lịch làm việc hôm nay" hiện sự kiện (hoặc "Lịch trống"), không báo lỗi.

## B. Tạo / sửa / xoá trên production

- [x] B1. Tạo không gian `KT128 không gian`. Trên Drive có thư mục cùng tên trong thư mục Taskeo.
- [x] B2. Tạo dự án `KT128 dự án` trong đó. Trên Drive có thư mục con.
- [x] B3. Tạo công việc `KT128 việc`, hạn chót ngày mai. Chuông báo "Hạn ngày mai".
- [x] B4. Sửa tên, mô tả, ưu tiên, chuyển trạng thái sang "Đang tiến hành". Tải lại trang: thay đổi còn nguyên.
- [x] B5. Bật "Đẩy hạn chót lên Google Calendar". Google Calendar có sự kiện cả ngày; đổi hạn chót thì sự kiện đổi ngày.
- [x] B6. Tạo một Google Doc trong dự án. File mở được và nằm đúng thư mục.
- [x] B7. Đổi tên không gian. Thư mục Drive đổi tên theo.
- [x] B8. Đánh dấu công việc Xong, rồi xoá công việc. Sự kiện trên Calendar biến mất.
- [x] B9. Không thao tác nào báo lỗi "yêu cầu khác nguồn gốc" hay 403.

## C. Thông báo quá hạn chờ

Dùng Chrome: DevTools (F12) → **Network** → ô throttling → *Add custom profile*: Latency `40000` ms. Chọn profile đó **sau khi** trang đã tải xong.

- [x] C1. Sửa tên một công việc `KT128`. Sau khoảng 30 giây hiện: "Máy chủ phản hồi quá lâu. Thay đổi có thể đã được lưu — dữ liệu đang được tải lại từ máy chủ."
- [x] C2. Bấm sang trang khác cần tải dữ liệu (vd. Lịch, đổi sang tháng khác). Sau một lúc hiện thông báo lỗi; khung chờ không quay mãi.
- [x] C3. Tắt throttling (chọn *No throttling*), tải lại: mọi thứ bình thường, không có bản ghi trùng.

## D. Lỗi phía server hiện trên Sentry

App **không có nút tạo lỗi thử**, và không nên cố làm hỏng production. Chỉ quan sát:

- [ ] D1. Mở Sentry → project `taskeo` → Issues. Nếu đã có lỗi: mở một sự kiện, stack trỏ tới file trong `src/`, không có email, token hay nội dung bạn nhập.
- [ ] D2. Chưa có lỗi nào: ghi "chưa có sự kiện" (không phải lỗi). Muốn kiểm chủ động thì cần thêm một route thử có khoá, rồi gỡ: bảo Claude làm.

## E. Lịch dày (hơn 250 sự kiện trong một tháng)

Chỉ làm được nếu lịch thật của bạn đã dày. Không nên nhập hàng trăm sự kiện thử vào lịch chính.

- [ ] E1. Ở tháng có hơn 250 sự kiện: các ngày cuối tháng vẫn có sự kiện, khớp với Google Calendar.
- [x] E2. Không có: ghi "không tái hiện được". Phần phân trang đã có test tự động (T038).

## F. Trần 200 hoạt động

- [ ] F1. Nếu 7 ngày qua có hơn 200 hoạt động: thẻ "Hoạt động của tôi" ghi "Chỉ tính 200 hoạt động gần nhất".
- [x] F2. Ít hơn: thẻ **không** có dòng đó.

## G. Dọn

- [x] G1. Xoá dự án và không gian `KT128`. Thư mục Drive được giữ lại, đổi tên "… (đã xoá khỏi Taskeo)".
- [x] G2. Xoá thư mục và Doc thử trên Drive, kiểm Calendar không còn sự kiện `KT128`.

## Kết quả

| Mục | Kết quả / ghi chú |
|---|---|
| A1–A3 | Đạt (2026-12-22): công tắc "Đã kết nối", Kho lưu trữ hiện file, Lịch "Không có sự kiện" / "Lịch trống hôm nay", không lỗi |
| B1–B3 | Đạt: thư mục Drive không gian nằm trong Taskeo, dự án là thư mục con, chuông "Hạn ngày mai" |
| B4 | Đạt khi chờ lưu xong. Lỗi 1: tải lại sớm thì thay đổi đang xếp hàng mất, không cảnh báo (đã sửa, chờ release) |
| B6, B7 | Đạt: Doc nằm trong thư mục dự án; đổi tên không gian thì thư mục Drive đổi theo |
| Lỗi 2 (ngoài danh sách) | Hàm chạy ở `iad1` (Mỹ), database ở Singapore, mỗi lần lưu ~3,4 s (đã ghim `sin1`, chờ release) |
| A1 (bằng chứng) | myaccount.google.com: Taskeo được cấp quyền ngày 12/12, 10 ngày trước khi kiểm. Không chứng minh được là từ đó chưa đăng nhập lại |
| B5 | Đạt: sau khi cấp `calendar.events`, có sự kiện cả ngày 23/12; đổi hạn sang 24/12 thì sự kiện đổi theo |
| B8 | Chưa đạt: giao diện không có nút xoá công việc. Gọi `DELETE /api/tasks/[id]` từ trang (204) thì sự kiện trên Calendar biến mất; đánh dấu Xong chạy đúng (kiểm trên một công việc khác). Lỗi 3: đã thêm nút xoá (kiểm trên bản dev), chờ release để kiểm lại |
| B8 (kiểm lại sau release, 23/12, PR #49) | Đạt: đánh dấu Xong, xoá bằng nút mới, sự kiện ngày 28/12 biến mất khỏi Calendar |
| Lỗi 1, 2 (sau release) | Lỗi 1: trình duyệt bị chặn rời trang đúng lúc đang lưu (kiểm bằng sự kiện `beforeunload` giả lập, PATCH làm chậm; chưa bấm F5 thật). Lỗi 2: `x-vercel-id` là `sin1`, PATCH 180–260 ms (trước 3450 ms), GET công việc 194 ms (trước 1348 ms) |
| B9 | Đạt: yêu cầu mạng chỉ có 200 / 201 / 204 / 302, không 403 |
| C1–C3 | Đạt bằng **giả lập** (làm chậm `fetch` trong trang, không phải throttling DevTools): C1 hiện đúng câu sau 30 s; C2 lịch hiện khối lỗi kèm "Thử lại"; C3 tải lại không có bản ghi trùng |
| D1 | **Không kiểm được**: 3 issue cũ (đã Resolved) có từ trước khi upload source map (T097, release 796aa37) nên stack còn nén; chưa có lỗi nào sau đó. Hai sự kiện đã mở (TASKEO-1, TASKEO-3) không thấy email, token hay nội dung nhập |
| E1, E2 | Không tái hiện được: 13 tháng (06/2026 – 06/2027) đều 0 sự kiện ở lịch chính |
| F1, F2 | F2 đạt: 17 hoạt động trong 7 ngày, thẻ không có dòng "200". F1 không tái hiện được |
| G1, G2 | Đạt: hai thư mục Drive được giữ và đổi tên "(đã xoá khỏi Taskeo)"; sau đó đã vào thùng rác cùng Doc thử. Tìm "KT128" trên Drive và Calendar không còn gì; API trả 0 không gian / dự án / công việc KT128. Công việc, dự án, không gian thử đã xoá vĩnh viễn |

Bỏ theo người dùng (23/12/2026): D1 (chưa có lỗi mới sau khi upload source map), E1 (lịch không đủ 250 sự kiện), F1 (chưa quá 200 hoạt động).
