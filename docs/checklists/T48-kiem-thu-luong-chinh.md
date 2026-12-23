# T48 · Kiểm thử luồng chính

Checklist test tay, dùng lại cho mỗi lần release. Làm trên production https://taskeo-zeta.vercel.app, khoảng 45–60 phút.
Khác với [T128](T128-kiem-tay-sau-release.md) (kiểm các việc riêng của một bản release), file này đi hết các luồng người dùng dùng hằng ngày.

**Luật khi chạy**

- Chỉ tạo, sửa, xoá dữ liệu thử có tiền tố `KT48`. Không đụng dữ liệu thật, không gửi email, không ngắt kết nối Google.
- Ghi **Đạt** chỉ khi thấy tận mắt. Không kiểm được thì ghi "không kiểm được" và lý do. Không lấy kết quả lần trước.
- Lần chạy mới: thêm một bảng ở mục *Kết quả*, không sửa bảng cũ.
- Lỗi: ghi cách tái hiện (bước, kết quả thấy, kết quả mong đợi) ngay dưới bảng của lần chạy đó.

Đi theo thứ tự: mục sau dùng dữ liệu của mục trước.

## A. Đăng nhập

| # | Bước làm | Kết quả mong đợi |
|---|---|---|
| A1 | Chưa đăng nhập, mở lần lượt `/`, `/tasks`, `/calendar`, `/spaces`, `/docs` | Đều về `/login`, có nút "Đăng nhập bằng Google" |
| A2 | Chưa đăng nhập, gọi `/api/tasks`, `/api/spaces`, `/api/projects`, `/api/activities`, `/api/files`, `/api/calendar/today` | Đều 401 "Bạn cần đăng nhập để tiếp tục", `data` là `null` |
| A3 | Bấm link "Chính sách bảo mật" và "Điều khoản sử dụng" ở trang đăng nhập | Hai trang mở được khi chưa đăng nhập |
| A4 | Bấm "Đăng nhập bằng Google", chọn tài khoản | Vào Tổng quan; góc phải có đúng tên và avatar |
| A5 | Tải lại trang | Vẫn đăng nhập |
| A6 | Bấm tên ở góc phải → "Đăng xuất", rồi bấm Back | Về `/login`; Back không hiện lại dữ liệu. **Làm cuối cùng**, sau mục K |

## B. Không gian

| # | Bước làm | Kết quả mong đợi |
|---|---|---|
| B1 | Sidebar → "+" (Thêm không gian): tên `KT48 không gian`, có mô tả, chọn màu và biểu tượng → tạo | Hiện ở sidebar, trang Không gian và thẻ không gian ở Tổng quan; tải lại trang vẫn còn |
| B2 | Mở Google Drive, thư mục Taskeo | Có thư mục `KT48 không gian` |
| B3 | Mở không gian → Sửa: đổi tên thành `KT48 không gian (sửa)`, đổi mô tả và màu → Lưu | Báo "Đã lưu thay đổi không gian."; tên mới ở sidebar và tiêu đề; thư mục Drive đổi tên theo |
| B4 | Tạo không gian với tên để trống | Không tạo được, không có yêu cầu tạo nào thành công |

## C. Dự án

| # | Bước làm | Kết quả mong đợi |
|---|---|---|
| C1 | Trong không gian KT48 tạo dự án `KT48 dự án` | Hiện trong trang không gian; trên Drive có thư mục con |
| C2 | Tạo thêm một dự án cùng tên `KT48 dự án` | Báo trùng tên ở ô Tên, không tạo thêm |
| C3 | Sửa tên thành `KT48 dự án (sửa)` và mô tả → Lưu | Báo "Đã lưu thay đổi dự án."; tải lại vẫn còn; thư mục Drive đổi tên theo |

## D. Công việc

