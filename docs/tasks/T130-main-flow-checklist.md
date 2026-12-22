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
- [ ] Mỗi mục có kết quả của lần chạy 1, thấy tận mắt; mục không kiểm được có lý do.
- [ ] Mọi lỗi tìm thấy đã sửa, có test; typecheck, lint, test, build xanh.
- [ ] Không còn dữ liệu `KT48` trong app, Drive, Calendar.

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
| P2 | chạy lần 1, còn phần xoá, dọn, đăng xuất | — | — | — | — | — |
| P3 | commit `fix(T130)` | 17 ca đỏ khi gỡ bản sửa | xanh | xanh | 6392 xanh | xanh |

## 4. Review code

Reviewer đã chạy: `typescript-reviewer`, `layer-reviewer`

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `workspace-api-provider.tsx` | Số file đang tải lần đầu thì invalidate dùng lại GET cũ, thẻ vẫn "–" | typescript |
| R2 | LOW | `create-dialog.tsx` | Đổi không gian mà lỗi trùng tên còn đó | cả hai |
| R3 | LOW | `my-tasks-card.tsx`, `project-tasks.tsx` | Ô thêm nhanh có lỗi nhưng thiếu `aria-invalid` | typescript |
| R4 | LOW | `docs/04-architecture.md` | Chưa nói tên trống báo dưới ô, và tạo mới cũng làm mới số đếm | layer |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: huỷ GET đang bay trước khi làm mới, có test | `fix(T130)` |
| R2 | đã sửa, có test | `fix(T130)` |
| R3 | đã sửa, có test ở cả hai chỗ | `fix(T130)` |
| R4 | đã sửa | `fix(T130)` |

Kết quả 4 lệnh sau khi sửa: typecheck, lint, test (6392), build đều xanh

## 6. Review lại

Vòng 1: `typescript-reviewer` xem lại phần sửa, code sạch, còn thiếu test `aria-invalid` ở `project-tasks.tsx` (LOW) → đã thêm. R4 chỉ là tài liệu, tự đọc lại.

## 7. Final

**Tóm tắt:** viết checklist 11 mục (A–K), chạy trên production, sửa 5 lỗi giao diện. Chờ release để kiểm lại 5 lỗi, rồi xoá và dọn `KT48`, đăng xuất.

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:** `docs/04-architecture.md`

**Pull Request:** gộp thẳng vào `develop` (người dùng cho phép trong yêu cầu); lên production bằng PR `develop` → `main`, người dùng bấm Merge

**Sheet nhiệm vụ:** dòng T48 đang `Đang làm`; chuyển `Xong` khi mọi mục đạt hoặc người dùng đồng ý bỏ mục chưa kiểm được

**Đang chờ người dùng:** merge PR release; cho phép xoá vĩnh viễn dữ liệu `KT48`; quyết định mục D6 (kéo thả bằng chuột thật).
