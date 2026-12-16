# T060 · Xử lý hết các mục "để sau" của T059

| | |
|---|---|
| Nhánh | `fix/T060-t059-followups` |
| Tạo từ | `develop` @ `72adcf6` |
| Trạng thái | done |
| Ngày tạo | 2026-12-15 |

Nguồn: không có dòng trong sheet (người dùng yêu cầu xử lý hết các mục "Việc để sau" của T059 thay vì để lại).

## 1. Docs – yêu cầu

**Mục tiêu:** đóng toàn bộ mục "Việc để sau" của [T059](T059-drive-counts-revoked-delete.md) (R3, R7–R14, toast đường Picker, kiểm tay trang không gian) thay vì để tồn đọng. Mục nào không sửa được vì giới hạn thật của Google / hạ tầng thì ghi rõ lý do và giới hạn ở mục 7, không treo "để sau".

**Phạm vi:**
- **R3** `deleteProject`: move + detach không bị cắt giữa chừng (`after()`), chuyển file song song có giới hạn thay vì tuần tự 200 lần.
- **R9** `moveDriveFolderFiles`: lỗi tạm thời ở một file không bỏ cả phần còn lại; log kèm số file đã chuyển / tổng (số, không id).
- **R8** hai kiểu cờ "đang xoá" (`leaving` boolean ở không gian, `leavingTo` string ở dự án) → một hook dùng chung; sau xoá lỗi mà thực thể còn thì cờ được tắt (khớp 404 cũ), vẫn không kẹt trang trống (R26 của T029).
- **R7** `RevokedGrantNotice`: kết nối lại rồi thu hồi lần hai trong cùng phiên thì toast lại (reset cờ khi loại đó kết nối lại).
- **Toast đường Picker (R1 của T059):** 403 `drive_not_connected` từ `picker-token` (fetch trực tiếp trong `use-drive-picker`) cũng dùng chung `revokedGrantKind` + toast, không toast đôi với lời mời trong hộp thoại.
- **R10** `keepAliveAfterResponse`: chỉ bỏ qua đúng lỗi "ngoài request scope", chữ ký `() => Promise<void>` tự bắt reject.
- **R11 / R12** test: `settle()` chờ theo trạng thái thay vì `setTimeout(30)`; dọn `mockReset` bằng `afterEach`.
- **R13** chuỗi toast thu hồi vào `src/shared/constants/labels.ts`.
- **R14** rate limit mỏng cho `GET /api/drive/picker-token` (mỗi lần gọi là một refresh sang Google).
- **R4** `moveDriveFolderFiles`: chỉ chuyển khi thư mục đích do Taskeo quản (appProperties) / thuộc chính user.
- **Trang không gian (T96):** thêm test jsdom đã có; kiểm tay ca xoá-lỗi-thực-thể-mất trên trang không gian (T059 mới thử trang dự án).
- **Số đếm (T117):** số tài liệu bị chặn "100+" và mỗi không gian / dự án một request `/api/files`: bước 2 đánh giá và chốt (route đếm gộp hay giữ nguyên có lý do đo được).