| # | Bước làm | Kết quả mong đợi |
|---|---|---|
| D1 | Tổng quan → "Thêm nhanh công việc mới...": `KT48 việc nhanh` → Enter | Hiện ngay trong danh sách, số đếm tab "Tất cả" tăng 1. Lưu ý: việc thêm nhanh nằm ở không gian **đầu tiên**, hạn hôm nay |
| D2 | "Tạo mới": `KT48 việc chính`, không gian và dự án KT48; tạo xong mở chi tiết, đặt ưu tiên và hạn ngày mai (hộp tạo không có hai ô này) | Hiện ở trang Công việc với đúng dự án, không gian, ưu tiên, hạn |
| D3 | Thêm công việc với tên chỉ có dấu cách, ở ô thêm nhanh và ở hộp "Tạo mới" | Không tạo, có báo lỗi |
| D4 | Mở chi tiết `KT48 việc chính`: đổi tên thành `KT48 việc chính (sửa)`, mô tả, ưu tiên, trạng thái "Đang tiến hành"; chờ lưu xong rồi tải lại | Mọi thay đổi còn nguyên; "Nhật ký hoạt động" ghi các thay đổi |
| D5 | Đổi hạn chót về hôm qua | Hiện "Quá hạn"; chuông báo việc quá hạn. Sau đó đổi lại ngày mai |
| D6 | Trang Công việc → Kanban, kéo thẻ KT48 sang cột khác | Trạng thái đổi; tải lại vẫn ở cột mới |
| D7 | Lọc theo không gian KT48, thêm trạng thái và ưu tiên | Chỉ còn việc thoả mọi điều kiện; bỏ lọc thì danh sách trở lại đủ |
| D8 | Tick hoàn thành `KT48 việc chính (sửa)`, tải lại, rồi bỏ tick | Tick: gạch ngang, trạng thái Xong, còn sau tải lại. Bỏ tick: hết Xong |
| D9 | Tạo `KT48 việc để xoá`, mở chi tiết → "Xoá công việc" → xác nhận | Có hộp xác nhận; công việc biến mất; tải lại không còn |

## E. Hạn chót lên Google Calendar

| # | Bước làm | Kết quả mong đợi |
|---|---|---|
| E1 | Chi tiết `KT48 việc chính (sửa)`, hạn ngày mai → bật "Đẩy hạn chót lên Google Calendar" | Công tắc bật; Google Calendar có sự kiện cả ngày KT48 vào ngày mai |
| E2 | Đổi hạn sang ngày kia | Sự kiện chuyển sang ngày kia, không còn ở ngày cũ |
| E3 | Đổi tên công việc | Tên sự kiện đổi theo. Xem ở lưới ngày: trang *tìm kiếm* của Google Calendar có thể còn tên cũ một lúc |
| E4 | Tắt công tắc | Sự kiện biến mất khỏi Google Calendar |
| E5 | Bật lại, rồi xoá công việc (gộp với K2) | Sự kiện biến mất theo công việc |

## F. Tài liệu Google Drive

| # | Bước làm | Kết quả mong đợi |
|---|---|---|
| F1 | Trong dự án KT48 → tạo Google Doc `KT48 doc` | File mở được, nằm trong thư mục dự án trên Drive, hiện trong danh sách tài liệu của dự án |
| F2 | Chi tiết công việc KT48 → "+ Liên kết tài liệu" → `KT48 doc` | File hiện trong "Tài liệu liên kết"; tải lại vẫn còn; bấm mở đúng file |
| F3 | Bấm X (Bỏ liên kết) ở file đó | Hết trong công việc; file vẫn còn trên Drive |
| F4 | Nút chọn từ Google Drive (Picker) → chọn một file KT48 | Picker mở, chọn được, file hiện trong "Tài liệu liên kết" |
| F5 | Trang Kho lưu trữ và mục Google Docs | `KT48 doc` có trong danh sách |

## G. Tổng quan

| # | Bước làm | Kết quả mong đợi |
|---|---|---|
| G1 | Mở `/` | Đủ thẻ: lịch hôm nay, Công việc của tôi, Hoạt động của tôi, tài liệu gần đây, không gian, Gmail; không thẻ nào báo lỗi |
| G2 | So "Hoạt động của tôi" với trang Công việc | % hoàn thành và 4 số đếm khớp số công việc thật; biểu đồ đủ 7 ngày |
| G3 | Hoàn thành một việc KT48 rồi xem lại thẻ | "Hoàn thành" tăng 1, cột hôm nay tăng 1 |
| G4 | Chuông thông báo | Việc KT48 hạn ngày mai có trong danh sách |

## H. Lịch

| # | Bước làm | Kết quả mong đợi |
|---|---|---|
| H1 | Mở Lịch, xem ngày / tuần / tháng | Cả ba hiện được, không lỗi |
| H2 | Bấm trước / sau / Hôm nay | Khoảng ngày ở dòng phụ đổi đúng; "Hôm nay" quay về hiện tại |
| H3 | Khi E1 đang bật, xem ngày có sự kiện KT48 | Sự kiện hiện đúng ngày, dạng cả ngày |
| H4 | Khối "Hạn chót hôm nay" | Có việc KT48 hạn hôm nay |

