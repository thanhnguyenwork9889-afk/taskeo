# T070 · Chặn ghi trùng task_done khi hai PATCH đồng thời chuyển sang DONE (dòng T113)

| | |
|---|---|
| Nhánh | `fix/T070-task-done-race` |
| Tạo từ | `develop` @ `4ca08cb` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T113** "Chặn ghi trùng task_done khi hai PATCH công việc đồng thời chuyển sang DONE".

## 1. Docs – yêu cầu

**Mục tiêu:** Hai PATCH song song cùng chuyển công việc sang DONE chỉ ghi một `task_done`, `completedAt` không lệch.

**Phạm vi:**
- `writeTaskUpdate` thêm điều kiện `status` đã đọc vào `updateMany` khi đổi status (so sánh-rồi-ghi).
- `updateTask` đọc lại và tính lại khi count 0 mà status đã bị đổi (tối đa 2 lần).

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] updateMany đổi status có `where.status` = status đã đọc; không đổi status thì không thêm điều kiện.
- [x] Status bị PATCH khác đổi sang DONE giữa chừng → không ghi `task_done` lần hai.
- [x] Status bị đổi sang giá trị khác → ghi lại với status mới đọc được.
- [x] Công việc bị xoá / status không đổi mà count 0 → `not_found` như cũ.

**Tài liệu bị ảnh hưởng:** không

## 2. Kế hoạch từng phần

Cỡ: nhỏ (code ≤ 3 file, không migration)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Điều kiện status trong updateMany + đọc lại khi count 0 | `src/modules/tasks/services/server/tasks.ts`, `tasks.test.ts` | Claude tự làm | 4 test mới + sửa 1 test count 0 |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `fix(T070): P1` | 4 test mới + sửa 1 test count 0 | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `tasks.ts` updateTask | Đệ quy gọi lại `updateTask` với `attempt`; cần chặn vòng vô hạn | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã có `MAX_STATUS_RACE_RETRIES = 2` | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** `updateTask` ghi status có điều kiện; bên thua cuộc đọc lại rồi tính lại nên chỉ một PATCH ghi `task_done`.

**Pull Request:** điền khi mở PR.
