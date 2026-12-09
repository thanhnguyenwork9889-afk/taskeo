# T043 · Kiểm tay đồng bộ thư mục Drive ở configured

| | |
|---|---|
| Nhánh | `test/T043-drive-folder-sync-manual-check` |
| Tạo từ | `develop` @ `3fc0bc4` |
| Trạng thái | 3-build |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T111** "Kiểm tay đồng bộ thư mục Drive ở configured (tài khoản Google thật): đổi tên / xoá không gian, dự án; thư mục trong thùng rác; thư mục đã xoá vĩnh viễn".

## 1. Docs – yêu cầu

**Mục tiêu:** Kiểm tay bằng tài khoản Google thật những gì T036 (đồng bộ thư mục Drive theo vòng đời không gian / dự án, khôi phục thư mục trong thùng rác) chỉ phủ bằng test tự động với client Drive giả; ghi kết quả từng ca và sửa lỗi nếu phát hiện.

**Hiện trạng:**
- T036 đạt cả 10 tiêu chí bằng test tự động nhưng chưa chạy ở `configured` với Google thật (T036 mục 7 · Việc để sau, dòng 171).
- Code liên quan:
  - Đổi tên / xoá: `src/server/spaces.ts` (`updateSpace`, `deleteSpace`), `src/server/projects.ts` (`updateProject`, `deleteProject`) gọi `renameDriveFolder` / `detachDriveFolder` ở `src/server/google/drive-folder-lifecycle.ts`; tên "đã xoá" dựng ở `src/domain/drive-folder-name.ts`.
  - Thùng rác / xoá vĩnh viễn: `src/server/drive-folder-sync.ts` (`ensureSpaceFolderId`, `ensureProjectFolderId`) gọi `checkDriveFolderUsable` ở `src/server/google/drive-folder-trash.ts`; được dùng khi tạo dự án (`createProject`), tạo tài liệu (`createFile`) và gắn file (`attachFile`) trong `src/server/drive-files.ts`.
  - Thư mục gốc "Taskeo": `ensureRootFolder` (`src/server/google/drive-folders.ts:105`) tìm thư mục gốc không nằm trong thùng rác, cũ nhất theo `createdTime`; không có thì tạo mới.
  - Câu trong hộp thoại xoá: `src/features/spaces/space-delete-dialog.tsx:76`, `src/features/projects/project-delete-dialog.tsx`.
- Máy dev có `.env.local` (chạy được `configured`); `.claude/launch.json` có cấu hình `dev` (cổng 3000). Tài khoản Google của người dùng có thể đang bị thu hồi quyền sau T041 (K1 tắt công tắc Google ở sidebar) → cần bật lại `drive.file`.

