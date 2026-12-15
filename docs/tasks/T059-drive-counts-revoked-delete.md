# T059 · Số đếm tài liệu Drive thật, thu hồi quyền Google, hộp thoại xoá, file của dự án đã xoá (dòng T117 + T119 + T96 + T95)

| | |
|---|---|
| Nhánh | `fix/T059-drive-counts-revoked-delete` |
| Tạo từ | `develop` @ `b99143d` |
| Trạng thái | done |
| Ngày tạo | 2026-12-15 |

Nguồn: sheet nhiệm vụ, dòng **T117**, **T119**, **T96**, **T95** (người dùng yêu cầu làm một lượt: `/task new Làm 1 lượt T117, T119, T96, T95`).

## 1. Docs – yêu cầu

**Mục tiêu:** gom bốn việc "để sau" của T026 / T029 / T034 / T036 vào một nhánh: (T117) số đếm tài liệu ở configured đọc từ Drive thật thay vì store; (T119) file nằm trong thư mục của dự án đã xoá hiện lại trong app; (T96) sửa R26 của T029; (T95) xử lý thu hồi quyền Google ở picker-token, xoá token bằng `after()`, toast khi quyền bị thu hồi.

**Phạm vi:**
- **T117** — ba chỗ còn đọc số đếm tài liệu từ store: thẻ dự án trong trang không gian (`space-detail.tsx`, `fileCount`), thẻ không gian ở Tổng quan (`dashboard/components/spaces-card.tsx`), hộp thoại xoá không gian / dự án (`spaceDeletionImpact` / `projectDeletionImpact`). Ở configured lấy số đếm từ Drive (cùng nguồn `/api/files` như `ScopedDocCount`); demo giữ nguyên.
- **T119** — dự án bị xoá giữ thư mục Drive nhưng gỡ appProperties Taskeo (T036), nên file bên trong không còn hiện. Hiện lại những file đó trong app (cách làm do bước 2 chốt, vd. file chuyển về không gian cha như hộp thoại xoá đã hứa "chuyển về không gian").
- **T96** — R26 (T029): DELETE lỗi mà thực thể đã mất (xoá ở tab khác / 5xx sau khi commit) → refetch gỡ thực thể, hộp thoại unmount trước `onDeletingChange(false)` → kẹt trang trống. Trang chi tiết dự án / không gian tự `router.replace` khi `deleting && !entity`.
- **T95** — (a) `GET /api/drive/picker-token` không trả access token đã chết sau khi người dùng thu hồi quyền; (b) việc xoá token Account khi `invalid_grant` chạy qua `after()` để Vercel không cắt; (c) toast chủ động khi phát hiện quyền bị thu hồi.

**Ngoài phạm vi:**
- Kiểm tay configured với tài khoản thật (làm ở vòng kiểm tay riêng); nhiệm vụ khác trong sheet (T116, T126, T111, T74…).
- Thêm scope Google, biến môi trường, bảng hay migration (nếu bước 2 thấy T119 buộc phải đổi schema thì dừng hỏi).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] T117: ở configured, thẻ dự án (trang không gian), thẻ không gian (Tổng quan), hộp thoại xoá không gian và dự án hiện số tài liệu lấy từ Drive (test khẳng định số đếm theo dữ liệu Drive khi store có số khác); khi chưa có dữ liệu / lỗi hiện `–`, không hiện số sai; demo không đổi.
- [x] T119: file Drive nằm trong thư mục của dự án đã xoá hiện lại trong app theo cách bước 2 chốt, có test; xoá dự án vẫn không xoá file; hộp thoại xoá mô tả đúng. — đạt bằng test tự động; kiểm tay configured: chờ PR
- [x] T96: DELETE lỗi khi thực thể đã mất → trang chi tiết điều hướng đi (không kẹt trang trống), có test `.test.tsx` cho cả dự án và không gian, và test đỏ khi bỏ bản sửa.
- [x] T95a: picker-token sau khi quyền bị thu hồi trả `403 drive_not_connected` (không trả token chết), có test; token còn sống vẫn trả 200 như cũ, không log token. — đạt bằng test tự động; kiểm tay configured: chờ PR
- [x] T95b: xoá token khi `invalid_grant` chạy qua `after()` (không bị cắt khi response trả về), có test.
- [x] T95c: khi API báo `drive_not_connected` / `calendar_not_connected` sau khi đã từng kết nối (quyền bị thu hồi), UI hiện đúng một toast; chưa bao giờ kết nối thì không hiện. — đạt bằng test tự động; kiểm tay configured: chờ PR
- [x] 4 lệnh (typecheck, lint, test, build) xanh; lớp `src/` đúng (`layer-reviewer`).

