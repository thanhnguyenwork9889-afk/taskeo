# T073 · Tiêu đề tab cho các trang còn lại (dòng T93)

| | |
|---|---|
| Nhánh | `feat/T073-page-metadata` |
| Tạo từ | `develop` @ `4ca08cb` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T93** "Metadata (tiêu đề tab) cho các trang còn lại".

## 1. Docs – yêu cầu

**Mục tiêu:** Mọi trang có `<title>` riêng: Tổng quan, Công việc, Không gian, Dự án, Đăng nhập, Không tìm thấy trang.

**Phạm vi:**
- `PAGE_TITLE` trong `labels.ts`.
- `export const metadata` ở 7 trang / not-found.
- Test chặn trang mới thiếu tiêu đề.

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] Các trang `/`, `/tasks`, `/spaces`, `/spaces/[id]`, `/projects/[id]`, `/login`, not-found có tiêu đề từ `PAGE_TITLE`.
- [x] `/docs` và `/calendar` giữ tiêu đề theo tham số.
- [x] `pages-gated.test.ts` fail nếu thêm trang trong `(app)` mà không khai tiêu đề.
- [x] typecheck, lint, test xanh.

**Tài liệu bị ảnh hưởng:** không

## 2. Kế hoạch từng phần

Cỡ: nhỏ (nhiều file nhưng mỗi file một dòng, không vùng nhạy cảm)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | PAGE_TITLE + metadata từng trang + test | `labels.ts`, 7 file `page.tsx` / `not-found.tsx`, `pages-gated.test.ts`, `labels.test.ts` | Claude tự làm | 2 test mới (1 it.each) |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `feat(T073): P1` | 2 test mới (1 it.each) | xanh | xanh | xanh | xanh |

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

**Tóm tắt:** Các trang còn lại có `<title>` riêng qua `metadata` tĩnh; `title.template` thêm đuôi tên app.

**Pull Request:** điền khi mở PR.