**Phạm vi** — các ca kiểm tay (K1…K9), chạy trên `npm run dev` ở `configured`, trong browser pane của app. **Người dùng tự đăng nhập Google** (Claude không nhập mật khẩu). Chỉ dùng không gian / dự án tạo riêng cho lần kiểm (tên bắt đầu bằng "T043 thử"), không đụng dữ liệu thật khác.
- **K1 · Đổi tên không gian** có thư mục Drive → thư mục đổi tên theo (tên chuẩn hoá); PATCH vẫn 200.
- **K2 · Đổi tên dự án** có thư mục Drive → thư mục dự án đổi tên theo.
- **K3 · Xoá dự án** → thư mục dự án **còn** (không vào thùng rác), tên thành "<tên> (đã xoá khỏi Taskeo)", `appProperties` các khoá Taskeo đã gỡ; DELETE vẫn thành công.
- **K4 · Xoá không gian có dự án và công việc** (TC14) → thư mục không gian còn, tên "<tên> (đã xoá khỏi Taskeo)", `appProperties` đã gỡ; thư mục dự án con vẫn nằm bên trong.
- **K5 · Câu trong hộp thoại xoá** không gian và dự án ở `configured`: "Thư mục Google Drive … được giữ lại và đổi tên thành “… (đã xoá khỏi Taskeo)”", tên khớp, không tràn.
- **K6 · Thư mục không gian trong thùng rác** (người dùng / Claude bỏ vào thùng rác trên drive.google.com), rồi lần lượt: tạo tài liệu ở không gian, gắn file, tạo dự án → thư mục được khôi phục, `driveFolderId` không đổi, file / thư mục dự án mới nằm đúng trong thư mục đó (không nằm trong thùng rác).
- **K7 · Thư mục dự án trong thùng rác**, rồi tạo tài liệu ở dự án → thư mục dự án được khôi phục, file nằm đúng chỗ.
- **K8 · Thư mục đã xoá vĩnh viễn** (thư mục của không gian thử), rồi tạo tài liệu → thư mục mới được tạo, `driveFolderId` trong DB đổi sang id mới, file nằm trong thư mục mới.
- **K9 · Thư mục gốc "Taskeo" trong thùng rác**, rồi tạo tài liệu ở không gian thử → thư mục gốc mới + thư mục không gian mới bên trong (thư mục con của gốc đã trash khôi phục không được → coi như mất, theo T036 P2b), file nằm đúng chỗ. Làm **cuối cùng**.
- Mỗi ca ghi: Đạt / Lỗi / Không kiểm được (lý do), kèm bằng chứng (ảnh chụp Drive / app, request trong network, giá trị `driveFolderId` trong DB, `appProperties` đọc qua Drive API).
- Lỗi phát hiện → mỗi lỗi một phần sửa (P2…) theo quy trình (agent phụ trách vùng file, test trước, verifier).

**Ngoài phạm vi:**
- Chuyển file trong thư mục dự án đã xoá về thư mục không gian; đồng bộ ngược tên từ Drive; đồng bộ tên file (T85).
- Các mục để sau khác của T036 (R5 / R9 / R11–R20, test jsdom chập chờn).
- Các ca configured khác của dòng T105 (Calendar, thẻ Hoạt động, Ctrl+K); ghi Activity khi gắn file (dòng T112).
- Viết e2e tự động (dòng B10 / T48).
- Sửa ô TC14 ở tab Test case của sheet (chỉ sửa ô D / I của dòng nhiệm vụ; nêu trong báo cáo cuối nếu ghi chú TC14 còn lệch).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [ ] K1–K9 mỗi ca có kết quả ghi ở mục 3 (Đạt / Lỗi / Không kiểm được + lý do) kèm bằng chứng.
- [ ] Không còn ca nào ở trạng thái Lỗi mức CRITICAL / HIGH: đã sửa (có test hồi quy đỏ được trên code cũ) hoặc người dùng đồng ý tách thành dòng mới trong sheet.
- [ ] Nếu có code sửa: typecheck, lint, test, build xanh.
- [ ] Dữ liệu thử được dọn hoặc ghi rõ còn lại gì (không gian / thư mục "T043 thử", thư mục gốc "Taskeo" cũ / mới sau K9).

**Tài liệu bị ảnh hưởng:** không (trừ khi phần sửa đổi hành vi; khi đó 02 / 04 / 06 tương ứng).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Chạy K1–K9 trên dev server `configured` trong browser pane, ghi kết quả + bằng chứng vào mục 3. Công cụ phụ: **probe chỉ đọc** ở scratchpad (không commit) — vitest của repo với config riêng (alias `@` → `src`, `server-only` → `src/test/server-only-stub.ts`, chạy bằng `node --env-file=.env.local node_modules/vitest/vitest.mjs run --config <scratch>/t043-probe/vitest.probe.mts`): tìm Space / Project "T043 thử" kèm `driveFolderId`, gọi `files.get` (`id,name,parents,trashed,explicitlyTrashed,createdTime,appProperties`) qua `defaultDeps.getDrive(userId)` của app, liệt kê mọi thư mục gốc `taskeoRole=root`. Chỉ gọi get / list; lỗi chỉ in `driveErrorLogFields`, không in token / URL / `DATABASE_URL` | `docs/tasks/T043-*.md` | tự làm (+ người dùng: đăng nhập, bật lại `drive.file`, Picker, xác nhận xoá vĩnh viễn) | — |
| P2…Pn | (chỉ khi P1 có ca Lỗi) mỗi lỗi một phần sửa | `src/server/google/*` → `google-integrator`; `src/server/*.ts` → `api-builder`; `src/features/spaces\|projects/*` → `feature-builder` | theo vùng | test hồi quy `.test.ts` với client Drive giả (`DriveProvisionDeps`) / `.hook.test.tsx` cho K5, đỏ trên code cũ |

