# T082 · Đồng bộ tên file đã gắn khi đổi tên trên Drive (dòng T85)

| | |
|---|---|
| Nhánh | `feat/T082-taskfile-name-sync` |
| Tạo từ | `develop` @ `98611f7` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T85** "Đồng bộ tên file khi đổi tên trên Drive (bảng TaskFile)".

## 1. Docs – yêu cầu

**Mục tiêu:** Tên hiển thị của file gắn vào công việc đi theo tên hiện tại trên Drive, không đứng yên ở tên lúc gắn.

**Phạm vi:**
- `syncTaskFileNames` trong `tasks/services/server/task-files.ts`: đọc / ghi DB theo `task.userId`, chỉ ghi dòng có tên khác.
- `GET /api/files` gọi nó sau khi trả danh sách thành công, chỉ với file thật (lối tắt có tên riêng), best-effort.
- Không gọi thêm Google: dùng tên của danh sách vừa đọc.

**Ngoài phạm vi:**
- Đồng bộ khi chỉ mở drawer mà không từng mở danh sách tài liệu (cần một lời gọi Google mỗi file, trái luật không gọi Google trong vòng lặp).

**Tiêu chí nghiệm thu:**
- [x] Danh sách file trả về có tên mới → `TaskFile.name` của đúng user được đổi, dòng khác không đụng.
- [x] Tên không đổi → không mở transaction, không ghi.
- [x] Lối tắt không bị dùng để ghi tên file đích.
- [x] Lỗi lúc đồng bộ không làm hỏng `GET /api/files` (200, chỉ ghi log không lộ message).
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 06

## 2. Kế hoạch từng phần

Cỡ: lớn (đụng `src/app/api` và DB; không migration, không auth / token)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Hàm đồng bộ + nối vào route + docs | `task-files.ts`, `tasks/server.ts`, `app/api/files/route.ts`, `docs/06-api.md` + test | Claude tự làm | 5 test service + 3 test route |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `feat(T082): P1` | 5 test service + 3 test route | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `task-files.ts` | Phủ chưa trọn: file chỉ đồng bộ khi nằm trong danh sách /api/files của lần gọi (một không gian / dự án hoặc `limit`); file ngoài danh sách giữ tên cũ tới lần danh sách chứa nó | tự review |
| R2 | LOW | `route.ts` | `GET` giờ có ghi DB (idempotent, chỉ khi tên đổi) | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | ghi trong `Ngoài phạm vi` và docs/06: đây là hạn chế của cách không gọi Google thêm | cùng commit |
| R2 | chấp nhận, ghi ở docs/06 | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Tên file đã gắn tự theo Drive mỗi khi danh sách tài liệu chứa file đó; không gọi thêm Google. File không nằm trong danh sách được tải giữ tên cũ tới lần sau.

**Pull Request:** điền khi mở PR.