**Ngoài phạm vi:** file người dùng tự kéo vào thư mục Drive (ngoài scope `drive.file`, Google không cho app thấy / chuyển) — giới hạn của nền tảng, ghi ở docs.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] R3: `deleteProject` chạy move + detach qua `after()` (test: `after` nhận đúng 1 promise, DELETE vẫn trả kết quả trước khi Drive xong); move song song có giới hạn (test: không quá N update đồng thời).
- [x] R9: một file lỗi tạm thời (5xx) thì các file sau vẫn được chuyển; log đúng 1 dòng chứa `moved`/`total`, không chứa id / tên / token.
- [x] R8: một hook cờ dùng chung cho hai trang; sau DELETE lỗi mà thực thể còn → hiện lại bình thường / 404 khi mất ở tab khác; DELETE lỗi mà thực thể đã mất → điều hướng (test đỏ khi bỏ). — đạt bằng test; thiết kế cuối: bỏ timer, giữ đích tới khi xoá lại; hành vi (d) đổi (xoá ở tab khác sau một lần xoá lỗi → điều hướng thay vì 404), ghi docs 04
- [x] R7: kết nối lại rồi thu hồi lần hai trong cùng phiên → toast lần hai (test); không toast đôi.
- [x] Picker: `picker-token` 403 `drive_not_connected` khi viewer đã kết nối → đúng một toast, không toast đôi với lời mời (test).
- [x] R10: `after()` ném lỗi khác "ngoài request scope" thì không bị nuốt im lặng; task reject không gây unhandled rejection (test).
- [x] R11–R13: không còn `setTimeout` cố định trong `revoked-grant-notice.hook.test.tsx`; `mockReset` trong `afterEach`; chuỗi toast ở `labels.ts`.
- [x] R14: gọi `picker-token` quá hạn mức → 429 (có `Retry-After`), dưới hạn mức → 200; test; ghi giới hạn của bộ đếm trong bộ nhớ (theo instance).
- [x] R4: thư mục đích không do Taskeo quản thì không chuyển file (test).
- [x] Kiểm tay configured: xoá-lỗi-thực-thể-mất trên trang không gian; toast đường Picker. — đã kiểm 2026-12-16: xoá-lỗi-thực-thể-mất trên trang không gian (về /spaces, không kẹt trang trống); xoá dự án → file về thư mục không gian sau ~4,7 s qua `after()`; `/api/files/counts` khớp danh sách (4 / 2) và 429 ở lần 31; `picker-token` 429 ở lần 11. Toast Picker thật (Google Picker) chỉ có test jsdom, chưa kiểm tay
- [x] 4 lệnh xanh; `layer-reviewer` sạch.

**Tài liệu bị ảnh hưởng:** 02 (picker-token, 429, thu hồi) · 04 (file mới) · 06 (429 picker-token, move song song).

## 2. Kế hoạch từng phần