Dữ liệu thử: không gian A "T043 thử A" (dự án A1 + một công việc), B "T043 thử B" (dự án B1 + công việc, cho K4), C "T043 thử C" (cho K8). Probe lần đầu ghi id + `createdTime` của gốc "Taskeo" hiện có.

Thứ tự ca: K5 (mở hộp thoại xoá A / A1 rồi Huỷ) → K1, K2 (đổi tên A, A1; thêm một tên cần chuẩn hoá) → K7 (trash thư mục A1, tạo tài liệu) → K6 ba lượt, mỗi lượt trash lại thư mục A: tạo tài liệu → gắn file (Picker) → tạo dự án A2 → K3 (ghi id thư mục A2 rồi xoá A2) → K4 (ghi id B, B1 rồi xoá B) → K8 (C: trash → xoá vĩnh viễn → tạo tài liệu) → K9 cuối (trash gốc cũ, tạo tài liệu ở A, probe, **khôi phục gốc cũ ngay**). Dọn: xoá A, C trong app; hỏi người dùng có trash các thư mục "(đã xoá khỏi Taskeo)" và gốc mới của K9 không; ghi lại phần còn lại.

Rủi ro / phụ thuộc:
- **K9 đụng không gian thật:** trash gốc kéo theo mọi thư mục con. Trong lúc gốc ở thùng rác, mọi thao tác tạo tài liệu / gắn file / tạo dự án ở không gian thật sẽ tạo thư mục mới dưới gốc mới và đổi `driveFolderId` thật → không thao tác gì khác, khôi phục ngay sau khi lấy bằng chứng. Sau khi khôi phục, gốc cũ (cũ hơn theo `createdTime`) lại là gốc; gốc mới và thư mục A mới bị bỏ rơi → xoá A trong app trước rồi mới xử lý gốc mới.
- Chưa rõ Drive thật có cho khôi phục riêng thư mục con bị trash theo cha không (T036 P2b coi là `"gone"`): ghi hành vi thật.
- **Không đảo ngược được:** K8 xoá vĩnh viễn (chỉ trên thư mục C, Claude hỏi lại trước khi bấm); xoá trong app là xoá cứng DB → ghi id thư mục trước khi xoá; thùng rác Drive tự xoá sau 30 ngày.
- `drive.file` có thể đang bị thu hồi sau T041 (K1): không cấp lại được thì mọi ca "Không kiểm được". Lượt gắn file của K6 cần người dùng thao tác trong Picker (iframe).
- `appProperties` chỉ đọc được bằng OAuth client của app (Drive UI / API Explorer không thấy) → dựa vào probe. Probe dùng `getGoogleAuth` của app nên có thể ghi lại token vừa refresh vào DB, như app.
- Lệnh Drive best-effort có hạn 10 s: quá hạn thì PATCH / DELETE vẫn 200 nhưng Drive không đổi → ghi log server.
- Xem Drive trong browser pane cần người dùng đã đăng nhập drive.google.com.
- Không có lỗi ở P1 → bước 4–6 chỉ review diff tài liệu (`layer-reviewer`).

Duyệt kế hoạch: ☐ chờ · ☐ người dùng đã duyệt (ngày) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | | | | | | |

## 4. Review code

Reviewer đã chạy:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | | | | |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa / bỏ qua: lý do | |

Kết quả 4 lệnh sau khi sửa:

## 6. Review lại

Vòng 1:

## 7. Final

**Tóm tắt:**

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:**

**Merge vào develop:** commit `<hash>`, ngày

**Sheet nhiệm vụ:** dòng T111 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
-
