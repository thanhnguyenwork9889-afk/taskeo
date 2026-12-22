# T129 · Kiểm tay sau release

| | |
|---|---|
| Nhánh | `docs/T129-release-manual-check` |
| Tạo từ | `develop` @ `a3e2240` |
| Trạng thái | done |
| Ngày tạo | 2026-12-22 |

Nguồn: sheet nhiệm vụ, dòng **T128** "Kiểm tay sau release".

## 1. Docs – yêu cầu

**Mục tiêu:** chạy tay danh sách [T128](../checklists/T128-kiem-tay-sau-release.md) trên production, ghi kết quả từng mục, sửa lỗi phát hiện được.

**Phạm vi:**
- Mục A–G của danh sách kiểm, trên https://taskeo-zeta.vercel.app.
- Chỉ tạo / sửa / xoá dữ liệu có tiền tố `KT128`.
- Lỗi phát hiện được: sửa có test, gộp `develop` (người dùng cho phép trong yêu cầu).
- Nút xoá công việc ở ngăn chi tiết, có hộp xác nhận, cả demo lẫn configured (lỗi 3; người dùng chọn thêm trong task này, 2026-12-23).

**Ngoài phạm vi:**
- Merge / push `main`; gửi email; cố làm hỏng production.

**Tiêu chí nghiệm thu:**
- [x] Mỗi mục A1–G2 có kết quả: đạt, lỗi, hoặc không kiểm được (kèm lý do).
- [x] Không còn dữ liệu `KT128` (xoá vĩnh viễn chỉ khi người dùng đồng ý).
- [ ] Sheet dòng T128 có ghi chú kết quả.

**Tài liệu bị ảnh hưởng:** không (trừ khi sửa lỗi).

## 2. Kế hoạch từng phần

Cỡ: nhỏ (kiểm tay, kèm ba lỗi sửa bằng thay đổi nhỏ, không migration, không đụng auth / API).

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Kiểm tay A–G, ghi kết quả | `docs/checklists/T128-*.md`, file này | Claude | — |
| P2 | Lỗi 1: chặn rời trang khi còn lần ghi; lỗi 2: chạy hàm ở `sin1` | workspace provider, `vercel.json` | Claude | `pending()`, `beforeunload` |
| P3 | Lỗi 3: nút xoá công việc | workspace (action, provider, demo), `modules/tasks` | Claude | hàm thuần, request, drawer, trang /tasks |

Rủi ro / phụ thuộc:
- Cần người dùng đăng nhập Google và thao tác DevTools ở mục C.

Duyệt kế hoạch: ☑ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P2 | `ca33dd3` | pending(), beforeunload | xanh | xanh | xanh (6357) | xanh |
| Sửa review | `51f0db6`, commit sửa lượt 2 | hộp thoại ngoài `aside`, ngăn tự đóng, cache sau xoá, lịch làm mới nền | xanh | xanh | xanh | xanh |
| P1, P3 | `b6337c9`, `00dda32` | xoá công việc (demo + configured), focus sau xoá | xanh | xanh | xanh (6365) | xanh |

## 4. Review code

`layer-reviewer` và `typescript-reviewer` trên `b6337c9`.

| # | Mức | Phát hiện |
|---|---|---|
| R1 | HIGH | Hộp xác nhận nằm trong `aside` `sticky` nên sidebar / thanh đáy đè lên |
| R2 | HIGH | Callback xoá đến muộn đóng nhầm công việc khác đang mở, hoặc kéo người dùng về /tasks |
| R3 | MEDIUM | Công việc đã xoá còn trong danh sách khi có lần ghi khác đang bay |
| R4 | MEDIUM | Focus rơi về `<body>` sau khi xoá (đã sửa một phần ở `00dda32`) |
| R5 | MEDIUM | File nhiệm vụ và dòng B8 chưa nói tới nút xoá; G1 / G2 chưa ghi |
| R6 | LOW | Lịch hôm nay / lưới Lịch không làm mới sau khi ghi công việc |
| R7 | LOW | Xoá báo lỗi mà công việc vẫn mất: `?task=` và focus còn treo |
| R8 | LOW | `TaskDrawer` không có `key`: hộp xác nhận có thể đổi sang công việc khác |
| R9 | LOW | Chặn rời trang không tính gắn / bỏ gắn file |
| R10 | LOW | Trình duyệt cũ cần `event.returnValue` |
| R11 | LOW | Ghi chú code sai, thiếu test (câu Calendar, quá hạn, thứ tự PATCH → DELETE, toast) |
| R12 | LOW | Nhãn "F1 / F2" trùng tên mục F của danh sách; docs/04 đặt câu `pending()` sai chỗ, thiếu file mới |

