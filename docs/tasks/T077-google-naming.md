# T077 · Đổi tên drive-switch / drive-status theo phạm vi Google; gộp helper lỗi Prisma (dòng T99)

| | |
|---|---|
| Nhánh | `refactor/T077-google-naming` |
| Tạo từ | `develop` @ `4ca08cb` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T99** "Dọn code: đổi tên drive-switch / drive-status theo phạm vi Google; gộp helper lỗi Prisma".

## 1. Docs – yêu cầu

**Mục tiêu:** Tên file / component khớp phạm vi (cả Drive lẫn Calendar); một nơi duy nhất cho helper lỗi Prisma.

**Phạm vi:**
- `drive-status.ts` → `google-status.ts`; `drive-switch.tsx` → `google-switch.tsx`, `DriveSwitch` → `GoogleSwitch`.
- `core/prisma-errors.ts` thay năm bản sao ở `tasks.ts`, `task-files.ts`, `projects.ts`, `spaces.ts`.
- Cập nhật docs 02, 04.

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] Không còn `drive-status`, `drive-switch`, `DriveSwitch` ngoài `docs/tasks`.
- [x] Mỗi helper lỗi Prisma chỉ định nghĩa ở `core/prisma-errors.ts`, có test.
- [x] typecheck, lint, test (5211 ở src/modules, core, shared) xanh.

**Tài liệu bị ảnh hưởng:** 02, 04

## 2. Kế hoạch từng phần

Cỡ: chuẩn (đổi tên nhiều file, không vùng nhạy cảm, không đổi hành vi)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Đổi tên + gộp helper | 17 file (tên, import, 4 file server), `core/prisma-errors.ts` | Claude tự làm | `prisma-errors.test.ts` (10 test) |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `refactor(T077): P1` | `prisma-errors.test.ts` (10 test) | xanh | xanh | xanh | xanh |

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

**Tóm tắt:** Tên theo phạm vi Google và helper lỗi Prisma gộp một chỗ; hành vi không đổi.

**Pull Request:** điền khi mở PR.
