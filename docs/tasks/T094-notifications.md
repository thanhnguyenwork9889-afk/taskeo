# T094 · Thông báo hạn chót trong app (dòng T54)

| | |
|---|---|
| Nhánh | `feat/T094-notifications` |
| Tạo từ | `develop` @ `99c024f` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T54** "Thông báo trong app (hạn chót, sự kiện) + cron hằng ngày".

## 1. Docs – yêu cầu

**Mục tiêu:** Chuông ở topbar báo công việc quá hạn, đến hạn hôm nay và ngày mai, kèm chấm báo chỉ hiện khi có thay đổi chưa xem.

**Phạm vi:**
- `services/notifications.ts` (hàm thuần): ba nhóm, tối đa 3 việc mỗi nhóm, chữ ký danh sách.
- `NotificationsMenu`: panel theo nhóm, liên kết tới drawer / danh sách đã lọc, mở là đã xem.
- `useNotificationsSeen`: nhớ chữ ký đã xem ở localStorage.

**Ngoài phạm vi:**
- Cron hằng ngày và thông báo đẩy ra ngoài app (email, push): cần bảng DB / dịch vụ gửi, và danh sách tính lúc render đã luôn đúng nên không cần cron cho thông báo trong app. Thông báo sự kiện Google Calendar: lịch có thẻ riêng ở Tổng quan, không thêm vào chuông.

**Tiêu chí nghiệm thu:**
- [x] Ba nhóm đúng theo `today`, bỏ việc đã xong / không có hạn.
- [x] Mở chuông thì hết chấm báo; danh sách đổi hoặc sang ngày mới thì báo lại.
- [x] localStorage hỏng không ném lỗi, không có chấm không tắt được.
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 04

## 2. Kế hoạch từng phần

Cỡ: chuẩn (một component ở topbar và một hàm thuần, không API / DB)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Hàm thuần + hook đã xem + menu | `notifications.ts`, `use-notifications-seen.ts`, `notifications-menu.tsx`, `topbar.tsx`, `labels.ts` + test, docs 04 | Claude tự làm | 20 test mới |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `feat(T094): P1` | 20 test mới | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `notifications.ts` | Yêu cầu gốc nhắc cron hằng ngày và sự kiện lịch; làm khác: tính khi render, không có sự kiện Calendar trong chuông | tự review |
| R2 | LOW | `use-notifications-seen.ts` | Trạng thái đã xem theo trình duyệt, không theo tài khoản | tự review |
| R3 | LOW | `topbar.tsx` | Chuông mobile vẫn là liên kết tới việc quá hạn, chưa có panel | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | người dùng giao quyền chọn hướng; lý do ghi ở docs 04 và mục Ngoài phạm vi | cùng commit |
| R2 | chấp nhận: chỉ là chấm báo giao diện | cùng commit |
| R3 | chấp nhận: giữ hành vi cũ, panel ở mobile là thay đổi bố cục riêng | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Chuông thông báo giờ liệt kê việc quá hạn / hôm nay / ngày mai với liên kết mở thẳng, chấm báo chỉ hiện khi có thay đổi chưa xem. Tính lúc render nên không cần cron hay bảng DB. Đã kiểm trên bản dev.

**Pull Request:** điền khi mở PR.
