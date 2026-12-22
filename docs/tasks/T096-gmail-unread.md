# T096 · Gmail: số thư chưa đọc và nút mở Gmail (dòng T55)

| | |
|---|---|
| Nhánh | `feat/T096-gmail-unread` |
| Tạo từ | `develop` @ `57b3639` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T55** "Gmail: số thư chưa đọc + nút mở Gmail".

## 1. Docs – yêu cầu

**Mục tiêu:** Thẻ Gmail ở Tổng quan cho biết số thư chưa đọc của hộp thư đến và mở Gmail bằng một cú bấm, với quyền Google hẹp nhất có thể.

**Phạm vi:**
- Scope `gmail.labels` (non-sensitive): `users.labels.get` INBOX lấy `messagesUnread`; không đọc được tiêu đề / nội dung thư.
- `GET /api/gmail/unread` + `modules/gmail` (dịch vụ server theo khuôn calendar-events).
- `GmailCard` (demo / chưa kết nối / đang tải / lỗi / số thư), `connectGoogleGmail` + `GmailConnectPrompt`.
- Cờ `gmailConnected` ở viewer, công tắc Google ở sidebar (tên hàng + hộp ngắt kết nối), toast khi quyền bị thu hồi.
- Trang /privacy có mục Quyền Gmail.

**Ngoài phạm vi:**
- Đọc tiêu đề / người gửi / nội dung thư (cần scope restricted, phải qua xác minh và kiểm định bảo mật của Google). Thông báo thư mới trong chuông. Việc bật Gmail API và thêm scope trên Google Cloud, và bấm cấp quyền thử: thao tác của người dùng.

**Tiêu chí nghiệm thu:**
- [x] Phân loại scope được kiểm ở tài liệu Google: `gmail.labels` là non-sensitive và `labels.get` chấp nhận nó.
- [x] Chưa cấp quyền: thẻ mời kết nối, không gọi API; cấp rồi: hiện số thư và nút Mở Gmail (tab mới, rel an toàn).
- [x] 403 `gmail_not_connected` (kể cả token bị thu hồi) → thẻ quay về lời mời; không lộ token trong phản hồi / log.
- [x] Công tắc sidebar và hộp ngắt kết nối nêu đúng các quyền đang có (có Gmail).
- [x] typecheck, lint, test, build xanh; /privacy khớp scopes.ts (có test).

**Tài liệu bị ảnh hưởng:** 02, 04, 06, 09

## 2. Kế hoạch từng phần

Cỡ: lớn (scope Google mới, route mới, đụng viewer / sidebar / chính sách bảo mật; không migration, không đọc nội dung thư)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Lõi (scope, cờ, viewer) + dịch vụ + route + thẻ + công tắc + privacy | `modules/gmail/*`, `app/api/gmail/unread`, `scopes.ts`, `granted-scopes.ts`, `session.ts`, `google-status.ts`, `google-switch.tsx`, `revoked-grant*`, `privacy-policy.tsx` + test, docs | Claude tự làm | ~90 test mới / sửa |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `feat(T096): P1` | ~90 test mới / sửa | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `gmail-unread.ts` | Chưa gọi Gmail thật: cần bật Gmail API, thêm scope vào consent screen và cấp quyền; lỗi riêng của Google (vd. nhãn INBOX không có messagesUnread ở tài khoản đặc biệt) chỉ lộ khi chạy thật | tự review |
| R2 | MEDIUM | `scopes.ts` | Phân loại scope dựa vào tài liệu Google tại 2026-12-22; Google có thể đổi | tự review |
| R3 | LOW | `google-status.ts` | Bảy loại kết hợp quyền cho tên hàng công tắc | tự review |
| R4 | LOW | `dashboard-view.tsx` | Thẻ Gmail nằm một hàng riêng cuối trang | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | người dùng làm các bước ở docs 02 mục Gmail rồi bấm Kết nối Gmail một lần; thiếu messagesUnread thì thẻ báo lỗi 502 chứ không hiện 0 | cùng commit |
| R2 | ghi ngày kiểm ở scopes.ts và docs 02; đổi scope thì phải sửa privacy (test khoá) | cùng commit |
| R3 | chấp nhận: bảng tra cứu rõ ràng, có test từng loại | cùng commit |
| R4 | chấp nhận: bố cục có thể chỉnh sau khi dùng thật | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Thêm thẻ Gmail ở Tổng quan hiện số thư chưa đọc và nút mở Gmail, dùng scope gmail.labels (non-sensitive, không đọc nội dung thư). Mọi tầng có test; chưa gọi Gmail thật vì cần người dùng bật Gmail API và cấp quyền.

**Pull Request:** điền khi mở PR.

**Kiểm thật (2026-12-22, bản dev):** người dùng bật Gmail API, thêm scope `gmail.labels` ở consent screen và bấm "Kết nối Gmail"; `GET /api/gmail/unread` trả 200, thẻ hiện số thư (trên 999 nên là `999+`). Phát hiện review "chưa gọi Gmail thật" đã đóng. Người dùng chọn **giữ** cách đếm mọi thư chưa đọc trong INBOX (không chỉ tab Chính).
