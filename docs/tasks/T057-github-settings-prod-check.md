# T057 · Checklist GitHub (docs/07) và kiểm production sau release ngoài kế hoạch

| | |
|---|---|
| Nhánh | `docs/T057-github-settings-prod-check` |
| Tạo từ | `develop` @ `a5cd7db` |
| Trạng thái | done |
| Ngày tạo | 2026-12-15 |

Nguồn: sheet nhiệm vụ, dòng **T125** "Làm checklist GitHub ở docs/07 và kiểm production sau release ngoài kế hoạch".

## 1. Docs – yêu cầu

**Mục tiêu:** Thực hiện checklist GitHub ở `docs/07-workflow.md` (mục Pull Request) để nút Merge luôn là merge commit và `develop` / `main` được bảo vệ; kiểm production sau khi T034–T045 (và các nhiệm vụ sau) lên `main` qua PR nhầm base.

**Phạm vi:**
- Tắt squash / rebase merge, bật tự xoá nhánh đã merge, bật branch protection cho `develop` và `main` (người dùng cho phép Claude bấm qua trình duyệt, 2026-12-15).
- Kiểm production: bản deploy mới nhất, trang chính, đăng nhập, API cần xác thực.
- Ghi kết quả vào docs/07.

**Ngoài phạm vi:** bật Require status checks (chờ CI, T52); sửa code; xử lý lại các PR nhầm base.

**Tiêu chí nghiệm thu:**
- [x] Settings → General: chỉ *Allow merge commits* bật; squash và rebase tắt; *Automatically delete head branches* bật.
- [x] Luật cho `develop` và `main`: bắt buộc PR, không force push, không xoá nhánh, không bật linear history.
- [x] Production kiểm xong, kết quả ghi trong mục 3.
- [x] docs/07 ghi kết quả. PR vào `develop` mở (chờ link).

**Tài liệu bị ảnh hưởng:** 07.

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test |
|---|---|---|---|---|
| P1 | Chỉnh cài đặt GitHub qua trình duyệt, đọc lại để xác nhận | (GitHub) | tự làm | không |
| P2 | Kiểm production (Vercel + curl) | (Vercel) | tự làm | không |
| P3 | Ghi kết quả vào docs/07 và file này | `docs/07-workflow.md`, file này | tự làm | không |

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-15, cho phép Claude sửa GitHub qua trình duyệt)

## 3. Thực hiện + kiểm thử

**P1 · GitHub (2026-12-15).** Trạng thái trước → sau:

| Mục | Trước | Sau |
|---|---|---|
| Allow merge commits | bật | bật |
| Allow squash merging | bật | **tắt** |
| Allow rebase merging | bật | **tắt** |
| Automatically delete head branches | tắt | **bật** |
| Luật `develop` | không có | **tạo mới**: bắt buộc PR, 0 approval, không force push, không xoá |
| Luật `main` | bắt buộc PR (không cần approval); cho phép force push và xoá nhánh | **bỏ** cho phép force push và xoá nhánh |

Không bật Require linear history, status checks, hay "Do not allow bypassing" (người dùng là admin duy nhất, vẫn merge được). Đã tải lại trang và đọc lại: các giá trị khớp cột "Sau". Lưu luật `main` cần xác minh sudo qua email (người dùng làm).

**P2 · Production (2026-12-15).**
- Vercel, bản Production mới nhất: `2b72780` (PR #22, nhánh `main`), Ready, build 41 giây. Các bản Production trước (`d819ffa` #20, `681cff1` #18, `ceb78d5` #16 …) đều Ready; không có bản Production lỗi.
- `main` thua `develop` đúng hai PR docs (T055, T056), không có code mới.
- Migration trên Neon `main`: đã kiểm ở T056 ("No pending migrations to apply").
- `curl` https://taskeo-zeta.vercel.app: `/` → 307 `/login`; `/login` 200; `/privacy` 200; `/api/auth/providers` 200 (chỉ có Google); `/api/auth/csrf` 200; `/api/tasks` không đăng nhập → 401.
- Chưa kiểm: đăng nhập Google thật và thao tác dữ liệu trên production (cần người dùng thao tác tay).

| Phần | Commit |
|---|---|
| P1–P3 | xem commit `docs(T057): ...` |

Không có code đổi; typecheck, lint, test, build không bị ảnh hưởng.

## 4. Review code

Chỉ đổi tài liệu: không có file `.ts` / `.tsx` nên không chạy `typescript-reviewer`. Tự rà lại số liệu trong docs với trạng thái GitHub / Vercel đã đọc.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| — | — | — | không có phát hiện | tự rà |

## 5. Fix bug

Không có phát hiện cần sửa.

## 6. Review lại

Không cần (không có sửa).

## 7. Final

**Tóm tắt:** Checklist GitHub đã thực hiện đầy đủ; luật `main` được siết (hết force push / xoá), luật `develop` tạo mới; production lành sau các lần release nhầm base.

**Tiêu chí nghiệm thu:** tất cả đạt (mục 1).

**Tài liệu đã cập nhật:** `docs/07-workflow.md` (kết quả checklist), `docs/tasks/README.md`.

**Pull Request:** điền khi mở PR · merge commit: ghi vào sheet ở lượt B.

**Sheet nhiệm vụ:** dòng T125 sẽ chuyển `Xong` sau khi PR merge (lượt B).

**Việc để sau:**
- Bật Require status checks sau khi có CI (T52).
- Một lần đăng nhập Google thật trên production để chắc luồng OAuth.
