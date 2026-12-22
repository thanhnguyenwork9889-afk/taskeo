# T091 · Dọn các mục LOW còn lại của review T011, T034–T039, T041, T044, T049 (dòng T126)

| | |
|---|---|
| Nhánh | `chore/T091-low-cleanup` |
| Tạo từ | `develop` @ `ce5c625` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T126** "Dọn các mục LOW còn lại của review (T011, T034–T039, T041, T044, T049)".

## 1. Docs – yêu cầu

**Mục tiêu:** Xử lý hết các mục LOW mà các task cũ ghi "để sau", theo luật không chừa việc để sau.

**Phạm vi:**
- T011: mã `?drive=` một nguồn, ký tự điều khiển trong đường dẫn nội bộ, test cookie của Auth.js.
- T034: kiểu thẻ thống kê, export thừa, hằng lặp, test khoá query, ca 401 / 403 ở trang dự án.
- T035: gom câu "chưa kết nối Drive".
- T036: xoá không gian chạy việc Drive / Calendar nền sau response, `updateSpace` một update, xoá id cũ 0 dòng thì không tạo thư mục, khôi phục thùng rác lỗi thì dừng, kiểu `appProperties`, mock thừa.
- T037, T038, T039, T041, T044: test và tách hàm theo từng mục.
- T049: `migration-safety` (đánh dấu theo loại, thân hàm bằng chuỗi, tag ngoài ASCII, không dấu cách, chống chậm bậc hai, tách `scan`), test `runMigrationCheck` và ánh xạ bước build.
- docs/07: ngoại lệ 404 cho test mutation.

**Ngoài phạm vi:**
- Bỏ theo người dùng (2026-12-22, người dùng giao quyền chọn hướng): **R17** (T036, kiểm scope Drive lặp 3–5 lần mỗi lần tạo / gắn file): giữ nguyên. Lý do: mỗi lần là một truy vấn có chỉ mục, tiết kiệm nhỏ so với 1–3 s gọi Google; cache theo request có nguy cơ giữ quyền cũ sau khi người dùng thu hồi, mà các service Drive cố ý tự kiểm scope để chạy độc lập.
- Bỏ theo người dùng (2026-12-22): **workspace tải 200 hoạt động mới nhất** (T039): giữ nguyên, nhất quán với quyết định giữ lớp workspace ở T088. Giới hạn đã biết: nhật ký trong drawer của công việc rất cũ có thể thiếu nếu workspace có hơn 200 hoạt động mới hơn.

**Tiêu chí nghiệm thu:**
- [x] Mỗi mục trong ghi chú dòng T126 hoặc đã sửa kèm test, hoặc có bằng chứng là đã sửa từ trước / không áp dụng.
- [x] Test mới đỏ được khi hoàn nguyên chỗ sửa (đã kiểm với trùng key của drawer và hiệu năng `migration-safety`).
- [x] typecheck, lint, test, build xanh; docs 02, 03, 06, 07 khớp.

**Tài liệu bị ảnh hưởng:** 02, 03, 06, 07

## 2. Kế hoạch từng phần

Cỡ: lớn (nhiều mục rời nhau trên nhiều module; đụng `core/google`, `core/ops`, route xoá không gian và `proxy`-không)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Dọn LOW theo từng task gốc | xem commit `chore(T091)` | Claude tự làm | ~140 test mới / sửa |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `chore(T091): P1` | ~140 test mới / sửa | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `spaces.ts`, `space-calendar.ts` | Xoá không gian không còn chờ Google: sự kiện lịch / tên thư mục Drive đổi chậm hơn response vài giây, và việc nền không có hạn tổng của route | tự review |
| R2 | MEDIUM | `migration-safety.mts` | Định dạng dòng đánh dấu đổi (phải nêu loại): migration cũ dùng cú pháp cũ sẽ bị chặn | tự review |
| R3 | LOW | `drive-folder-sync.ts` | `restore_failed` làm request tạo file trả `drive_error` thay vì ghi vào thư mục có thể đang trong thùng rác | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | chấp nhận theo khuôn `deleteProject` (T060): ghi vào docs 02 / 06, có log và Sentry context | cùng commit |
| R2 | chưa migration nào dùng đánh dấu (kiểm `prisma/migrations`); docs 03 và thông báo lỗi chỉ cách viết | cùng commit |
| R3 | đúng ý: tránh file vô hình; thử lại sẽ khôi phục | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Dọn xong các mục LOW còn lại của review T011, T034–T039, T041, T044, T049, mỗi mục kèm test. Hai mục là thay đổi thiết kế (kiểm scope lặp, workspace tải 200 hoạt động): bỏ theo người dùng (2026-12-22), lý do ở mục 1.

**Pull Request:** điền khi mở PR.