Thiết kế đã chốt (sau khi đọc code):
- **R10:** `keepAliveAfterResponse(task: () => Promise<void>, context)`: chạy task ngay, lỗi task được log (không bao giờ reject), `after(promise)`; `catch` chỉ bỏ qua đúng lỗi "`after` was called outside a request scope" (chuỗi ghim bằng test chạy `after` thật); lỗi khác của `after()` log, không ném.
- **R3:** `deleteProject` gọi `keepAliveAfterResponse` (không `await`): trả `true` / 204 ngay, trong `after()` chuyển file rồi mới detach. Chuyển song song `MOVE_CONCURRENCY = 5`, hạn tổng 30 s, ngắt mạch sau 10 lỗi tạm thời.
- **R9:** 404 / 403 không phải rate limit → bỏ qua file; 5xx / rate limit / timeout từng request → đếm `failed`, đi tiếp; thu hồi → dừng im lặng. Chỉ khi có lỗi mới log đúng 1 dòng `{ userId, op, moved, total, failed, … }`.
- **R4:** thêm đúng 1 lệnh `files.get` trên thư mục đích; chỉ chuyển khi là thư mục, chưa vào thùng rác, `ownedByMe`, `appProperties.taskeoRole === "space"` và `taskeoSpaceId` khớp.
- **R8:** `useDeleteRedirect(target, exists)` ở `src/shared/hooks` (+ hàm thuần `delete-redirect.ts`): trạng thái `idle | deleting | failed`; cờ chỉ tắt sau commit khi thực thể còn → DELETE lỗi mà thực thể còn thì 404 bình thường khi bị xoá ở tab khác; mà thực thể đã mất thì điều hướng.
- **Toast đường Picker:** `use-drive-picker` lấy token bằng `queryClient.fetchQuery` (key riêng, `gcTime: 0`, `removeQueries` trong `finally`) nên 403 đi qua query cache và dùng chung `Set` "đã báo" của `RevokedGrantNotice` (không toast đôi). Phương án dự phòng nếu bị chặn khi review bảo mật: announcer trong `UIContext`.
- **R7:** `forgetDisconnected(announced, viewer)` reset cờ khi loại đó ngắt kết nối (phòng thủ: OAuth luôn tải lại trang).
- **R14:** `createSlidingWindowLimiter` trong `src/core/http/rate-limit.ts` (bộ nhớ, theo userId, LRU); `picker-token`: 10 lần / 60 s / user → 429 + `Retry-After` + `no-store`, kiểm sau xác thực. Giới hạn ghi docs: theo từng instance Vercel, là van giảm chi phí refresh, không phải ranh giới bảo mật (store dùng chung cần KV / biến môi trường, ngoài phạm vi).
- **T117:** route đếm gộp `GET /api/files/counts` (1 request cho cả app, không `files.get` cho lối tắt, đếm khớp `toDriveFileItem`, trần 10 khối `q` / 400 thư mục, `capped` → `N+`); client đọc qua `select`, `ScopedDocCount` giữ nguyên props; nằm dưới `DRIVE_FILES_QUERY_KEY` nên các chỗ invalidate hiện có tự làm mới.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | R10 thu hẹp `catch` + chữ ký task; R12 `afterEach` | `src/core/google/after-response.ts`, `client.ts`, `client.test.ts` | google-integrator | `after-response.test.ts` (ngoài scope không log, lỗi khác log không ném, task reject không unhandled), mới `after-response.real.test.ts` (ghim chuỗi lỗi của Next); đột biến `catch {}` trơn |
| P2 | Hàm chạy song song có giới hạn | mới `src/shared/utils/concurrency.ts` | feature-builder | `concurrency.test.ts` (≤ N đồng thời, giữ thứ tự, abort); đột biến bỏ giới hạn |
| P3 | R4 + R9 + song song (sau P2) | `src/core/google/drive-folder-move.ts` | google-integrator | `drive-folder-move.test.ts` (≤ 5 update đồng thời, lỗi file N vẫn chuyển tiếp, log 1 dòng có `moved/total/failed` không id, đích sai thì 0 update, ngắt mạch); đột biến bỏ `ownedByMe`, bỏ `continue` |
| P4 | R3 `deleteProject` qua `after()` (sau P1, P3) | `src/modules/projects/services/server/projects.ts` | api-builder | `projects.test.ts` (trả `true` khi move còn treo, move trước detach, đăng ký đúng 1 lần); đột biến `await` task, đảo thứ tự |
| P5 | R14 server | mới `src/core/http/rate-limit.ts`; `api-response.ts`, `limits.ts`, `picker-token/route.ts` | api-builder | `rate-limit.test.ts`, `route.rate-limit.test.ts` (10 qua, 11 bị 429, `Retry-After`, 401 không bị đếm); đột biến `>` thành `>=` |
| P6 | R14 câu lỗi client (sau P5) | `attach-doc-state.ts`, `task-files-state.ts` | feature-builder | 429 ra câu "thử lại sau" |
| P7 | R13 + R7 + R11 | `src/shared/constants/labels.ts`, `shell/services/revoked-grant.ts`, `revoked-grant-notice.tsx` + `.hook.test.tsx` | feature-builder | `forgetDisconnected`; test hook chờ theo trạng thái query (bỏ `setTimeout(30)`); ca toast lần 2 sau khi viewer ngắt rồi kết nối lại; đột biến bỏ `forgetDisconnected` |
| P8 | Toast đường Picker (sau P7) | `docs/hooks/use-drive-picker.ts`, `src/test/fake-picker.ts` | feature-builder | mới `revoked-grant-notice.picker.hook.test.tsx` (403 Picker → đúng 1 toast, vẫn có câu trong hộp thoại, query nền + Picker → vẫn 1 toast, chưa kết nối → 0); cache không còn query `picker-token`; đột biến quay lại gọi trực tiếp |
| P9 | R8 hook dùng chung + T96 trang không gian | mới `shared/utils/delete-redirect.ts`, `shared/hooks/use-delete-redirect.ts`; `space-detail.tsx`, `project-detail.tsx` | feature-builder | bảng chuyển trạng thái; cả hai trang đủ 4 ca (xoá lỗi + thực thể mất → điều hướng; xoá lỗi + thực thể còn rồi mất ở tab khác → `notFound`); đột biến bản T059 / tắt cờ ngay |
| P10 | T117 route đếm gộp, server (sau P2) | mới `docs/services/server/drive-file-counts.ts`, `src/app/api/files/counts/route.ts`, `docs/server.ts`, `types.ts` | api-builder | `drive-file-counts.test.ts` (khớp `toDriveFileItem`, không `files.get`, `capped`, lọc `userId`), `route.test.ts` (200 / 401 / 403 / 502 / 503); đột biến bỏ lọc `userId` |
| P11 | T117 client (sau P10) | mới `docs/services/drive-file-counts-api.ts`; `scoped-doc-count.tsx`, `scoped-drive-files-state.ts` | feature-builder | parse dữ liệu sai hình dạng; `spaces-card.hook.test.tsx` (3 không gian → 1 fetch); cập nhật test trang / hộp thoại (`–`, `N+`, demo) |
| P12 | Docs + kiểm tay | `docs/02`, `04`, `06`, mục 7; kiểm tay configured | tự làm | — |