## I. Tìm kiếm

| # | Bước làm | Kết quả mong đợi |
|---|---|---|
| I1 | Ctrl+K, gõ `kt48` | Ra công việc, dự án, không gian và tài liệu KT48 |
| I2 | Gõ không dấu `kt48 viec chinh` | Vẫn ra `KT48 việc chính (sửa)` |
| I3 | ↓ / ↑ rồi Enter ở một công việc | Mở đúng chi tiết công việc |
| I4 | Gõ chuỗi không có; bấm Esc | Báo không có kết quả; Esc đóng hộp thoại |
| I5 | Ô "Lọc trên trang này..." ở trang Công việc, gõ `KT48` | Chỉ còn việc KT48; xoá chữ thì đủ lại |

## J. Điện thoại 375px

Đặt khung nhìn 375 × 812 rồi tải lại trang. "Không tràn ngang": `document.documentElement.scrollWidth` không quá 375.

| # | Bước làm | Kết quả mong đợi |
|---|---|---|
| J1 | Mở `/login`, `/privacy`, `/terms` khi chưa đăng nhập | Không tràn ngang, chữ và nút không bị cắt |
| J2 | Mở `/`, `/tasks`, `/calendar`, `/spaces`, `/docs`, trang không gian và trang dự án KT48 | Không tràn ngang; nhãn các ô, nút đọc được |
| J3 | Thanh dưới: bấm cả 5 nút | Đi đúng trang, mục đang mở được tô; "Tạo mới" mở hộp tạo công việc |
| J4 | Tạo `KT48 việc mobile`, mở chi tiết, sửa, tick xong | Làm được hết, không có nút bị che |
| J5 | Nút menu ở góc trái; nút kính lúp → "Tìm toàn workspace" | Menu mở / đóng được; hộp tìm kiếm mở và ra kết quả |

## K. Xoá và dọn

| # | Bước làm | Kết quả mong đợi |
|---|---|---|
| K1 | Xoá dự án KT48 | Hộp xác nhận nêu số công việc, tài liệu; công việc còn lại, chuyển về không gian; số tài liệu của không gian không bị tụt; thư mục Drive thêm "(đã xoá khỏi Taskeo)" |
| K2 | Xoá mọi công việc KT48 còn lại | Hết trong app; sự kiện KT48 hết trên Calendar |
| K3 | Xoá không gian KT48 | Hộp xác nhận; về trang Không gian; hết ở sidebar; thư mục Drive được giữ và đổi tên |
| K4 | Trên Drive, xoá thư mục và Doc KT48 | Tìm `KT48` không còn gì |
| K5 | Tìm `KT48` trong app, Drive, Calendar | Không còn gì |
| K6 | Xem lại các yêu cầu mạng trong lúc kiểm | Không có 403 hay 5xx; 4xx chỉ ở các mục cố ý nhập sai |

## Ngoài checklist này

- Quyền giữa hai người dùng, token hết hạn, dữ liệu sai kiểu: đã có test tự động ở `src/app/api` và `src/core`.
- Huỷ ở màn hình đồng ý của Google, thu hồi quyền: phải ngắt kết nối thật nên không nằm trong lần kiểm định kỳ (TC02, TC05 của tab *Test case*).

## Kết quả

### Lần 1 · 23/12/2026 · production, trình duyệt trong app (T130)

