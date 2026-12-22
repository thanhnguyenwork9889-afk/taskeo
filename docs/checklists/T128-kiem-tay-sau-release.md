# T128 · Kiểm tay sau release

Làm trên production https://taskeo-zeta.vercel.app, máy tính, đã đăng nhập. Mất khoảng 20–30 phút.
Đánh dấu `[x]` khi đạt; không đạt thì ghi ở cột cuối trang và chụp màn hình.
**Chỉ dùng dữ liệu thử** có tiền tố `KT128`, và dọn ở mục G.

## A. Drive / Lịch sau hơn 7 ngày (không phải đăng nhập lại)

Đạt nghĩa là quyền Google không hết hạn sau 7 ngày (consent screen đã In production).

- [ ] A1. Không đăng xuất, không kết nối lại. Công tắc ở sidebar ghi "Đã kết nối".
- [ ] A2. Trang **Kho lưu trữ** hiện file, không có lời mời kết nối.
- [ ] A3. Trang **Lịch làm việc** và thẻ "Lịch làm việc hôm nay" hiện sự kiện (hoặc "Lịch trống"), không báo lỗi.

## B. Tạo / sửa / xoá trên production

- [ ] B1. Tạo không gian `KT128 không gian`. Trên Drive có thư mục cùng tên trong thư mục Taskeo.
- [ ] B2. Tạo dự án `KT128 dự án` trong đó. Trên Drive có thư mục con.
- [ ] B3. Tạo công việc `KT128 việc`, hạn chót ngày mai. Chuông báo "Hạn ngày mai".
- [ ] B4. Sửa tên, mô tả, ưu tiên, kéo sang "Đang làm" ở dạng bảng. Tải lại trang: thay đổi còn nguyên.
- [ ] B5. Bật "Đẩy hạn chót lên Google Calendar". Google Calendar có sự kiện cả ngày; đổi hạn chót thì sự kiện đổi ngày.
- [ ] B6. Tạo một Google Doc trong dự án. File mở được và nằm đúng thư mục.
- [ ] B7. Đổi tên không gian. Thư mục Drive đổi tên theo.
- [ ] B8. Đánh dấu công việc Xong, rồi xoá công việc. Sự kiện trên Calendar biến mất.
- [ ] B9. Không thao tác nào báo lỗi "yêu cầu khác nguồn gốc" hay 403.

## C. Thông báo quá hạn chờ

Dùng Chrome: DevTools (F12) → **Network** → ô throttling → *Add custom profile*: Latency `40000` ms. Chọn profile đó **sau khi** trang đã tải xong.

- [ ] C1. Sửa tên một công việc `KT128`. Sau khoảng 30 giây hiện: "Máy chủ phản hồi quá lâu. Thay đổi có thể đã được lưu — dữ liệu đang được tải lại từ máy chủ."
- [ ] C2. Bấm sang trang khác cần tải dữ liệu (vd. Lịch, đổi sang tháng khác). Sau một lúc hiện lỗi quá hạn chờ, có cách thử lại; trang không quay mãi.
- [ ] C3. Tắt throttling (chọn *No throttling*), tải lại: mọi thứ bình thường, không có bản ghi trùng.

## D. Lỗi phía server hiện trên Sentry

App **không có nút tạo lỗi thử**, và không nên cố làm hỏng production. Chỉ quan sát:

- [ ] D1. Mở Sentry → project `taskeo` → Issues. Nếu đã có lỗi: mở một sự kiện, stack trỏ tới file trong `src/`, không có email, token hay nội dung bạn nhập.
- [ ] D2. Chưa có lỗi nào: ghi "chưa có sự kiện" (không phải lỗi). Muốn kiểm chủ động thì cần thêm một route thử có khoá, rồi gỡ: bảo Claude làm.

## E. Lịch dày (hơn 250 sự kiện trong một tháng)

Chỉ làm được nếu lịch thật của bạn đã dày. Không nên nhập hàng trăm sự kiện thử vào lịch chính.

- [ ] E1. Ở tháng có hơn 250 sự kiện: các ngày cuối tháng vẫn có sự kiện, khớp với Google Calendar.
- [ ] E2. Không có: ghi "không tái hiện được". Phần phân trang đã có test tự động (T038).

## F. Trần 200 hoạt động

- [ ] F1. Nếu 7 ngày qua có hơn 200 hoạt động: thẻ "Hoạt động của tôi" ghi "Chỉ tính 200 hoạt động gần nhất".
- [ ] F2. Ít hơn: thẻ **không** có dòng đó.

## G. Dọn

- [ ] G1. Xoá dự án và không gian `KT128`. Thư mục Drive được giữ lại, đổi tên "… (đã xoá khỏi Taskeo)".
- [ ] G2. Xoá thư mục và Doc thử trên Drive, kiểm Calendar không còn sự kiện `KT128`.

## Kết quả

| Mục | Kết quả / ghi chú |
|---|---|
|  |  |