Song song: P1, P2, P5, P7, P9 không trùng file. Sau P2: P3, P10. Sau P1 + P3: P4. Sau P5: P6. Sau P7: P8. Sau P10: P11. P12 cuối.

Rủi ro / phụ thuộc:
- R3: 204 trả trước khi file được chuyển nên lần refetch ngay sau xoá có thể chưa thấy file (hiện ở lần refetch sau, tối đa 60 s); ghi docs 06. Thời gian chạy `after()` trên Vercel (~30 s chuyển + 10 s detach) cần đối chiếu mặc định gói; giới hạn ghi Drive chưa kiểm số cụ thể (N = 5 + ngắt mạch là thận trọng).
- Picker qua `fetchQuery`: token nằm thoáng qua trong cache, `security-reviewer` phải xem.
- R7 chỉ mang tính phòng thủ. R14 theo instance. T117 là thay đổi lớn nhất: số đếm không gian rất lớn có thể thành `–` khi vượt trần.
- Giới hạn nền tảng (không sửa được): file người dùng tự kéo vào thư mục nằm ngoài scope `drive.file`; ghi docs và mục 7.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-16)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm / đột biến | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `f9e28d0` | after-response (5) + `.real` (ghim chuỗi lỗi của Next); đột biến `catch {}` trơn, bỏ `.catch` task → đỏ | ✔ | ✔ | ✔ | ✔ |
| P2 | `97e5d28` | concurrency (8); đột biến bỏ giới hạn → 2 đỏ | ✔ | ✔ | ✔ | ✔ |
| P3 | `987459b` | drive-folder-move (25); đột biến bỏ `ownedByMe`, bỏ `continue`, bỏ giới hạn song song → đỏ | ✔ | ✔ | ✔ | ✔ |
| P4 | `064deee` | projects (6, RED 4); đột biến `await`, đảo thứ tự, sai `spaceId` → đỏ | ✔ | ✔ | ✔ | ✔ |
| P5 | `1cfd368` | rate-limit (8), route.rate-limit (4); RED; đột biến `>=`, bỏ `Retry-After` → đỏ | ✔ | ✔ | ✔ | ✔ |
| P6 | `35a1cb3` | attach-doc-state, task-files-state (429); RED 3; đột biến bỏ nhánh → 3 đỏ | ✔ | ✔ | ✔ | ✔ |
| P7 | `8251cdc` | forgetDisconnected (4), labels, hook (2 ca toast lần 2 / không đôi); RED 3; đột biến bỏ `forgetDisconnected` → đỏ | ✔ | ✔ | ✔ | ✔ |
| P8 | `191e716` | revoked-grant-notice.picker (4), use-drive-picker (cache rỗng); RED; đột biến gọi trực tiếp, bỏ `removeQueries` → đỏ | ✔ | ✔ | ✔ | ✔ |
| P9 | `7ce073e` | delete-redirect (bảng), use-delete-redirect (6), 2 trang × 4 ca; đột biến chỉ-bật-cờ → ca (d) đỏ, tắt cờ ngay → ca (b) đỏ | ✔ | ✔ | ✔ | ✔ |
| P10 | `f180c92` | drive-file-counts (13), route (7); đột biến bỏ lọc `userId`, bỏ `capped` → đỏ; dùng lại `loadAllFolders` / `parentQueries` (export); `/api/files/counts` khai vào `READ_ONLY_ROUTES` của `proxy.test.ts` | ✔ | ✔ | ✔ | ✔ |
| P11 | `913764a` | drive-file-counts-api (8 ca sai hình dạng…), spaces-card (3 không gian → 1 fetch), trang / hộp thoại; đột biến fetch theo scope, bỏ `capped` → đỏ; xoá `useScopedDriveFileCount`, `ScopedDriveFileCount`, `driveFileCountLabel` (code chết) | ✔ | ✔ | ✔ | ✔ |
| P12 | `61aa67f` | docs 02, 04, 06 | — | — | — | — |

