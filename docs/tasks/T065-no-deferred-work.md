# T065 · Luật không chừa việc để sau

| | |
|---|---|
| Nhánh | `docs/T065-no-deferred-work` |
| Tạo từ | `develop` @ `b2b6b47` |
| Trạng thái | done |
| Ngày tạo | 2026-12-17 |

Nguồn: không có dòng trong sheet (người dùng yêu cầu trong chat).

## 1. Docs – yêu cầu

**Mục tiêu:** không chừa việc để sau; mọi việc phải giải quyết hết trong một task. Áp dụng ngay cho việc dở của T064.

**Phạm vi:**
- Luật `.claude/rules/no-deferred-work.md`; đồng bộ skill `/task`, `docs/07`, mẫu nhiệm vụ, mẫu PR.
- Việc dở của T064: eslint bỏ qua `.claude/worktrees/`; mốc dò DST 2026 → 2024 ở `calendar-window.test.ts`; ca `Antarctica/Troll`; ghim TZ `Asia/Tokyo` thay `Asia/Ho_Chi_Minh`.
- Ghi chú hoãn cũ trong `docs/` (người dùng duyệt 2026-12-17): hộp thoại tạo / gắn tài liệu lấy không gian, dự án từ `useWorkspace()`; màu sự kiện xấp xỉ ghi là **không làm**; hai mục T73 trỏ về dòng T73; ghi chú thông báo sai tài khoản đã cũ, sửa câu.
- Ghi chú hoãn trong `calendar-grid.ts` (người dùng duyệt 2026-12-17): sự kiện có giờ kéo nhiều ngày hiện giờ bắt đầu ở ô đầu, "Cả ngày" ở ô giữa, "đến HH:mm" ở ô cuối (kết thúc đúng 00:00 thì ô cuối là "Cả ngày"); thẻ lịch hôm nay theo cùng luật.
- Phát hiện review: câu sai ở `docs/03`, dòng lỗi thời ở `docs/tasks/README.md`.

**Ngoài phạm vi:** file nhiệm vụ đã `done` và ghi chú cũ trong sheet (hồ sơ lịch sử).

**Tiêu chí nghiệm thu:**
- [x] Luật nằm trong `.claude/rules/`.
- [x] Skill, `docs/07`, mẫu nhiệm vụ và mẫu PR không còn chỗ nào cho phép hoãn phát hiện.
- [x] `npm run lint` nguyên bản xanh.
- [x] `typecheck`, `test`, `build` xanh; `test` xanh cả khi shell đặt `TZ=UTC`.

## 2. Kế hoạch từng phần

Người dùng giao trực tiếp trong chat ("Dọn hết rồi push", 2026-12-17) nên không lập kế hoạch riêng.

## 3. Thực hiện + kiểm thử

Commit `2922483` (luật), `e673193` (việc dở T064). Test canh TZ đỏ trước khi đổi sang `Asia/Tokyo`.

Commit `9943635`, `909948e`, `2cabd96` (hộp thoại). Kiểm tay ở configured 2026-12-17: mở "Tạo tài liệu" và "Gắn file từ Drive", không gian / dự án hiện đúng, console sạch, không còn request riêng; không tạo / gắn file nào.

Commit `65146fc`, `b42ad24` (lịch nhiều ngày).

## 4–6. Review

- Vòng 1 (`layer-reviewer`, `typescript-reviewer`): 1 HIGH (mẫu PR), 3 MEDIUM (file nhiệm vụ, "chưa kiểm" ở lượt B, mẫu nhiệm vụ), vài LOW → sửa ở `882a8c0`.
- Vòng 2 (trên diff sửa): chỉ LOW (ca canh DST, cách ghi "sai" trong skill, chú thích backlog và chú thích ca test) → sửa hết ở commit kế tiếp, kiểm bằng 4 lệnh.
- Phần hộp thoại: vòng 1 (1 HIGH lựa chọn biến mất, 2 MEDIUM, LOW) → `909948e`; vòng 2 (1 MEDIUM, 5 LOW) → `2cabd96`; vòng cuối sạch.
- Phần lịch: vòng 1 (1 MEDIUM, 4 LOW) → `b42ad24`; vòng cuối sạch.
- Kết quả cuối: `typecheck`, `lint`, `build` xanh; `npm test` 214 file / 5661 test.

## 7. Final

**Tóm tắt:** thêm luật không chừa việc để sau và đồng bộ quy trình; dọn bốn việc dở của T064.

**Còn việc dở:** không.

**Chờ PR:** xem bằng mắt nhãn sự kiện nhiều ngày (ô tuần / tháng và thẻ hôm nay, cột giờ hẹp). Cần tài khoản đã kết nối Google Calendar có một sự kiện như vậy; tài khoản dev hiện chưa kết nối Calendar. Mới kiểm bằng test.

**Pull Request:** điền khi mở PR