**Tài liệu bị ảnh hưởng:** 02 (picker-token, thu hồi quyền) · 04 (nếu thêm file) · 06 (picker-token, `/api/files`) · có thể 03 nếu T119 đổi appProperties.

## 2. Kế hoạch từng phần

Thiết kế đã chốt (sau khi đọc code):
- **T117:** dùng `ScopedDocCount` có sẵn (cùng query key với danh sách; demo hiện số store, configured hiện số Drive, `–` khi tải / lỗi / chưa kết nối). `spaceDeletionImpact` / `projectDeletionImpact` giữ nguyên, `files` chỉ còn là giá trị `demo`.
- **T119:** danh sách file hỏi Drive theo `'<id>' in parents` với id thư mục lấy từ DB, nên file biến mất vì dòng Project bị xoá, không phải do appProperties. Khi xoá dự án: chuyển file con (không phải thư mục) sang thư mục của không gian cha bằng `files.update addParents/removeParents`, best-effort, rồi `detachDriveFolder` như cũ. Không đổi schema, mã trạng thái API.
- **T96:** component `ReplaceRoute` (`router.replace`) thay `return null` khi `deleting && !entity`; trang dự án lưu đích đến lúc bật cờ.
- **T95a:** picker-token buộc refresh (bỏ `access_token` + `expiry_date` trước `getAccessToken()`), thu hồi → `invalid_grant` → 403 `drive_not_connected`.
- **T95b:** `keepAliveAfterResponse(task)` bọc `after()` (try/catch ngoài request scope) cho việc xoá token trong interceptor `client.ts`.
- **T95c:** `RevokedGrantNotice` nghe query cache, toast một lần mỗi loại (drive / calendar), chỉ khi `viewer.*Connected`.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | T95b `after()` cho xoá token | mới `src/core/google/after-response.ts`; sửa `src/core/google/client.ts` | google-integrator | `after-response.test.ts`, `client.test.ts` (after nhận đúng 1 promise, lỗi gốc vẫn ném, không gọi lại lần hai); đột biến bỏ `keepAliveAfterResponse` |
| P2 | T119 chuyển file con sang thư mục không gian | mới `src/core/google/drive-folder-move.ts` | google-integrator | `drive-folder-move.test.ts` (q đã thoát, phân trang có giới hạn, add/remove đúng, lỗi từng file, revoked im lặng, log không lộ id); đột biến đảo add/remove |
| P3 | T119 gọi bước chuyển trong `deleteProject` (sau P2) | `src/modules/projects/services/server/projects.ts` | api-builder | `projects.test.ts` (move trước detach, thiếu thư mục không gian thì bỏ move, P2025 → false); đột biến đảo thứ tự |
| P4 | T95a picker-token buộc refresh | `src/modules/docs/services/server/picker-token.ts` | api-builder | `picker-token.test.ts`, mới `route.revoked.test.ts` (403, không lộ token chết; token sống 200); đột biến bỏ `setCredentials` |
| P5 | T96 hai trang chi tiết + T117 thẻ dự án | mới `src/shared/components/ui/replace-route.tsx`; `space-detail.tsx`, `spaces/components/project-card.tsx`, `projects/views/project-detail.tsx` | feature-builder | `space-detail-delete.hook.test.tsx`, `project-detail-delete.hook.test.tsx`, `space-detail-docs.hook.test.tsx`; đột biến trả lại `return null` |
| P6 | T117 thẻ không gian ở Tổng quan | `src/modules/dashboard/components/spaces-card.tsx` | feature-builder | `spaces-card.hook.test.tsx` |
| P7 | T117 hộp thoại xoá + câu chữ T119 | `space-delete-dialog.tsx`, `project-delete-dialog.tsx` | feature-builder | `*-delete-dialog.hook.test.tsx` (Drive khác store, `–`, demo giữ nguyên) |
| P8 | T95c toast thu hồi quyền | mới `src/modules/shell/services/revoked-grant.ts`, `components/revoked-grant-notice.tsx`; `app-shell.tsx` | feature-builder | `revoked-grant.test.ts`, `revoked-grant-notice.hook.test.tsx`; đột biến bỏ Set chống lặp / kiểm `connected` |
| P9 | Tài liệu | `docs/02`, `docs/04`, `docs/06` | tự làm | — |

