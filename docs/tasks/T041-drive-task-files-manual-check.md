# T041 · Kiểm tay Tài liệu liên kết trong drawer công việc ở configured

| | |
|---|---|
| Nhánh | `test/T041-drive-task-files-manual-check` |
| Tạo từ | `develop` @ `760ed0b` |
| Trạng thái | 3-build |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T108** "Kiểm tay phần Tài liệu liên kết trong drawer công việc ở configured (tài khoản Google thật)".

## 1. Docs – yêu cầu

**Mục tiêu:** Kiểm tay bằng tài khoản Google thật những gì T033 (UI gắn / bỏ gắn file Drive trong drawer công việc) chỉ phủ bằng test tự động, ghi kết quả từng ca, và sửa lỗi nếu phát hiện.

**Hiện trạng:**
- T033 đạt cả 8 tiêu chí bằng test tự động (jsdom + hàm thuần), nhưng chưa chạy ở `configured` với Google thật (T033 mục 7 · Việc để sau).
- Code liên quan: `src/features/tasks/task-files-section.tsx`, `use-task-files.ts`, `task-files-state.ts`, `task-files-api.ts`, `task-drawer.tsx` (Esc đóng drawer, dòng 38), `src/components/layout/use-drive-picker.ts`.
- Máy dev có `.env.local` (chạy được `configured`); `.claude/launch.json` có cấu hình `dev` (cổng 3000).

**Phạm vi** — các ca kiểm tay (K1…K8), chạy trên `npm run dev` ở `configured`, trong browser pane của app; **người dùng tự đăng nhập Google** (Claude không nhập mật khẩu):
- **K1 · Bố cục lời mời kết nối Drive** trong drawer hẹp (tài khoản / phiên chưa cấp `drive.file`): lời mời hiện thay ô chọn + nút Picker, không tràn ngang; danh sách đã gắn và nút X vẫn dùng được. Nếu tài khoản dev đã có scope thì ghi "không tái hiện được trạng thái chưa cấp" kèm lý do.
- **K2 · Khung chờ** khi tải `GET /api/tasks/[id]/files` (dùng throttling mạng của DevTools / bắt request) không làm drawer nhảy bố cục; sau tải hiện danh sách hoặc trạng thái rỗng.
- **K3 · Gắn từ danh sách** không gian: chọn file → hiện trong danh sách đã gắn, biến khỏi ô chọn, có toast; tải lại trang vẫn còn.
- **K4 · Luồng Google Picker thật**: chữ chờ khi nạp script / mở; nút Hủy khi đang nạp; chọn file → gắn, toast; đóng Picker không chọn → không gửi gì, nút trở lại bình thường; câu lỗi khi gắn trùng (409 `already_attached`) là tiếng Việt, không lộ chữ kỹ thuật.
- **K5 · Esc khi Picker đang mở**: ghi hành vi thật (drawer có đóng không, Picker có bị dispose không, có lỗi console không). Kỳ vọng: không có lỗi console, không còn Picker mồ côi trên trang, trạng thái nút đúng khi mở lại drawer.
- **K6 · Liên kết mở tab mới**: bấm tên file mở đúng file Drive ở tab mới (`target="_blank"`, `rel="noopener noreferrer"`).
- **K7 · Khoá nút khi đang gửi**: trong lúc gắn / bỏ gắn (throttling mạng), ô chọn, nút Picker và nút X bị khoá, có `aria-busy`; không gửi được hai request song song.
- **K8 · Bỏ gắn**: bấm X → file biến khỏi danh sách, quay lại ô chọn, toast; tải lại trang vẫn đã bỏ.
- Mỗi ca ghi: Đạt / Lỗi / Không kiểm được (lý do), kèm bằng chứng (ảnh chụp hoặc request trong network).
- Lỗi phát hiện → mỗi lỗi một phần sửa (P2…) theo quy trình (agent phụ trách vùng file, test trước, verifier).

**Ngoài phạm vi:**
- Các mục LOW của review T033 (dòng T109), hạn chờ client cho GET files (dòng T110), đồng bộ thư mục Drive (dòng T111), ghi Activity khi gắn file (dòng T112).
- Các ca configured khác của dòng T105 (Calendar, thẻ Hoạt động, Ctrl+K).
- Viết e2e tự động (dòng B10 / T48).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [ ] K1–K8 mỗi ca có kết quả ghi ở mục 3 (Đạt / Lỗi / Không kiểm được + lý do) kèm bằng chứng.
- [ ] Không còn ca nào ở trạng thái Lỗi mức CRITICAL / HIGH: đã sửa (có test hồi quy) hoặc người dùng đồng ý tách thành dòng mới trong sheet.
- [ ] Nếu có code sửa: typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** không (trừ khi phần sửa đổi hành vi; khi đó 04 / 06 tương ứng).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Chạy K1–K8 trên dev server `configured` trong browser pane; người dùng đăng nhập Google và cung cấp một công việc thuộc không gian có thư mục Drive (có ít nhất 2 file); ghi kết quả + bằng chứng vào mục 3 | `docs/tasks/T041-*.md` | tự làm (+ người dùng đăng nhập, thao tác Picker nếu cần) | — |
| P2…Pn | (chỉ khi P1 có ca Lỗi) mỗi lỗi một phần sửa | theo lỗi, thường `src/features/tasks/*`, `src/components/layout/use-drive-picker.ts` | `feature-builder` | test hồi quy `.test.ts` (logic) / `.hook.test.tsx` (nối dây) tái hiện lỗi trước khi sửa |

Rủi ro / phụ thuộc:
- Cần người dùng đăng nhập Google trong browser pane (Claude không nhập mật khẩu). Picker là iframe của Google: nếu Claude không thao tác được trong iframe, người dùng chọn file, Claude quan sát request / UI.
- K1 cần một phiên chưa cấp `drive.file`; tài khoản dev có thể đã cấp sẵn → có thể phải thu hồi quyền ở myaccount.google.com (người dùng tự làm) hoặc ghi "không kiểm được".
- Gắn / bỏ gắn ghi vào DB dev và file Drive thật của người dùng (chỉ bản ghi `TaskFile`, không tạo / xoá file trên Drive).
- Nếu P1 không có lỗi: bước 4–6 chỉ review diff tài liệu (layer-reviewer), không có code.

Duyệt kế hoạch: ☒ chờ · ☐ người dùng đã duyệt (ngày) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Ca | Kết quả | Bằng chứng / ghi chú |
|---|---|---|
| K1 | | |
| K2 | | |
| K3 | | |
| K4 | | |
| K5 | | |
| K6 | | |
| K7 | | |
| K8 | | |

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | | — | — | — | — | — |

## 4. Review code

Reviewer đã chạy:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | | | | |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | | |

Kết quả 4 lệnh sau khi sửa:

## 6. Review lại

Vòng 1:

## 7. Final

**Tóm tắt:**

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:**

**Merge vào develop:** commit `<hash>`, ngày

**Sheet nhiệm vụ:** dòng T108 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
-
