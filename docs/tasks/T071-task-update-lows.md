# T071 · Dọn các mục LOW của review T040 (activity task_updated) (dòng T114)

| | |
|---|---|
| Nhánh | `fix/T071-task-update-lows` |
| Tạo từ | `fix/T070-task-done-race` (xếp chồng trên develop @ `4ca08cb`) |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T114** "Dọn các mục LOW của review T040 (activity task_updated)".

## 1. Docs – yêu cầu

**Mục tiêu:** PATCH gửi lại giá trị cũ không ghi activity; câu activity luôn ≤ 200 ký tự; `pickTaskFields` và `messageChanges` gộp một.

**Phạm vi:**
- R4: `updateTask` so từng trường với giá trị hiện tại, bỏ trường không đổi (kể cả projectId, status).
- R5: `activityRows` cắt `meta.message` còn `ACTIVITY_MESSAGE_MAX` khi ghi.
- R6: `changedTaskFields` thay `pickTaskFields` + `messageChanges`.
- Nhánh xếp chồng trên `fix/T070-task-done-race` (cùng file `tasks.ts`).

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] PATCH gửi lại đúng giá trị cũ của mọi trường → không `updateMany`, không activity.
- [x] Chỉ trường khác giá trị cũ vào data và câu activity.
- [x] Câu activity dài hơn 200 code point bị cắt khi ghi, không cắt đôi emoji.
- [x] Không còn `pickTaskFields` / `messageChanges`.

**Tài liệu bị ảnh hưởng:** 06

## 2. Kế hoạch từng phần

Cỡ: nhỏ (code ≤ 3 file, không migration)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | So giá trị cũ, cắt câu khi ghi, gộp hàm | `tasks.ts`, `tasks.test.ts`, `activity-record.ts`, `activity-record.test.ts`, `docs/06-api.md` | Claude tự làm | 4 test mới |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `fix(T071): P1` | 4 test mới | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| — | — | — | không có phát hiện | — |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| — | Không có phát hiện cần sửa | — |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** `changedTaskFields` so input với hiện trạng nên PATCH không đổi gì thì im lặng; câu activity cắt 200 ký tự lúc ghi.

**Pull Request:** điền khi mở PR.