Ghi chú / lệch thiết kế:
- P9: hook về `idle` sau một macrotask (`setTimeout(0)`) nếu thực thể còn, vì lệnh `onDeletingChange(false)` và việc thực thể biến mất tới ở hai lượt render khác nhau; dựa vào thứ tự timer của React Query (đã đưa vào review).
- P3: thêm ca `decrypt_failed` dừng lượt nhưng vẫn log (khớp `isSilentDriveError`).
- P8: `queryFn` dùng signal ngoài trực tiếp, không dùng `{signal}` của query; abort / timeout như cũ.
- P10: `files.list` gọi trực tiếp (không qua `listDriveFiles`, vì hàm đó không có phân trang / giới hạn song song).
- Một số phần viết test và code liền nhau nên không quan sát RED thật (P1, P3, P10): thay bằng đột biến.
- Đã chạy `verifier` một lần trên toàn cây: typecheck, lint, build xanh, test đỏ ở `proxy.test.ts` (route mới chưa khai `READ_ONLY_ROUTES`) → đã sửa ở P10; chạy lại ở mục 5.

## 4. Review code

Reviewer đã chạy: `layer-reviewer`, `typescript-reviewer`, `security-reviewer`. Không có CRITICAL; 3 HIGH (R5, R6, R7) từ `typescript-reviewer`, đã đối chiếu code.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `drive-file-counts.ts:160-163` | `parentQueries` và `chunk(...)` cắt hai lần cùng danh sách rồi ghép theo chỉ số, typecheck không bắt lệch | layer |
| R2 | LOW | `revoked-grant-notice.picker.hook.test.tsx:4-6` | test shell import sâu ba đường dẫn của docs | layer |
| R3 | LOW | `use-drive-picker.ts` | `launchPicker` 5 tham số | layer |
| R4 | LOW | mục 3 của file này | hàng P12 còn `(commit docs)` thay vì hash | layer |
| R5 | HIGH | `use-delete-redirect.ts:23-27` | pha `failed` về `idle` bằng `setTimeout(0)` phụ thuộc thứ tự timer React Query; refetch trễ thật → ra `notFound()` thay vì điều hướng | typescript |
| R6 | HIGH | `use-delete-redirect.hook.test.tsx` | `tick = setTimeout(5)`; chưa có ca refetch trễ nên test không đỏ ở kịch bản thật | typescript |
| R7 | HIGH | `drive-folder-move.ts:56-58,127-131` | `files.get` đích 404 / 403 return im lặng không log; `detach` vẫn chạy → file con không được chuyển mà không dấu vết | typescript |
| R8 | MEDIUM | `use-drive-picker.ts:35-50` | `tokenKey` dùng chung mọi lượt: abort rồi mở lại ngay → lượt 2 nhận promise đã abort | typescript |
| R9 | MEDIUM | `use-drive-picker.ts:40-47` | chưa có test cache rỗng khi `loadPickerScript` reject | typescript |
| R10 | MEDIUM | `drive-folder-move.ts:94-111` | `MoveState` mutable dùng chung, ngắt mạch xấp xỉ, sau deadline `work` còn chạy ngầm làm lệch số liệu log | typescript |
| R11 | MEDIUM | `drive-folder-move.ts:116-126` | kiểm đích ném 5xx / rate limit → log `moved:0,total:0,failed:0` mơ hồ | typescript |
| R12 | MEDIUM | `rate-limit.ts:34-37,111-130` | khi đầy `maxKeys` quét O(n) mỗi khoá mới, có thể đuổi khoá đang bị chặn | typescript, security |
| R13 | MEDIUM | `scoped-doc-count.tsx:34-42` | `enabled:false` vẫn trả số cũ trong cache sau khi ngắt kết nối | typescript |
| R14 | MEDIUM | `revoked-grant-notice.tsx:20-32` | hai effect, resubscribe có cửa sổ rớt sự kiện | typescript |
| R15 | MEDIUM | `drive-file-counts.ts:154-190` | một khối lỗi làm cả lượt đếm lỗi | typescript |
| R16 | LOW | các test `*.hook.test.tsx` | `setTimeout(0)` / delay thật thay cho `waitFor` | typescript |
| R17 | MEDIUM | `files/counts/route.ts` | chưa có rate limit (2 truy vấn Prisma + tối đa 20 `files.list` mỗi lần) | security |
| R18 | LOW | `use-drive-picker.ts` | token trong cache query: chưa cấm persister / devtools bằng comment / meta | security |
| R19 | LOW | `drive-folder-move.ts` | `fromFolderId` không xác minh (giá trị DB của chính user, do Taskeo tạo) | security |
| R20 | INFO | `after-response.ts`, `concurrency.ts`, `forgetDisconnected`, `T034` doc lịch sử | không cần sửa | typescript, layer |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: `parentBlocks(index, kind?)` trả `{ parentIds, q }`, `parentQueries` và counts dùng chung; bỏ `chunk`; test đối chiếu `q` với `parentIds`; đột biến đảo `parentIds` → đỏ | `f943330` |
| R2 | đã sửa: test import `useDrivePicker`, `PICKER_TOKEN_PATH`, `attachErrorMessage` qua `@/modules/docs` | `f943330` |
| R3 | đã sửa: `launchPicker` còn 3 tham số (`TokenSource`) | `f943330` |
| R4 | đã sửa: hash `61aa67f` | `ed39489` |
| R5 | đã sửa: bỏ hẳn timer; đích giữ tới khi người dùng xoá lại, điều hướng chỉ theo `exists` hiện hành. Hệ quả ghi ở docs 04: sau một lần xoá lỗi mà thực thể còn, nếu nó bị xoá ở tab khác thì điều hướng thay vì 404 | `f943330` |
| R6 | đã sửa: bỏ `setTimeout(5)`; ca refetch trễ có kiểm soát (`vi.useFakeTimers`); đột biến dùng lại timer → ca hook và hai ca (d) đỏ | `f943330` |
| R7 | đã sửa: log `skipped: target_unavailable` (404 / 403 khi kiểm đích); `detach` vẫn chạy (thư mục đổi tên là dấu vết để người dùng tìm file trong Drive), ghi docs 06; đột biến bỏ log → đỏ | `f943330` |
| R8 | đã sửa: key `["picker-token", instanceId, attempt]`; ca abort rồi mở lại ngay; đột biến bỏ `attempt` → đỏ | `f943330` |
| R9 | đã sửa: test cache rỗng khi nạp script lỗi sau khi token đã về | `f943330` |
| R10 | đã sửa: comment ngắt mạch xấp xỉ; cờ `closed` đặt ngay sau `runWithDeadline` để `work` chạy ngầm không làm lệch số liệu log; test update hoàn tất muộn sau hạn | `f943330` |
| R11 | đã sửa: log `skipped: target_check_failed` + `driveErrorLogFields`; thu hồi vẫn im lặng; timeout vẫn là `TimeoutError` | `f943330` |
| R12 | đã sửa: đuổi O(1) theo thứ tự chèn của Map sau tối đa một lần quét hết hạn mỗi cửa sổ; 3 test; ghi giới hạn (theo instance, kẻ tạo > `maxKeys` khoá mới vẫn làm khoá cũ bị quên) | `f943330` |
| R13 | đã sửa: `–` khi `!driveConnected`, `select` hoist; test ngắt kết nối sau khi đã có số; đột biến bỏ nhánh → đỏ | `f943330` |
| R14 | đã sửa: một lần subscribe (`[queryClient]`) + ref viewer mới nhất | `f943330` |
| R15 | đã sửa: một khối lỗi chỉ bỏ không gian / dự án trong khối đó (client hiện `–`), chỉ lỗi toàn bộ / quá hạn / thu hồi mới trả lỗi; 3 test; đột biến ném lỗi khối đầu → đỏ | `f943330` |
| R16 | đã sửa: bỏ `setTimeout` chờ trong test (chỉ còn độ trễ của server giả trong stub `fetch`) | `f943330` |
| R17 | đã sửa: limiter 30 / 60 s / user cho `/api/files/counts` (429 + `Retry-After`, 401 không bị đếm); 4 test; đột biến bỏ kiểm → đỏ | `f943330` |
| R18 | đã sửa: comment cấm persister / devtools giữ key `picker-token` (repo không có persister nên không thêm `meta`) | `f943330` |
| R19 | bỏ qua: `fromFolderId` là `driveFolderId` do Taskeo tạo và lưu trong DB của chính user (xoá lọc `userId`), scope `drive.file` giới hạn phạm vi; kiểm đích (`toFolderId`) mới là chỗ rủi ro và đã chặt ở P3 | — |
| R20 | không cần sửa (INFO) | — |