## 5. Fix bug

| Phát hiện | Xử lý |
|---|---|
| R1 | Đưa hộp thoại ra ngoài `aside`; kiểm ở bề ngang 375 px trên bản dev |
| R2, R4, R7 | Bỏ callback `onDeleted`; trang /tasks tự đóng ngăn khi công việc đang mở biến khỏi dữ liệu, chỉ lấy focus khi nó đã rơi về `<body>` |
| R3 | `removeFrom`: bỏ khỏi cache ngay khi `DELETE` thành công |
| R5, R12 | Cập nhật file này, danh sách kiểm, docs/04 |
| R6 | Loại ghi `task` và `space-delete` làm mới thêm hai khoá lịch (chuyển hằng sang `shared/constants/query-keys.ts`) |
| R8 | `key={selected.id}` |
| R9 | Sai: `use-task-files.ts` gọi thẳng API, không qua hàng đợi, nên request đã rời trình duyệt khi người dùng tải lại; không có lần ghi nào chờ để mất |
| R10, R11 | Đã sửa, thêm test |

Lỗi tìm thấy khi kiểm tay:

- **Lỗi 1** (B4): ghi cùng một công việc xếp hàng nối nhau; tải lại / đóng tab khi còn hàng thì lần chưa gửi mất im lặng. Tái hiện: sửa tên, mô tả, ưu tiên, trạng thái liên tiếp rồi F5 sau vài giây → trạng thái vẫn cũ. Sửa: `beforeunload` khi còn lần ghi chưa xong.
- **Lỗi 2**: `x-vercel-id` = `hkg1::iad1`, database Neon ở `ap-southeast-1`; PATCH công việc ~3,4 s. Sửa: `vercel.json` `regions: ["sin1"]`. Đo lại sau release.
- **Lỗi 3** (B8): giao diện không có nút xoá công việc (chỉ có API). Sửa: nút ở ngăn chi tiết + hộp xác nhận.

## 6. Review lại

Lượt 1 (`51f0db6`): không còn HIGH.

| # | Mức | Phát hiện | Xử lý |
|---|---|---|---|
| S1 | MEDIUM | Mọi lần ghi công việc chờ tải lại lịch Google | Làm mới nền hai khoá lịch |
| S2 | LOW | GET đang bay đưa công việc đã xoá trở lại | `cancelQueries` trước khi bỏ khỏi cache |
| S3 | LOW | `goneId` có thể xử lý lại khi trang hiện lại | Nhớ id đã xử lý |
| S4 | LOW | Thiếu test (`?task=`, giữ focus, 404, hộp thoại ngoài `aside`, `key`) | Đã thêm |
| S5 | LOW | Nhãn cũ F1 / F3 / F4 trong code | Đổi thành "lỗi 1 / lỗi 3" |
| S6 | LOW | Mục 3 thiếu dòng commit sửa | Đã thêm; đo lại `sin1` và kiểm lại B8 vẫn chờ release |
| S7 | LOW | `ApiWorkspaceProvider` quá 50 dòng | Tách `useUnloadGuard` |

## 7. Final

Kiểm tay xong trên production ngày 22–23/12/2026. Ba lỗi tìm thấy đã sửa và gộp vào `develop` (người dùng cho phép merge và push trong yêu cầu).

Đã kiểm lại sau release (PR #49, `main` `8a31f10`, 23/12/2026): B8 đạt; lỗi 1 đạt (sự kiện `beforeunload` giả lập, chưa bấm F5 thật); lỗi 2 đạt (`sin1`, PATCH 180–260 ms). Dữ liệu thử `KT128 sau release` đã xoá, thư mục Drive vào thùng rác (người dùng đồng ý).

Bỏ theo người dùng (23/12/2026): D1 (chưa có lỗi mới sau khi upload source map), E1 (lịch không đủ 250 sự kiện), F1 (chưa quá 200 hoạt động).

Không kiểm được: D1 (chưa có lỗi mới sau khi upload source map), E1 (lịch không đủ 250 sự kiện), F1 (chưa quá 200 hoạt động). C1–C3 đạt bằng giả lập trong trang, không phải throttling DevTools.
