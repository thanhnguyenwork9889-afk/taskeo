# T131 · Chạy các test case còn lại (tab Test case)

| | |
|---|---|
| Nhánh | `test/T131-test-case-run` |
| Tạo từ | `develop` @ `5cff7f9` |
| Trạng thái | done |
| Ngày tạo | 2026-12-23 |

Nguồn: không có dòng trong tab Nhiệm vụ; tab **Test case** của sheet nhiệm vụ, người dùng đề nghị.

## 1. Docs – yêu cầu

**Mục tiêu:** chạy các test case còn ghi "Chưa chạy" trong tab Test case, sửa lỗi tìm thấy (có test), ghi kết quả vào tab đó.

**Phạm vi:**
- TC01–TC06, TC08–TC13, TC15–TC32, TC34, TC40–TC44, TC49.
- Sửa mọi lỗi tìm thấy.

**Ngoài phạm vi:**
- Test case đã ghi "Đạt".
- Đụng dữ liệu thật trên production hay Neon dev (Neon dev chỉ đọc, để xem token đã mã hoá).

**Tiêu chí nghiệm thu:**
- [x] Mỗi test case trong phạm vi có kết quả kèm bằng chứng, hoặc lý do chưa kiểm được.
- [x] Mọi lỗi tìm thấy đã sửa, có test; typecheck, lint, test, build xanh.
- [x] TC41 (cài app lên màn hình chính của điện thoại): bỏ theo người dùng (23/12/2026).

**Tài liệu bị ảnh hưởng:** 02 Google, 04 kiến trúc

## 2. Kế hoạch từng phần

Cỡ: chuẩn (chạy test rồi sửa lỗi giao diện và cấu hình trang lỗi đăng nhập; không migration)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Chạy test case trên bản build cô lập (Postgres riêng, 500 việc, 20 không gian) | — | tự làm | TC25, TC29 trong `dates.test.ts` |
| P2 | Lỗi 1: huỷ ở màn hình Google | `core/auth/auth.ts`, `modules/auth` | tự làm | `login-error*.test`, `auth.test.ts` |
| P3 | Lỗi 2, 3: mất mạng khi sửa công việc | `modules/tasks` | tự làm | `text-*.test.ts`, `task-drawer.hook.test.tsx`, `tasks-view-delete.hook.test.tsx` |
| P4 | Lỗi 4: không đăng xuất được trên điện thoại | `modules/shell` | tự làm | `sidebar.hook.test.tsx` |

Duyệt kế hoạch: ☑ không cần duyệt (cỡ nhỏ / chuẩn)

## 3. Thực hiện + kiểm thử

### Lỗi tìm thấy

| Lỗi | Test case | Hiện tượng | Sửa |
|---|---|---|---|
| 1 | TC02 | Bấm Huỷ ở Google → trang lỗi mặc định tiếng Anh của Auth.js | `pages.error` → `/login?error=…`, thông báo tiếng Việt |
| 2 | TC43 | Mất mạng khi sửa Tên / Mô tả: chữ vừa gõ mất, không thử lại được | Giữ chữ, báo dưới ô, nút Thử lại; rời trang thì trình duyệt hỏi |
| 3 | TC43 | Mất mạng mà đóng ngăn mở từ `?task=` → Next tải lại cả trang, mất hết | `history.replaceState` thay `router.replace` |
| 4 | TC06 | Điện thoại không có nút Đăng xuất (topbar bị ẩn dưới md) | Email và Đăng xuất ở cuối ngăn điều hướng |

### Kết quả từng test case

"Bản cô lập" = bản build production chạy ở máy với Postgres riêng và hai người dùng giả. "T130" = lần chạy trên production ngày 23/12/2026.

| TC | Kết quả | Bằng chứng |
|---|---|---|
| TC01 | Đạt | T130 (A4): đăng nhập, đúng tên và avatar. Neon dev: cả hai tài khoản có refresh_token. Chưa thử với tài khoản Google mới tinh |
| TC02 | Đạt sau khi sửa lỗi 1 | Bản cô lập: callback `access_denied` giả lập → `/login`, thông báo tiếng Việt |
| TC03 | Đạt | Neon dev (chỉ đọc): mọi token bắt đầu bằng `v1:` hoặc `v2:` (định dạng mới từ T086) |
| TC04 | Đạt | `client.real-library.test.ts`, `client.test.ts` |
| TC05 | Đạt | T059 (15/12/2026) |
| TC06 | Đạt sau khi sửa lỗi 4 | T130 (A6) trên máy tính; bản cô lập ở 390px: về /login, phiên bị xoá, Back và `/` đều về /login |
| TC08 | Đạt | Thiếu TOKEN_ENCRYPTION_KEY: `/`, `/tasks` về /login nêu tên biến, API 503 |
| TC09, TC10, TC11 | Đạt | Bản cô lập: 13 API trả 401; 12 lời gọi sang dữ liệu người khác trả 404; dữ liệu sai trả 400; DB không đổi |
| TC12, TC13, TC15, TC16, TC17 | Đạt | Bản cô lập (API + DB) và T130; trùng tên trả 409 |
| TC18 | Đạt | Chrome: 500 → 501 việc, hiện ngay |
| TC19, TC20, TC23 | Đạt | Bản cô lập: 400; completedAt có / về null; 400 |
| TC21 | Đạt | Chrome, kéo bằng chuột thật từ tiêu đề và chữ trên thẻ; DB đã lưu. T130 bỏ mục này (D6) |
| TC22 | Đạt | 4 bộ lọc cùng lúc ra đúng 6 việc như tính độc lập |
| TC24, TC25 | Đạt | "Quá hạn" và số đếm 102 khớp; test 23:30 giờ Việt Nam |
| TC26 | Đạt | DB và nhật ký ghi đúng; T130 |
| TC27, TC28 | Đạt | 25%, 125/500, khớp DB; đủ 7 ngày |
| TC29 | Đạt | Test mới cho từng mốc giờ Việt Nam |
| TC30, TC31, TC32 | Đạt | T130 (B1, B2, C1, F1) trên production |
| TC34 | Đạt | T058 (15/12/2026): lời mời kết nối Drive |
| TC40 | Đạt | 390px, 7 trang và /login: không tràn ngang, thanh tab đủ 5 mục, không nút nào nằm ngoài màn hình; T130 ở 375px |
| TC41 | Bỏ qua, bỏ theo người dùng (23/12/2026) | Manifest và 4 icon trả 200; chưa cài thử trên điện thoại thật |
| TC42 | Đạt | 500 việc, 20 không gian: Tổng quan 206 ms, cuộn trung vị 6,1 ms/khung (máy và DB cục bộ) |
| TC43 | Đạt sau khi sửa lỗi 2, 3 | Chrome offline: báo lỗi, giữ chữ, đóng mở ngăn vẫn còn; có mạng bấm Thử lại, DB đúng chữ |
| TC44 | Đạt | T130 trên production |
| TC49 | Đạt | `account-link*.test.ts` |

