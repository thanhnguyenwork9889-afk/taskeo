# T132 · Bỏ bốn chỗ vướng khi dùng hằng ngày

| | |
|---|---|
| Nhánh | `feat/T132-daily-friction` |
| Tạo từ | `develop` @ `fc74ee0` |
| Trạng thái | 4-review |
| Ngày tạo | 2026-12-26 |

Nguồn: không có dòng trong sheet (người dùng yêu cầu trong chat ngày 2026-12-26, sau khi dùng thử app).

## 1. Docs – yêu cầu

**Mục tiêu:** ghi một việc và mở một việc không phải đi vòng.

**Phạm vi:**
- Hộp "Tạo công việc mới" có Hạn chót và Ưu tiên.
- Bấm tên việc ở Tổng quan, Lịch, Dự án, Không gian thì mở chi tiết ở trang Công việc.
- Trang Công việc (danh sách và Kanban) xếp theo hạn chót.
- Quay lại tab thì dữ liệu đã cũ tự tải lại.

**Ngoài phạm vi:**
- Bố cục điện thoại (người dùng nói chưa đụng).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [ ] Tạo việc có hạn và ưu tiên → lưu đúng cả hai; để trống hạn vẫn tạo được.
- [ ] Bấm tên việc ở bốn nơi trên → `/tasks?task=<id>` với chi tiết đang mở.
- [ ] Trong mỗi nhóm: hạn gần nhất trước, không hạn cuối, cùng hạn thì ưu tiên cao trước; nhóm Xong: vừa xong trước.
- [ ] Quay lại tab sau hơn 60 giây → thấy thay đổi từ máy khác; đang có lần ghi chưa xong thì không tải đè.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc

## 2. Kế hoạch từng phần

Cỡ: chuẩn (chỉ client, nhiều module; không đụng API, auth, Prisma: API đã nhận `priority` từ trước)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Cả bốn thay đổi (nhỏ, Claude tự làm) | `modules/shell`, `modules/workspace`, `modules/tasks`, `modules/dashboard`, `modules/calendar`, `shared/` | Claude | create-plan, workspace-sync, task-order, task-title-link, create-dialog, tải lại theo focus, đồng hồ phiên |

Rủi ro / phụ thuộc:
- Tải lại theo focus có thể đè bản lạc quan → bỏ qua khi còn lần ghi đang bay.

Duyệt kế hoạch: ☑ không cần duyệt (cỡ chuẩn)
