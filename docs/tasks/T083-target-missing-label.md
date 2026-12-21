# T083 · Nhãn "File gốc đã bị xoá" ở danh sách không lọc và file gắn vào công việc (dòng T118)

| | |
|---|---|
| Nhánh | `feat/T083-target-missing-label` |
| Tạo từ | `develop` @ `98611f7` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T118** "Nhãn "File gốc đã bị xoá" ở danh sách không lọc và file gắn vào công việc".

## 1. Docs – yêu cầu

**Mục tiêu:** Người dùng thấy file gốc đã mất ở danh sách file không lọc (Ctrl+K, trang tài liệu) và ở file đã gắn vào công việc.

**Phạm vi:**
- `listFiles` kiểm đích lối tắt cả khi không lọc theo không gian / dự án.
- Drawer công việc (configured): file đã gắn mà lối tắt tới nó trong danh sách không gian có `targetMissing` → nhãn, không còn liên kết, vẫn bỏ gắn được (`missingTargetIds`).

**Ngoài phạm vi:**
- Kiểm trạng thái từng file đã gắn bằng Google mỗi lần mở drawer (đổi `GET /api/tasks/[id]/files` từ chỉ đọc DB thành phụ thuộc Google, đã được T042 cố ý tách); vì vậy file đã gắn chỉ được đánh dấu khi không gian còn lối tắt tới nó trong danh sách vừa tải (giới hạn của `limit`).

**Tiêu chí nghiệm thu:**
- [x] `GET /api/files` không lọc có `targetMissing: true` cho lối tắt mất file gốc; không có lối tắt → không gọi kiểm.
- [x] Drawer: file đã gắn có file gốc mất (theo danh sách không gian) hiện nhãn, mất liên kết, nút bỏ gắn còn dùng.
- [x] File đã gắn không bị đánh dấu thì giữ nguyên liên kết.
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 06

## 2. Kế hoạch từng phần

Cỡ: chuẩn (không đổi API contract, không vùng nhạy cảm mới (listFiles đã kiểm đích từ T035))

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Bỏ giới hạn không lọc + nhãn ở drawer | `drive-files.ts`, `task-files-state.ts`, `task-files-section.tsx` + test, `docs/06-api.md` | Claude tự làm | 6 test mới |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `feat(T083): P1` | 6 test mới | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `task-files-section.tsx` | Nhãn chỉ hiện khi danh sách file của không gian (mặc định 20 file mới nhất) chứa lối tắt tới file đã gắn; file cũ hơn không được đánh dấu | tự review |
| R2 | LOW | `drive-files.ts` | Danh sách không lọc tốn thêm tối đa `limit` lần `files.get` (5 song song, hạn 5 s, fail-open) | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | ghi ở Ngoài phạm vi; hạn chế do không gọi Google thêm khi mở drawer | cùng commit |
| R2 | chấp nhận; `checkShortcutTargets` đã có hạn riêng và không ném | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Danh sách file không lọc đánh dấu `targetMissing`; drawer hiện nhãn cho file đã gắn có lối tắt mất file gốc trong danh sách không gian.

**Pull Request:** điền khi mở PR.
