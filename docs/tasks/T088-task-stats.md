# T088 · Route thống kê công việc cho thẻ Hoạt động, bỏ tải mọi công việc (dòng T91, phần thẻ Hoạt động)

| | |
|---|---|
| Nhánh | `perf/T088-task-stats` |
| Tạo từ | `develop` @ `6672ac0` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T91** "Giảm tải GET /api/tasks: route thống kê cho thẻ Hoạt động, lọc / phân trang thay vì tải tối đa 2000 việc".

## 1. Docs – yêu cầu

**Mục tiêu:** Thẻ Hoạt động của tôi không còn tải tới 2000 công việc chỉ để đếm; server đếm sẵn bằng truy vấn tổng hợp.

**Phạm vi:**
- `GET /api/tasks/stats?today=&from=` + `taskStats` (groupBy / count / findMany id), schema query, kiểu `TaskStats`.
- Client thẻ Hoạt động: `fetchTaskStats`, `taskStatsQueryOptions` (key dưới `api-tasks`), hook trả `stats`, `summaryFromCounts` + `completionsByDayFromDoneIds`.
- Xoá `fetchTasks` / `tasksQueryOptions` (không còn nơi dùng).

**Ngoài phạm vi:**
- Lọc / phân trang cho lớp workspace ở layout (T029: kanban, danh sách, tìm kiếm cần toàn bộ công việc ở client). Bỏ theo người dùng (2026-12-22): giữ nguyên, vì với một người dùng tối đa 2000 công việc vẫn đủ nhanh; đổi sang tải theo trang là đổi kiến trúc store, không đáng chi phí.

**Tiêu chí nghiệm thu:**
- [x] Thẻ Hoạt động ở configured gọi `/api/tasks/stats` và không còn gọi `GET /api/tasks`.
- [x] Số `total/done/todo/inProgress` do server đếm; `overdue` theo `today` của thiết bị; biểu đồ bỏ việc đã mở lại nhờ `recentDoneTaskIds`.
- [x] Mọi truy vấn lọc `userId`; `today` / `from` sai → 400, không chạm DB.
- [x] Sang ngày mới key đổi, dữ liệu cũ giữ trong lúc tải; ghi công việc vẫn làm số liệu tải lại (cùng tiền tố `api-tasks`).
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 04, 06

## 2. Kế hoạch từng phần

Cỡ: lớn (thêm route trong `src/app/api` + truy vấn DB; không migration, không auth / token)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Route stats + client thẻ Hoạt động | `task-stats.ts`, `route.ts`, `validation.ts`, `types.ts`, `activity-card-api.ts`, `activity-card-query.ts`, `use-activity-card.ts`, `stats.ts`, `activity-card.tsx` + test, docs 04 / 06 | Claude tự làm | ~50 test mới / sửa |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `perf(T088): P1` | ~50 test mới / sửa | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `task-stats.ts` | `recentDoneTaskIds` dựa vào `completedAt >= from` thay cho "có hoạt động task_done trong cửa sổ": việc được hoàn thành trong cửa sổ rồi bị sửa `completedAt` thủ công sẽ lệch | tự review |
| R2 | LOW | `activity-card.tsx` | Chưa xem thẻ bằng mắt trên trình duyệt thật sau khi đổi nguồn số liệu | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | chấp nhận: `completedAt` chỉ do server ghi (`completedAtFor`); khác nhau chỉ ở dữ liệu cũ sửa tay trong DB | cùng commit |
| R2 | test hook + schema đã phủ; cần người dùng xem một lần | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Thẻ Hoạt động dùng `GET /api/tasks/stats` (đếm ở server) thay vì tải mọi công việc. Phần "lọc / phân trang" cho lớp workspace: bỏ theo người dùng (2026-12-22): giữ nguyên.

**Pull Request:** điền khi mở PR.