Song song: P1, P2, P4, P5, P6, P7, P8 độc lập (không trùng file); P3 sau P2; P9 cuối.

Rủi ro / phụ thuộc:
- T117: nhiều request `/api/files` (mỗi không gian / dự án một lần), có thể chạm rate limit → hiện `–` chứ không sai; số bị chặn ở "100+".
- T119: DELETE chậm hơn (1 list + N update, có hạn từng bước); chuyển dở dang thì file còn lại vẫn ẩn; file người dùng tự kéo vào thư mục (ngoài `drive.file`) không chuyển được, hành vi không đổi.
- T95a: thêm một lần refresh mỗi lần mở Picker; Google 5xx → 502 thay vì token cache.
- T95b: test nào mock `next/server` thiếu `after` có thể lỗi → chạy toàn bộ test suite.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-15)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `1ff70a6` | after-response.test (2), client.test (+3); đột biến bỏ `keepAliveAfterResponse` → 2 đỏ | ✔ | ✔ | ✔ | ✔ |
| P2 | `d2c6da7` | drive-folder-move.test (12); đột biến đảo/bỏ removeParents, bỏ lọc thư mục → đỏ | ✔ | ✔ | ✔ | ✔ |
| P3 | `8f0adaa` | projects.test (+move trước detach, thiếu thư mục không gian); RED trước; đột biến đảo thứ tự / sai đích → đỏ | ✔ | ✔ | ✔ | ✔ |
| P4 | `933c5fb` | picker-token.test (+2), route.revoked.test (mới); đột biến bỏ `setCredentials` → 3 đỏ | ✔ | ✔ | ✔ | ✔ |
| P5 | `1762eba` | space/project-detail-delete (+2 mỗi file), space-detail-docs (+3); đột biến `return null`, số store → đỏ | ✔ | ✔ | ✔ | ✔ |
| P6 | `93be6e4` | spaces-card.hook.test (4); đột biến → đỏ | ✔ | ✔ | ✔ | ✔ |
| P7 | `e5ac7e7` | space-delete-dialog (+4), project-delete-dialog (+3); đột biến `impact.files` → đỏ | ✔ | ✔ | ✔ | ✔ |
| P8 | `07081d1` | revoked-grant.test, revoked-grant-notice.hook.test; đột biến bỏ Set / kiểm connected → đỏ | ✔ | ✔ | ✔ | ✔ |
| P9 | (commit docs) | docs 02, 04, 06 | — | — | — | — |

4 lệnh chạy một lần trên toàn cây sau P1–P8 (agent làm song song): typecheck, lint, test 5174/5174 (185 file), build đều xanh.

Ghi chú: ở P5 cờ "đang xoá" chỉ bật, không tắt khi DELETE lỗi (làm đúng nguyên văn spec thì test T96 vẫn đỏ, vì lệnh tắt cờ cùng lượt render với việc thực thể biến mất); hệ quả: sau một lần xoá lỗi, nếu thực thể bị xoá ở tab khác thì trang chuyển về danh sách thay vì 404. 3 test thẻ dự án (space-detail-docs) viết sau code, chỉ kiểm bằng đột biến.

