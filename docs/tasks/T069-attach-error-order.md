# T069 · Docs: thứ tự lỗi của hai route gắn file (dòng T100)

| | |
|---|---|
| Nhánh | `docs/T069-attach-error-order` |
| Tạo từ | `develop` @ `4ca08cb` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T100** "Docs: ghi thứ tự lỗi too_many_files / already_attached vào docs/06".

## 1. Docs – yêu cầu

**Mục tiêu:** `docs/06-api.md` nêu rõ thứ tự các mã lỗi của `POST /api/tasks/[id]/files` và `POST /api/files/attach`.

**Phạm vi:** hai dòng bảng route trong `docs/06-api.md`, đối chiếu `task-files.ts` và `drive-files.ts`.

**Ngoài phạm vi:** đổi hành vi code.

**Tiêu chí nghiệm thu:**
- [x] Dòng `POST /api/tasks/[id]/files` ghi thứ tự: 404 công việc → `too_many_files` → lỗi Drive → `already_attached`.
- [x] Dòng `POST /api/files/attach` ghi thứ tự: 404 → thư mục đích → lỗi Drive / `invalid_target` → `already_attached`.

**Tài liệu bị ảnh hưởng:** 06.

## 2. Kế hoạch từng phần

Cỡ: nhỏ (chỉ đổi `docs/`)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Ghi thứ tự lỗi | `docs/06-api.md` | Claude tự làm | không |

Duyệt kế hoạch: ☑ không cần duyệt (cỡ nhỏ)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `docs(T069): P1 error order` | không | bỏ (chỉ tài liệu) | bỏ | bỏ | bỏ |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff (chỉ tài liệu), đối chiếu từng bước với code.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `docs/06-api.md` | bản nháp ghi 403 trước bước thư mục đích, sai với `attachFile` | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa theo `drive-files.ts` | cùng commit P1 |

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** thứ tự lỗi của hai route gắn file đã có trong `docs/06-api.md`.

**Pull Request:** điền khi mở PR.
