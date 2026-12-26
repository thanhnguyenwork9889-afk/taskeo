# T132 · Bỏ bốn chỗ vướng khi dùng hằng ngày

| | |
|---|---|
| Nhánh | `feat/T132-daily-friction` |
| Tạo từ | `develop` @ `fc74ee0` |
| Trạng thái | done |
| Ngày tạo | 2026-12-26 |

Nguồn: không có dòng trong sheet (người dùng yêu cầu trong chat ngày 2026-12-26, sau khi dùng thử app).

## 1. Docs – yêu cầu

**Mục tiêu:** ghi một việc và mở một việc không phải đi vòng.

**Phạm vi:**
- Hộp "Tạo công việc mới" có Hạn chót và Ưu tiên.
- Bấm tên việc ở Tổng quan, Lịch, Dự án, Không gian thì mở chi tiết ở trang Công việc.
- Trang Công việc (danh sách và Kanban) xếp theo hạn chót.
- Quay lại tab thì dữ liệu đã cũ tự tải lại.
- Hộp sửa không gian / dự án chỉ gửi trường đã sửa (phát sinh từ việc tự tải lại, R5).

**Ngoài phạm vi:**
- Bố cục điện thoại (người dùng nói chưa đụng).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Tạo việc có hạn và ưu tiên → lưu đúng cả hai; để trống hạn vẫn tạo được.
- [x] Bấm tên việc ở bốn nơi trên → `/tasks?task=<id>` với chi tiết đang mở.
- [x] Trong mỗi nhóm: hạn gần nhất trước, không hạn cuối, cùng hạn thì ưu tiên cao trước; nhóm Xong: vừa xong trước.
- [x] Quay lại tab sau hơn 60 giây (lịch: 5 phút) → thấy thay đổi từ máy khác; đang có lần ghi chưa xong thì không tải đè.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc

## 2. Kế hoạch từng phần

Cỡ: chuẩn (chỉ client, nhiều module; không đụng API, auth, Prisma: API đã nhận `priority` từ trước)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Cả bốn thay đổi | `modules/shell`, `modules/workspace`, `modules/tasks`, `modules/dashboard`, `modules/calendar`, `shared/` | Claude | create-plan, workspace-sync, task-order, task-title-link, create-dialog, tải lại theo focus, đồng hồ phiên |

Claude tự viết code thay vì giao agent: bốn thay đổi ngắn, dùng chung file, và người dùng muốn làm nhanh.

Rủi ro / phụ thuộc:
- Tải lại theo focus có thể đè bản lạc quan → bỏ qua khi còn lần ghi đang bay.

Duyệt kế hoạch: ☑ không cần duyệt (cỡ chuẩn)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build (chỉ phần cuối; phần trước ghi —) |
|---|---|---|---|---|---|---|
| P1 | `73edd56` | create-plan, workspace-sync, task-order, task-title-link, create-dialog, workspace-provider-focus, session-clock | xanh | xanh | xanh | xanh |

Thử tay ở chế độ demo (trình duyệt): tạo việc có hạn hôm nay, ưu tiên Khẩn cấp → hiện ở Tổng quan; bấm tên → mở đúng chi tiết ở `/tasks?task=…`; các nhóm xếp đúng thứ tự. Lịch, Dự án, Không gian dùng chung `TaskListRow`; tự tải lại kiểm bằng test, chưa thử với tài khoản Google thật.

## 4. Review code

Reviewer đã chạy: `layer-reviewer`, `typescript-reviewer`

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | HIGH | `workspace-actions.ts:49` | `createTask` (demo) nhận ưu tiên mà chưa có test | layer |
| R2 | MEDIUM | `calendar-events-query.ts:62`, `today-calendar-query.ts:36`, `activity-card-query.ts:60,83` | Cờ tải lại theo focus chưa có test | layer |
| R3 | MEDIUM | file này | Tiêu chí ghi 60 giây nhưng lịch là 5 phút | layer |
| R4 | MEDIUM | file này | Thiếu mục 3; cỡ chuẩn mà ghi "nhỏ" | layer |
| R5 | MEDIUM | `space-edit-dialog.tsx`, `project-edit-dialog.tsx` | Dữ liệu tải lại khi hộp sửa đang mở → lưu ghi đè trường không sửa | typescript |
| R6 | LOW | `create-dialog.tsx` | `StoreCreateDialog` dài hơn 50 dòng | layer |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1, R2 | đã thêm test | `e3894c9` |
| R3, R4 | đã sửa file này | commit final summary |
| R5 | đã sửa: so với bản lúc mở hộp thoại, chỉ gửi tên khi đổi; có test cho cả hai hộp | `e3894c9` |
| R6 | đã tách `useCreateSubmit` và `KindFields` | `e3894c9` |

Kết quả 4 lệnh sau khi sửa: typecheck, lint, test (6463), build đều xanh.

## 6. Review lại

Vòng 1: `typescript-reviewer` không có phát hiện. `layer-reviewer` có R7 (LOW): `SpaceEditDialog` và `ProjectEditDialog` dài 60 dòng → đã tách `useSpaceEdit`, `useProjectEdit` (chuyển nguyên code, không đổi hành vi); typecheck, lint, test, build chạy lại đều xanh.

## 7. Final

**Tóm tắt:** tạo việc đặt được hạn chót và ưu tiên; tên việc ở Tổng quan, Lịch, Dự án, Không gian mở thẳng chi tiết; trang Công việc xếp theo hạn; quay lại tab thì dữ liệu cũ tự tải lại. Kèm theo: hộp sửa không gian / dự án không ghi đè trường không sửa.

**Tiêu chí nghiệm thu:** đạt cả bốn (mục 1).

**Tài liệu đã cập nhật:** 04

**Pull Request:** không mở; gộp thẳng vào `develop` bằng merge commit theo cho phép của người dùng (2026-12-22).

**Sheet nhiệm vụ:** không có dòng.

**Còn việc dở:** không.
