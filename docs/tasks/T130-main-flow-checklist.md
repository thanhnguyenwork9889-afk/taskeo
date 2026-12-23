# T130 · Kiểm thử luồng chính (dòng T48)

| | |
|---|---|
| Nhánh | `docs/T130-main-flow-checklist` |
| Tạo từ | `develop` @ `e1f5c39` |
| Trạng thái | 7-final |
| Ngày tạo | 2026-12-23 |

Nguồn: sheet nhiệm vụ, dòng **T48** "Kiểm thử luồng chính (Playwright hoặc checklist test tay)".

## 1. Docs – yêu cầu

**Mục tiêu:** có một checklist test tay dùng lại được cho mỗi lần release, và chạy đủ nó một lần trên production.

**Phạm vi:**
- `docs/checklists/T48-kiem-thu-luong-chinh.md`: đăng nhập, không gian, dự án, công việc, đẩy hạn chót lên Calendar, tài liệu Drive, tổng quan, lịch, tìm kiếm, điện thoại 375px, dọn dữ liệu.
- Chạy trên production bằng trình duyệt trong app, chỉ với dữ liệu thử `KT48`.
- Lỗi tìm thấy: ghi cách tái hiện, sửa có test.

**Ngoài phạm vi:**
- Playwright (người dùng chọn checklist test tay).
- Gửi email, ngắt kết nối Google, đụng dữ liệu thật.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Mỗi mục trong checklist có bước làm và kết quả mong đợi.
- [x] Mỗi mục có kết quả của lần chạy 1, thấy tận mắt; mục không kiểm được có lý do.
- [x] Mọi lỗi tìm thấy đã sửa, có test; typecheck, lint, test, build xanh. (Lỗi 5 là bố cục 375px, kiểm bằng mắt, không có test tự động.)
- [x] Không còn dữ liệu `KT48` trong app, Drive, Calendar.

**Tài liệu bị ảnh hưởng:** `docs/04-architecture.md`

## 2. Kế hoạch từng phần

Cỡ: chuẩn (ban đầu nhỏ, chỉ tài liệu; nâng lên vì sửa 5 lỗi giao diện ở nhiều module, không đụng API, auth, Prisma)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Viết checklist | `docs/checklists/T48-kiem-thu-luong-chinh.md` | tự làm | — |
| P2 | Chạy checklist trên production, ghi kết quả, dọn `KT48` | như trên | tự làm | — |
| P3 | Sửa 5 lỗi tìm thấy | `shared/constants/query-keys.ts`, `workspace-api-provider.tsx`, `use-quick-add.ts`, `create-plan.ts`, `create-dialog.tsx`, lịch, `task-filters-bar.tsx` | tự làm | lỗi 1–4 có test; lỗi 5 là bố cục, nhìn ở 375px và 1280px |

Rủi ro / phụ thuộc:
- Cần người dùng đăng nhập Taskeo và Google trong trình duyệt của app.

Duyệt kế hoạch: ☑ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build (chỉ phần cuối; phần trước ghi —) |
|---|---|---|---|---|---|---|
| P1 | `8144916` | — | — | — | — | — |
| P2 | chạy lần 1; đã xoá và dọn hết `KT48`; còn D6 | — | — | — | — | — |
| P3 | commit `fix(T130)` | 17 ca đỏ khi gỡ bản sửa | xanh | xanh | 6392 xanh | xanh |
| P4 | commit `fix(T130)` thứ hai (lỗi 6, thấy khi chạy K1) | 8 ca | xanh | xanh | 6400 xanh | xanh |

## 4. Review code

Reviewer đã chạy: `typescript-reviewer`, `layer-reviewer`

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `workspace-api-provider.tsx` | Số file đang tải lần đầu thì invalidate dùng lại GET cũ, thẻ vẫn "–" | typescript |
| R2 | LOW | `create-dialog.tsx` | Đổi không gian mà lỗi trùng tên còn đó | cả hai |
| R3 | LOW | `my-tasks-card.tsx`, `project-tasks.tsx` | Ô thêm nhanh có lỗi nhưng thiếu `aria-invalid` | typescript |
| R4 | LOW | `docs/04-architecture.md` | Chưa nói tên trống báo dưới ô, và tạo mới cũng làm mới số đếm | layer |
| R5 | MEDIUM | `workspace-api-provider.tsx` | Lỗi 6: tải lại một lần sau 10 s là sớm, server chuyển file tới 30 s | typescript |
| R6 | LOW | như trên | GET lần đầu đang bay ở mốc hẹn bị dùng lại | typescript |
| R7 | LOW | như trên | Tải lại theo hẹn huỷ trang "Tải thêm" đang chạy | typescript |
| R8 | LOW | `workspace-provider-timeout.hook.test.tsx` | Chưa có ca "thao tác khác không hẹn tải lại" | typescript |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: huỷ GET đang bay trước khi làm mới, có test | `fix(T130)` |
| R2 | đã sửa, có test | `fix(T130)` |
| R3 | đã sửa, có test ở cả hai chỗ | `fix(T130)` |
| R4 | đã sửa | `fix(T130)` |
| R5 | đã sửa: hai mốc 10 s và 35 s, test so với hạn của server | `fix(T130)` thứ hai |
| R6, R7, R8 | đã sửa, có test; ba đột biến đều làm test đỏ | `fix(T130)` thứ hai |

Kết quả 4 lệnh sau khi sửa: typecheck, lint, test (6400), build đều xanh

## 6. Review lại

Vòng 1: `typescript-reviewer` xem lại phần sửa, code sạch, còn thiếu test `aria-invalid` ở `project-tasks.tsx` (LOW) → đã thêm. R4 chỉ là tài liệu, tự đọc lại.

Vòng 2 (lỗi 6): `typescript-reviewer` xem lại, còn hai phát hiện, đều đã sửa và có test:
- R9 HIGH: danh sách từng "Tải thêm" xong không bao giờ được tải lại, vì `fetchMeta` của TanStack không tự xoá.
- R10 LOW: đang tải thêm ở mốc cuối thì bị bỏ qua luôn; nay hẹn lại sau 5 s.

## 7. Final

**Tóm tắt:** viết checklist 11 mục (A–K), chạy trên production, sửa 6 lỗi. Cả 6 đã kiểm lại đạt trên production (`84b2f40`, `e8666b2`); dữ liệu `KT48` đã dọn hết ở app, Drive, Calendar. Mọi mục đạt, trừ D6 (kéo thả bằng chuột thật) không kiểm được bằng công cụ.

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:** `docs/04-architecture.md`, `docs/06-api.md`

**Pull Request:** gộp thẳng vào `develop` (người dùng cho phép trong yêu cầu); lên production bằng PR `develop` → `main`, người dùng bấm Merge

**Sheet nhiệm vụ:** dòng T48 đang `Đang làm`; chuyển `Xong` khi mọi mục đạt hoặc người dùng đồng ý bỏ mục chưa kiểm được

**Đang chờ người dùng:** quyết định mục D6 (kéo thả bằng chuột thật).