| Mục | Kết quả | Ghi chú |
|---|---|---|
| A1 | Đạt | Cả 5 trang về `/login` |
| A2 | Đạt | 401 ở cả 6 route, thêm `/api/tasks/stats` cũng 401 |
| A3 | Chưa xong | Hai trang mở được khi chưa đăng nhập, nhưng mở bằng địa chỉ; bấm link làm cùng A6 |
| A4 | Đạt | Người dùng tự đăng nhập; vào Tổng quan, đúng tên và avatar |
| A5 | Đạt | |
| A6 | Chưa chạy | Làm sau khi kiểm lại lỗi 6 (cần còn đăng nhập) |
| B1 | Đạt sau sửa | Lần đầu số tài liệu hiện "–" (lỗi 1). Bản release: hiện 0 ngay |
| B2 | Đạt | Nằm trong thư mục Taskeo (xem sau khi đã đổi tên) |
| B3 | Đạt | |
| B4 | Đạt | Trình duyệt chặn ô trống |
| C1 | Đạt sau sửa | Thư mục dự án nằm trong thư mục không gian. Lần đầu số tài liệu "–" (lỗi 1). Bản release: hiện 0 ngay |
| C2 | Đạt sau sửa | Lần đầu lỗi 2. Bản release: "Tên dự án đã tồn tại trong không gian này." ngay dưới ô Tên |
| C3 | Đạt | |
| D1, D2 | Đạt | |
| D3 | Đạt sau sửa | Lần đầu lỗi 3. Bản release: "Tên không được để trống." ở ô thêm nhanh Tổng quan và hộp tạo dự án |
| D4, D5 | Đạt | |
| D6 | Không kiểm được bằng chuột thật | Công cụ điều khiển trình duyệt bắt đầu kéo (`dragstart`) nhưng không thả (`drop` không phát). Phát đủ sự kiện kéo thả bằng script thì thẻ sang "Tạm dừng" và còn sau tải lại |
| D7, D8 | Đạt | |
| D9 | Đạt | Hộp xác nhận đúng tên; xoá xong tải lại không còn |
| E1–E4 | Đạt | |
| E5 | Đạt | Lịch đang bật lúc xoá công việc; sự kiện 25/12 mất trên Google Calendar |
| F1 | Đạt | File mở được, nằm đúng thư mục dự án. Trình duyệt chặn tab mới nên app hiện link mở tay, đúng thiết kế |
| F2–F5 | Đạt | Picker mở, chọn và gắn được `KT48 doc` |
| G1–G4 | Đạt | G3: 0 → 1, cột hôm nay 0 → 1 |
| H1–H4 | Đạt sau sửa | Lần đầu ngày trống báo hai lần (lỗi 4). Bản release: một lần |
| I1–I5 | Đạt | I2 gõ `kt48 viec`; I5 gõ `nhanh`, còn 1/3 việc |
| J1 | Đạt | `scrollWidth` = 375 ở cả ba trang; nhìn ảnh chụp `/login` không bị cắt |
| J2 | Đạt sau sửa | Lần đầu lỗi 5. Bản release: bộ lọc hai ô một hàng, đọc được nhãn, `scrollWidth` = 375 |
| J3–J5 | Đạt | |
| K1 | **Lỗi** | Công việc và Doc về không gian, thư mục thêm "(đã xoá khỏi Taskeo)"; nhưng thẻ Tài liệu của không gian hiện 0 thay vì 1: lỗi 6 |
| K2–K3 | Đạt | |
| K4 | Đạt | Xoá hẳn khỏi thùng rác hai thư mục không gian KT48, gồm thư mục dự án và Doc bên trong |
| K5 | Đạt | App, Drive, Calendar đều không còn |
| K6 | **Lỗi** | Còn 200 / 201 / 204, và một 404 `GET /api/files?projectId=` ngay sau khi xoá dự án (app hỏi file của dự án vừa xoá): sửa cùng lỗi 6. Trình duyệt không giữ các yêu cầu cũ hơn |

**Lỗi tìm thấy** (đã sửa trong T130; 1–4 và 6 có test. **1–5 đã kiểm lại đạt trên production** 23/12/2026; **6 chờ release**)

1. *Số tài liệu của không gian / dự án mới hiện "–"*. Tạo không gian (hoặc dự án) → trang chi tiết mở ra. Thấy "–" tới khi tải lại trang; mong đợi 0.
2. *Trùng tên dự án chỉ báo bằng toast*. Không gian có dự án X → tạo thêm X. Toast tắt là hết dấu vết; mong đợi lỗi ở lại dưới ô Tên.
3. *Tên chỉ có dấu cách thì im lặng*. Ô "Thêm nhanh công việc" gõ ba dấu cách → Enter. Không có gì xảy ra; mong đợi báo lỗi. Hộp "Tạo mới" cũng vậy (thấy từ code).
4. *Lịch ngày trống báo hai lần*. Lịch → Ngày → một ngày không có sự kiện. Câu "Không có sự kiện nào trong ngày này." hiện trong thẻ và bên dưới; mong đợi một lần.
5. *Bộ lọc Công việc ở 375px chỉ còn một chữ cái*. Mở `/tasks` ở khung 375px. Năm ô chung một hàng, hiện "K", "D", "T"…; mong đợi đọc được nhãn.
6. *Xoá dự án xong, không gian hiện thiếu tài liệu*. Dự án có 1 tài liệu → xoá dự án → trang không gian mở ra. Thẻ Tài liệu hiện 0 dù Drive đã có file; mong đợi 1. Kèm một yêu cầu 404 hỏi file của dự án vừa xoá.