## 4. Review code

Reviewer đã chạy: `layer-reviewer`, `typescript-reviewer`, `security-reviewer` (diff chạm token, picker-token, Prisma, Drive). Không có CRITICAL. Một HIGH từ typescript-reviewer, đã đối chiếu code (R1).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | HIGH (không tái hiện) | `revoked-grant-notice.tsx:20-26` | Toast chỉ nghe query cache nên 403 từ picker-token (fetch trực tiếp trong `use-drive-picker`) không toast | typescript |
| R2 | MEDIUM | `project-delete-dialog.tsx:70-74` | Câu "được chuyển về thư mục Drive của không gian" chắc hơn thực tế (best-effort: không gian chưa có thư mục, lỗi, quá hạn, tối đa 200 file) | layer |
| R3 | MEDIUM | `projects.ts` deleteProject + `drive-folder-move.ts` | Move + detach chạy đồng bộ sau khi xoá DB; tiến trình bị cắt giữa chừng thì file mồ côi; 200 `update` tuần tự | security, typescript |
| R4 | MEDIUM | `drive-folder-move.ts:80-83` | Thư mục đích không kiểm thuộc user (rủi ro khi `space.driveFolderId` là thư mục người khác chia sẻ chọn qua Picker) | security |
| R5 | LOW | `space-detail.tsx:245` | Dòng JSX rất dài | layer |
| R6 | LOW | `project-detail.tsx:9-10` | Dòng trống thừa, import lẫn nhóm | layer |
| R7 | MEDIUM | `revoked-grant-notice.tsx:17,23` | `announced` sống cả phiên: thu hồi lần hai sau khi kết nối lại không toast tới khi tải lại | typescript |
| R8 | MEDIUM | `project-detail.tsx:64-70`, `space-detail.tsx:145-152` | `leavingTo` không bao giờ tắt (sau xoá lỗi + xoá ở tab khác → về danh sách thay vì 404); hai kiểu cờ khác nhau (`boolean` / `string \| null`); `markLeaving` đọc `project` | typescript, layer |
| R9 | MEDIUM | `drive-folder-move.ts:94` | Log lỗi không có số file đã chuyển; lỗi tạm thời ở file N bỏ cả phần còn lại | typescript |
| R10 | LOW | `after-response.ts:11-15` | `catch {}` nuốt mọi lỗi của `after()`; chữ ký `Promise<void>` không bảo đảm không reject | typescript, security |
| R11 | LOW | `revoked-grant-notice.hook.test.tsx:39-43` | `settle()` dùng `setTimeout(30)`, hai test phủ định có thể xanh giả | typescript |
| R12 | LOW | `client.test.ts` ~439-475 | dọn `mockReset` thủ công | typescript |
| R13 | LOW | `revoked-grant.ts:12-15` | Chuỗi toast viết cứng trong service | layer |
| R14 | INFO | picker-token route | Không rate limit, mỗi lần gọi là một refresh | security |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | bỏ qua: không tái hiện. Luồng Picker là hành động người dùng bấm trong hộp thoại "Gắn file", `use-drive-picker` đã hiện lỗi / lời mời kết nối ngay tại đó (T018); T95c nhắm tới thu hồi được phát hiện *ngầm* qua truy vấn nền (toast tránh đôi với hộp thoại). Test "lỗi mutation không toast" là chủ ý | — |
| R2 | đã sửa: câu mềm hơn "sẽ được chuyển … nếu có thể (tối đa 200 tài liệu)", test cập nhật | (commit fix) |
| R3 | để sau: best-effort, đã nêu trong docs 06; xoá DB sau Drive sẽ chuyển file nhầm khi xoá DB lỗi; chuyển song song / `after()` cho move + detach ghi ở "Việc để sau" | — |
| R4 | bỏ qua, ghi rủi ro: `toFolderId` lấy từ `project.space` của đúng user (xoá có `where {id, userId}`); `drive.file` chỉ cho thao tác file app tạo / được cấp; thư mục không gian do Taskeo tạo (`ensureSpaceFolderId`), không chọn từ Picker | — |
| R5 | đã sửa: tách `demoFileCount` | (commit fix) |
| R6 | đã sửa: gộp import | (commit fix) |
| R7 | bỏ qua, chủ ý: cờ `viewer.*Connected` giữ nguyên tới khi tải lại trang (đã ghi ở kế hoạch); sau kết nối lại người dùng thường tải lại trang | — |
| R8 | bỏ qua, chủ ý (đã ghi chú trong code + mục 3): cờ chỉ bật vì tắt cờ làm test T96 vẫn đỏ (cùng lượt render); thống nhất hai kiểu cờ để sau | — |
| R9 | để sau: log kèm số file đã chuyển, `continue` với lỗi tạm thời từng file | — |
| R10–R13 | để sau (LOW): thu hẹp `catch` của `after()`, `settle()` chờ theo trạng thái, `afterEach` cho `mockReset`, đưa chuỗi toast vào `labels.ts` | — |
| R14 | để sau: rate limit cho picker-token (chưa có hạ tầng) | — |

