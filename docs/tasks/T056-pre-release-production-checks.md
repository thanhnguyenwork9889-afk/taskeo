# T056 · Kiểm trước release production đầu tiên (trùng Account, log build)

| | |
|---|---|
| Nhánh | `docs/T056-pre-release-production-checks` |
| Tạo từ | `develop` @ `07164b7` |
| Trạng thái | done |
| Ngày tạo | 2026-12-15 |

Nguồn: sheet nhiệm vụ, dòng **T121** "Trước release production đầu tiên: kiểm trùng Account trên Neon main, xem log build Production và Preview".

## 1. Docs – yêu cầu

**Mục tiêu:** Trước khi merge PR release `develop` → `main` đầu tiên, xác nhận migration T011 (`@@unique([userId, provider])` trên `Account`) áp được lên Neon `main`, và quy trình build Vercel chạy đúng bước migrate ở Production, không chạy ở Preview.

**Phạm vi:**
- Chạy câu kiểm trùng `Account` (docs/03, mục "Khác với bản kế hoạch", dòng `Account`) trên Neon `main` (SQL Editor, branch `main`); ghi kết quả.
- Xem log build Production: có bước `prisma migrate deploy` (sau bước kiểm migration).
- Xem log build Preview: không có bước migrate.
- Ghi kết quả và ngày kiểm vào file nhiệm vụ này; cập nhật docs/03 và docs/08 nếu thực tế khác tài liệu.

**Ngoài phạm vi:**
- Sửa code build (`scripts/vercel-build.mjs`) hoặc migration.
- Xử lý dữ liệu trùng nếu có (dừng, hỏi người dùng, tách nhiệm vụ riêng).
- Mở PR release (làm bằng `/task release`).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Câu kiểm trùng `Account` trên Neon `main` trả 0 dòng (người dùng chạy, ghi kết quả vào mục 3).
- [x] Log build Production có bước kiểm migration + `migrate deploy` và build xanh: đã có sẵn bản Production (`main` @ `2b72780`), xem mục 3.
- [x] Log build Preview có bước migrate bị bỏ qua (bản Preview của `docs/T055-neon-backup-restore` @ `794aa98`, xem mục 3).
- [x] Kết quả, ngày kiểm, người kiểm ghi trong file này; tài liệu khớp thực tế.

**Tài liệu bị ảnh hưởng:** 03 (nếu trạng thái "chưa áp" của Production đổi), 08 (nếu log khác mô tả).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Người dùng chạy câu kiểm trùng trên Neon `main`, dán kết quả; Claude ghi vào mục 3 | `docs/tasks/T056-*.md` | tự làm | không (chỉ docs) |
| P2 | Đối chiếu log build Preview của PR nhiệm vụ này (không có bước migrate); ghi lại | `docs/tasks/T056-*.md` | tự làm | không |
| P3 | Ghi hướng dẫn xem log build Production cho lần release đầu; cập nhật docs/03, 08 nếu cần | `docs/03-database.md`, `docs/08-deploy.md` | tự làm | không |

Rủi ro / phụ thuộc:
- Claude không có quyền vào Neon `main` / Vercel; P1 và P2 cần người dùng chạy và dán kết quả. Không đụng DB production từ máy này.
- Tiêu chí log Production chỉ kiểm được khi có release thật (ghi "chờ PR").
- Có dòng trùng ở P1 → dừng, báo người dùng, không tự xoá dữ liệu.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-15)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | 2026-12-15: Claude chạy câu kiểm trùng `Account` (chỉ SELECT) trên Neon, project `taskeo`, branch mặc định `production` (tên Neon của branch `main`), database `neondb`: 0 dòng ("Statement executed successfully", không có kết quả) → migration T011 áp được | không | – | – | – | – |
| P2 | 2026-12-15: Claude xem log Vercel (project `taskeo`). Preview `EXWgx5P4H` (nhánh `docs/T055-neon-backup-restore`, `794aa98`): `[taskeo build] VERCEL_ENV=preview → chỉ next build, không migrate`, chỉ có `prisma generate` ở postinstall. Production `5i7ZfwRhE` (`main` @ `2b72780`, PR #22): `[taskeo build] VERCEL_ENV=production, nhánh main → kiểm migration`, `[taskeo db:check] Đã kiểm 2 migration`, `2 migrations found in prisma/migrations`, `No pending migrations to apply`, build xanh. Phát hiện: Production đã được deploy nhiều lần từ `main` (qua PR nhầm base, xem dòng T125 của sheet), nên "release production đầu tiên" thực tế đã xảy ra và T011 đã áp | không | – | – | – | – |
| P3 | thêm checklist vào docs/08 mục 5 (`b500308`); sửa dòng "chưa áp" trong docs/03 | không | – | – | – | – |

## 4. Review code

Reviewer đã chạy: `layer-reviewer` (diff chỉ có docs, không chạy `typescript-reviewer` / `security-reviewer`).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | docs/08-deploy.md:77-82 | Checklist nói "release production đầu tiên" nhưng Production đã deploy nhiều lần; bước 1 lệch với docs/03 | layer |
| R2 | MEDIUM | docs/08-deploy.md:79 | Link `#schema` trỏ sai mục (câu SQL ở "Khác với bản kế hoạch") | layer |
| R3 | LOW | docs/03 dòng Account | Câu "migration mới về sau" chung chung, lệch docs/08 | layer |
| R4 | LOW | T056 mục 3 | "T125" không giải thích là dòng sheet | layer |
| R5 | LOW | T056 mục 4-7 | Điền khi review xong | layer |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: đổi tiêu đề thành "mỗi release", bước 1 chỉ bắt buộc khi có migration unique / check mới, bước 2 "mỗi lần Merge" | `eef441f` |
| R2 | đã sửa: link đổi sang `#khác-với-bản-kế-hoạch` (docs/08 và mục 1) | `eef441f` |
| R3 | đã sửa cùng R1 (docs/08 nay khớp docs/03) | `eef441f` |
| R4 | đã sửa: ghi "dòng T125 của sheet" | `eef441f` |
| R5 | đã điền mục 4 | `eef441f` |

Kết quả 4 lệnh sau khi sửa: không chạy, chỉ đổi docs.

## 6. Review lại

Vòng 1: `layer-reviewer` trên diff của bước 5: sạch, R1–R5 đã giải quyết, anchor khớp; 2 LOW mới (ngoặc đơn liền nhau ở docs/08 bước 1, "(commit này)" trong mục 5) đã sửa ở commit final.

## 7. Final

**Tóm tắt:** Kiểm trước release production (dòng T121): câu kiểm trùng `Account` trên Neon `main` trả 0 dòng (2026-12-15); log build Preview không migrate, log build Production (`main` @ `2b72780`) có kiểm migration + `migrate deploy` ("No pending migrations to apply"). Phát hiện Production đã deploy nhiều lần nên T011 đã áp; docs/03 sửa "chưa áp" thành "đã áp", docs/08 mục 5 thêm checklist kiểm trước mỗi release.

**Tiêu chí nghiệm thu:** cả 4 tiêu chí ở mục 1 đã đạt (không có mục "chờ PR").

**Tài liệu đã cập nhật:** `docs/03-database.md` (dòng Account), `docs/08-deploy.md` (mục 5).

**Pull Request:** điền khi mở PR

**Sheet nhiệm vụ:** dòng T121 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B)

**Việc để sau:**
- Không có việc mới. Dòng T125 của sheet (checklist GitHub, kiểm production sau release ngoài kế hoạch) vẫn là việc riêng.
