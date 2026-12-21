# T079 · Dọn các mục LOW của review T033 (gắn file Drive vào công việc) (dòng T109)

| | |
|---|---|
| Nhánh | `fix/T079-task-drawer-lows` |
| Tạo từ | `develop` @ `53a0368` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T109** "Dọn các mục LOW của review T033 (gắn file Drive vào công việc)".

## 1. Docs – yêu cầu

**Mục tiêu:** Xử lý R7–R13 của review T033.

**Phạm vi:**
- R7 `taskFileErrorMessage`: 2xx sai hình dạng khi gắn → câu "đã gắn nhưng không đọc được phản hồi".
- R8 tách `router.refresh()` khỏi hàm tạo câu lỗi: `useRefreshOnDriveRevoked` + `onError` của `useDrivePicker`.
- R9 `picker-state.ts` giữ `AttachPhase` và `PICKER_INVALID_MESSAGE` cho hook dùng chung.
- R10 `saveTitle` / `saveDescription` thay hai handler dài ở `task-drawer.tsx`.
- R11 bỏ alias `CREATE_DOC_TIMEOUT_CODE`, dùng thẳng `API_TIMEOUT_CODE`.
- R12 `isTaskFileItem` kiểm `DRIVE_FILE_ID_PATTERN`.
- R13 thêm test: `onError` của picker, lối tắt không suy được id ở drawer (ca `cancel()` rồi `choose()` ngay đã có từ trước).

**Ngoài phạm vi:**
- không có

**Tiêu chí nghiệm thu:**
- [x] Hàm tạo câu lỗi không còn tác dụng phụ; 403 `drive_not_connected` vẫn gọi `router.refresh()` đúng một lần.
- [x] POST 201 sai hình dạng không báo "Không gắn được file".
- [x] `isTaskFileItem` từ chối id ngoài `DRIVE_FILE_ID_PATTERN`.
- [x] Không còn `CREATE_DOC_TIMEOUT_CODE`.
- [x] typecheck, lint, test xanh.

**Tài liệu bị ảnh hưởng:** không

## 2. Kế hoạch từng phần

Cỡ: chuẩn (nhiều file nhỏ, không vùng nhạy cảm)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Sửa R7–R13 và test | `task-files-state.ts`, `task-files-api.ts`, `use-task-files.ts`, `use-drive-picker.ts`, `picker-state.ts`, `attach-doc-state.ts`, `create-doc-*.ts`, `task-drawer.tsx` + test | Claude tự làm | 6 test mới, sửa fixture id |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `fix(T079): P1` | 6 test mới, sửa fixture id | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `use-drive-picker.ts` | `onError` chạy cả khi đã unmount (lỗi lúc gửi file đã chọn): giữ nguyên hành vi cũ, vì quyền đã mất thật thì layout cũng phải đọc lại phiên | tự review |
| R2 | LOW | `task-files-state.ts` | Lần đầu dùng `status < 400` bắt nhầm lỗi quá hạn (status 0) | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | giữ có chủ ý, ghi trong chú thích `UseDrivePickerOptions.onError` | cùng commit |
| R2 | đã sửa thành `status >= 200 && status < 400`, test quá hạn đã đỏ rồi xanh | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Các LOW R7–R13 của T033 đã xử lý; hàm tạo câu lỗi thuần, tác dụng phụ nằm ở hook.

**Pull Request:** điền khi mở PR.