Vòng sửa thứ hai (từ review lại vòng 1): `scoped-doc-count.tsx` bỏ `useCallback` + `eslint-disable` (select inline); `use-drive-picker.ts` đặt lại JSDoc; test mới ghim "chỉ subscribe một lần qua nhiều lần viewer đổi" cho `RevokedGrantNotice` (đột biến đổi deps → đỏ); `drive-folder-move.ts`: không dựng được ca làm test đỏ khi bỏ cờ `closed` (log phát đồng bộ ngay sau `runWithDeadline`, sau đó không ai đọc state) nên bỏ cờ thừa, mọi trường log / quyết định đọc từ snapshot bất biến, test "update hoàn tất / lỗi muộn sau hạn: không log thêm, không mở update mới". Hai test `tasks` (`task-drawer.hook.test.tsx`, `use-task-files.hook.test.tsx`) giữ import sâu `attach-doc-api`: đổi sang barrel `@/modules/docs` làm `vi.mock("…/google-picker")` lỗi khởi tạo (`Cannot access '__vi_import_7__'`), đã thử và hoàn tác. Hành vi (d) của cờ xoá đổi có chủ đích (xem R5), đã ghi docs 04.

Kết quả 4 lệnh sau khi sửa: typecheck, lint, build xanh; test 197 file, 5307 test đều qua.

