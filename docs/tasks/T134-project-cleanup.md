# T134 · Dọn code: thư mục route, comment, export thừa, hiệu năng

| | |
|---|---|
| Nhánh | `refactor/T134-project-cleanup` |
| Tạo từ | `develop` @ `ed54145` |
| Trạng thái | done |
| Ngày tạo | 2026-12-26 |

Nguồn: không có dòng trong sheet (người dùng giao trong chat).

## 1. Docs – yêu cầu

**Mục tiêu:** code và test dễ đọc hơn, thư mục hợp lý hơn, bỏ thứ không dùng, sửa chỗ chậm. Hành vi app giữ nguyên.

**Phạm vi:**
- Thư mục: `app/(app)` → `app/(workspace)`, `app/(auth)/login` → `app/login`; `shared/types/types.ts` và `shared/schemas/validation.ts` thành `index.ts`.
- Comment: chỉ giữ phần "vì sao", bỏ mã nhiệm vụ / mã review.
- Bỏ export, type và script không ai dùng (`scripts/dev-create-doc.mjs`).
- Hiệu năng: danh sách công việc, biểu đồ, nạp thư viện Google, truy vấn khi tạo.
- Tách `task-drawer.hook.test.tsx` theo chức năng.
- Thêm theo người dùng (2026-12-26): test chuyển vào `tests/` của từng mục; thư mục đông file chia theo chủ đề.

**Ngoài phạm vi:** URL, API, schema DB, giao diện; lịch sử trong `docs/tasks/`.

**Tiêu chí nghiệm thu:**
- [x] Không ca test nào bị bỏ; typecheck, lint, test xanh
- [x] Build xanh; recharts không nằm trong JS đầu của trang Tổng quan

**Tài liệu bị ảnh hưởng:** 02, 04, 07

## 2. Kế hoạch từng phần

Cỡ: chuẩn (vùng nhạy cảm chỉ đổi comment / export, trừ `core/google/client.ts` đổi import sang cùng class ở `google-auth-library`; không migration).

| Phần | Việc |
|---|---|
| P1 | Đổi thư mục, rút gọn comment bằng codemod (so chuỗi token trước / sau), bỏ export thừa |
| P2 | Hiệu năng |
| P3 | Tách test, dọn mã nhiệm vụ còn sót |
| P4 | Gom test vào `tests/`, chia nhỏ thư mục đông file (script chuyển file và sửa import) |

Duyệt kế hoạch: ☑ không cần duyệt (cỡ chuẩn)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `91022cb` | — | 0 | 0 | 6468/6468 | — |
| P2, P3 | `337f811` | `collections.test.ts` | 0 | đỏ, sửa trước khi review | 6471/6471 | 0 |

## 4. Review code

Reviewer đã chạy: typescript-reviewer, security-reviewer, layer-reviewer. Không có CRITICAL / HIGH.

| # | Mức | Vấn đề | Reviewer |
|---|---|---|---|
| R1 | MEDIUM | Chunk biểu đồ tải lỗi làm sập trang Tổng quan | typescript |
| R2 | LOW | `clearParam` đổi tham chiếu theo URL nên memo dòng mất tác dụng; thiếu test memo; comment memo sai | typescript |
| R3 | MEDIUM | Rút gọn comment làm mất 40 cảnh báo bảo mật / lý do | security |
| R4 | MEDIUM | Comment cụt, danh sách bị dồn dòng, mã quyết định còn sót | layer |
| R5 | MEDIUM | Docs 04 còn đường dẫn cũ, thiếu `test/task-drawer.tsx`; agent google-integrator trỏ thư mục không tồn tại | layer |
| R6 | LOW | `find` / `filter` theo từng dòng ở thẻ Không gian và Tài liệu gần đây | layer |

## 5. Fix bug

R1–R6 đã sửa ở `34272e2`. Sau khi sửa: typecheck 0, lint 0, test 6473/6473, build 0. So code đã bỏ comment trước / sau: chỉ các file của R1, R2, R5, R6 đổi code.

## 6. Review lại

Vòng 1 (typescript, security): không có CRITICAL / HIGH; 1 MEDIUM (cảnh báo ở `auth-cookies.ts`), 12 LOW (comment gắn sai chỗ hoặc chưa đúng, thiếu hai test). Đã sửa hết ở commit `fix(T134): address re-review findings`: typecheck 0, lint 0, test 6475/6475, build 0. Test memo của `TasksView` đã thử đỏ khi cho `clearParam` phụ thuộc URL.

## 7. Final

**Tóm tắt:** route group `(workspace)`, `/login` ra ngoài group; comment chỉ còn phần "vì sao"; bỏ 187 export / type thừa và `scripts/dev-create-doc.mjs`; biểu đồ tải riêng, dòng công việc được memo, tra cứu bằng Map, `google-auth-library` thay `googleapis` ở client OAuth, gộp truy vấn khi tạo; test drawer tách 5 file.

P4: test gom vào `tests/` của từng mục, chia nhóm con ở `dashboard`, `docs`, `tasks`, `shell`, `auth`, `core/google`, `core/monitoring`, `shared/utils`; typecheck 0, lint 0, test 6475/6475, build 0.

**Tiêu chí nghiệm thu:** đạt hết (mục 1).

**Tài liệu đã cập nhật:** 02, 04, 07.

**Pull Request:** điền khi mở PR.

**Sheet nhiệm vụ:** không có dòng.

**Còn việc dở:** không.
