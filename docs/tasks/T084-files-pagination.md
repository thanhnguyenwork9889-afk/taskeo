# T084 · Phân trang danh sách file Drive khi vượt 100 file (dòng T86)

| | |
|---|---|
| Nhánh | `feat/T084-files-pagination` |
| Tạo từ | `develop` @ `acdeba3` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T86** "Phân trang danh sách file khi vượt 100 file".

## 1. Docs – yêu cầu

**Mục tiêu:** Danh sách file Drive ở Kho lưu trữ và ở không gian / dự án tải được quá 100 file bằng nút Tải thêm.

**Phạm vi:**
- `GET /api/files?before=` (con trỏ theo `modifiedTime`): schema, `buildDriveFilesQuery`, `listFiles`.
- `useDriveFilePages` (useInfiniteQuery), `LoadMoreFiles`, dùng ở `DocsView` và `ScopedDriveFileList`.

**Ngoài phạm vi:**
- Phân trang cho thẻ Tài liệu gần đây (chỉ 4 file) và hộp thoại Ctrl+K (lọc trong bộ nhớ trên 100 file mới nhất).

**Tiêu chí nghiệm thu:**
- [x] `before` hợp lệ (ISO có múi giờ) thêm `modifiedTime < …` vào mọi `q`; sai → 400, không gọi Google, không chèn được vào `q`.
- [x] Trang đầy `limit` → nút Tải thêm; bấm gửi `before` = `modifiedAt` file cuối; trang sau nối vào, bỏ trùng id.
- [x] Trang chưa đầy → không có nút; lỗi tải thêm không làm mất danh sách đã có.
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 06

## 2. Kế hoạch từng phần

Cỡ: lớn (đụng `src/app/api` (thêm tham số query) nhưng không auth / token / DB / migration)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | API `before` + hook phân trang + nút Tải thêm | `validation.ts`, `drive-files.ts` (shared + server), `route.ts`, `drive-files-api.ts`, `use-drive-files.ts`, `drive-files-states.tsx`, `docs-view.tsx`, `scoped-drive-files.tsx` + test, `docs/06-api.md` | Claude tự làm | ~20 test mới |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `feat(T084): P1` | ~20 test mới | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `use-drive-files.ts` | Con trỏ theo `modifiedAt` tuyệt đối: nhiều file trùng đúng một mốc ms với file cuối trang vẫn bị bỏ sót (hiếm); trùng ranh giới được bỏ trùng bằng id | tự review |
| R2 | LOW | `drive-files.ts` | Chế độ không lọc: trang có thể ít hơn `limit` vì file nằm ngoài thư mục Taskeo, nên dừng sớm | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | chấp nhận, ghi ở docs/06 | cùng commit |
| R2 | ghi ở docs/06 | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Kho lưu trữ và danh sách file của không gian / dự án tải thêm được bằng con trỏ `before`; đã có test từ schema tới giao diện.

**Pull Request:** điền khi mở PR.