## 6. Review lại

Vòng 1 (diff `f943330`): `security-reviewer` sạch (chỉ LOW: nhiễu log khi đích 404, giới hạn theo instance của limiter, đã có ghi chú). `layer-reviewer`: sạch về thiết kế, 3 LOW (`eslint-disable` thừa, hai test import sâu, hash commit) → đã sửa / có lý do. `typescript-reviewer`: không CRITICAL / HIGH; 1 MEDIUM (test của cờ `closed` không đỏ khi bỏ cờ) + LOW (snapshot chưa đủ trường, JSDoc, thiếu test R14) → đã sửa ở vòng sửa thứ hai (mục 5). Không còn CRITICAL / HIGH. `verifier` sau vòng sửa thứ hai: typecheck, lint, test (197 file, 5307 test), build đều xanh.

## 7. Final

**Tóm tắt:** đóng toàn bộ "Việc để sau" của T059. (R3) xoá dự án trả 204 ngay, việc chuyển file + tách thư mục chạy trong `after()`; chuyển 5 luồng, hạn 30 s, ngắt mạch, chỉ vào thư mục không gian do Taskeo quản, log `moved/total/failed` hoặc `skipped: target_*`. (R10) `keepAliveAfterResponse(task, context)` không nuốt lỗi lạ, task không bao giờ reject. (R8) hook `useDeleteRedirect` dùng chung, không timer. (R7, toast Picker) toast thu hồi lại sau khi kết nối lại; Picker lấy token qua `fetchQuery` (key theo lượt, xoá khỏi cache ngay) nên 403 của Picker toast qua cùng bộ đếm. (R14, R17) rate limit 10/phút cho `picker-token`, 30/phút cho `/api/files/counts` (429 + `Retry-After`, theo instance). (T117) `GET /api/files/counts`: một request cho cả app thay vì một request cho mỗi không gian / dự án, kết quả một phần khi một khối lỗi, `N+` thay trần "100+"; xoá code chết (`useScopedDriveFileCount`, `ScopedDriveFileCount`, `driveFileCountLabel`). Không đổi schema, scope, biến môi trường.

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1; kiểm tay configured đã làm 2026-12-16, trừ toast Google Picker thật)

**Tài liệu đã cập nhật:** 02, 04, 06 (03 không đổi).

**Pull Request:** điền khi mở PR · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** không có dòng (T060 là việc dọn T059)

**Giới hạn đã biết (không phải việc để sau):**
- File người dùng tự kéo vào thư mục Drive nằm ngoài scope `drive.file`: Google không cho app thấy / chuyển (docs 06).
- Bộ đếm rate limit trong bộ nhớ, theo từng instance Vercel; chặt hơn cần store dùng chung + biến môi trường (docs 02, 06).
- 204 của xoá dự án trả trước khi file được chuyển: file hiện lại ở lần refetch sau (~vài giây, tối đa ~60 s).
- Hành vi (d): sau một lần xoá lỗi mà thực thể còn, nếu nó bị xoá ở tab khác thì trang điều hướng thay vì 404.
- Toast của Google Picker thật chỉ có test jsdom (đã kiểm tay ca thu hồi qua truy vấn nền ở T059).
- Hai test `tasks` (`task-drawer.hook.test.tsx`, `use-task-files.hook.test.tsx`) giữ import sâu `attach-doc-api` vì `vi.mock` lỗi khởi tạo khi nạp barrel.