Kết quả 4 lệnh sau khi sửa: xem mục 6 (verifier chạy sau commit sửa).

## 6. Review lại

Vòng 1: `layer-reviewer` và `typescript-reviewer` chạy lại trên diff sửa (`git diff HEAD~1..HEAD -- src`): sạch, không phát sinh lỗi mới (số 200 trong câu hộp thoại viết cứng, khớp `MAX_FILES_PER_MOVE`; LOW chấp nhận). `security-reviewer` không chạy lại: diff sửa chỉ đổi chữ hộp thoại, tách biến, thứ tự import, không đụng vùng bảo mật. `verifier` sau commit sửa: typecheck, lint, test, build đều xanh.

## 7. Final

**Tóm tắt:** gom bốn việc "để sau" vào một nhánh. (T117) Số tài liệu ở thẻ dự án (trang không gian), thẻ không gian (Tổng quan), hộp thoại xoá không gian / dự án dùng `ScopedDocCount` (Drive thật ở configured, `–` khi tải / lỗi, demo giữ số store). (T119) Xoá dự án chuyển file con sang thư mục Drive của không gian cha (best-effort, tối đa 200) trước khi tách thư mục, nên file hiện lại trong tab Tài liệu của không gian; hộp thoại nói đúng điều đó. (T96) `ReplaceRoute` điều hướng khi DELETE lỗi mà thực thể đã mất. (T95) Picker-token luôn refresh nên không trả token đã thu hồi (403 `drive_not_connected`); xoá token qua `after()`; toast một lần mỗi loại khi truy vấn nền báo quyền bị thu hồi. Không đổi schema, scope, biến môi trường.

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:** 02, 04, 06 (03 không đổi).

**Pull Request:** điền khi mở PR · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** dòng T117, T119, T96, T95 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo)

**Việc để sau:**
- Kiểm tay configured với tài khoản thật: thu hồi quyền ở myaccount.google.com rồi mở Picker (403, không token chết) và thấy toast; xoá dự án có file → file hiện ở tab Tài liệu không gian; số tài liệu thẻ / hộp thoại khớp Drive (chờ PR / Preview).
- R3: chạy move + detach qua `after()` hoặc chuyển song song có giới hạn; R9: log số file đã chuyển, `continue` với lỗi tạm thời từng file.
- R8: thống nhất hai kiểu cờ "đang xoá" (`leaving` / `leavingTo`) bằng hook dùng chung.
- R10–R13: thu hẹp `catch` của `after()`, `settle()` chờ theo trạng thái, `afterEach` cho `mockReset`, chuỗi toast vào `labels.ts`; R14: rate limit cho picker-token.