| Phần | Commit | typecheck | lint | test | build |
|---|---|---|---|---|---|
| P1, P2, P3 | `d958ab2`, `78ae713`, `d2c8006` | ✓ | ✓ | ✓ | — |
| P4 | `d7327ab` | ✓ | ✓ | 6445 ✓ | ✓ |

## 4. Review code

Reviewer đã chạy: `security-reviewer`, `typescript-reviewer`, `layer-reviewer`.

| # | Mức | Vấn đề | Reviewer |
|---|---|---|---|
| R1 | CRITICAL | Mất mạng thật bị coi là đã lưu vì cache lạc quan đã mang chữ đó | typescript, layer |
| R2 | HIGH | Gõ tiếp thì lỗi lưu bị bỏ qua | typescript |
| R3 | MEDIUM | Đóng / mở ngăn trong lúc chờ, bản nháp cũ | typescript, layer |
| R4 | MEDIUM | Bản nháp cũ có thể đè giá trị mới hơn | security, typescript |
| R5 | LOW | Server từ chối thì ô giữ giá trị lạc quan | typescript |
| R6 | LOW | `hasSession` đặt ở `app/` | layer |
| R7 | LOW | `docs/02` nói trang lỗi mặc định của Auth.js | layer |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1–R6 | đã sửa | `78ae713` |
| R7 | đã sửa | commit tài liệu |

## 6. Review lại

Vòng 1 (`d958ab2..78ae713`): R1–R6 đã hết. Phát hiện mới, sửa ở `d2c8006`:

| # | Mức | Vấn đề | Xử lý |
|---|---|---|---|
| R8 | MEDIUM | Phản hồi 2xx sai dạng (Wi-Fi công cộng) làm mất bản nháp | coi là lỗi thử lại được |
| R9 | MEDIUM | Đóng tab mất chữ mà không hỏi (gồm cả khi 401 phải đăng nhập lại) | `guardUnsavedDrafts` |
| R10 | LOW | Bản nháp che giá trị mới của server, không bỏ được | nút Dùng bản đã lưu |
| R11 | — | Tự phát hiện: test "mất mạng" không chặn GET | chặn cả GET |

Vòng 2 (`78ae713..d7327ab`): R8–R11 đã hết. Phát hiện mới, đã sửa:

| # | Mức | Vấn đề | Xử lý |
|---|---|---|---|
| R12 | MEDIUM | Đăng xuất xong trình duyệt mới hỏi về chữ chưa lưu | hỏi trước khi xoá phiên, xong thì bỏ nháp |
| R13 | MEDIUM | Gõ thêm rồi bấm Dùng bản đã lưu lại thành lưu chữ | rời ô sang hai nút thì chưa lưu |
| R14 | LOW | Nháp của công việc đã xoá vẫn làm trình duyệt hỏi | `usePruneTaskDrafts` |
| R15 | LOW | `docs/04` thiếu lớp chặn thứ hai | đã ghi |
| R16 | LOW | Đăng xuất không hỏi khi chữ còn đang lưu dở (review lại phần sửa R12) | hỏi cả bản nháp đang lưu |

Bốn lệnh trên code cuối: typecheck, lint, test (6447), build đều xanh.

## 7. Final

**Tóm tắt:** 36 trên 37 test case trong phạm vi đạt, bốn lỗi thật đã sửa và có test. TC41 bỏ theo người dùng (23/12/2026).

**Tài liệu đã cập nhật:** `docs/02-google-cloud.md`, `docs/04-architecture.md`

**Pull Request:** không mở; người dùng cho phép (22/12/2026) đưa task xong thẳng lên `develop`.

**Sheet nhiệm vụ:** tab Test case, cột Trạng thái và Ghi chú.

**Còn việc dở:** không. TC41 bỏ theo người dùng (23/12/2026): cần điện thoại thật.
