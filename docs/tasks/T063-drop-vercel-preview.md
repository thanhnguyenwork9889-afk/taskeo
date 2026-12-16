# T063 · Bỏ hỗ trợ Vercel Preview

| | |
|---|---|
| Nhánh | `chore/T063-drop-vercel-preview` |
| Tạo từ | `develop` @ `7100068` |
| Trạng thái | done |
| Ngày tạo | 2026-12-16 |

Nguồn: không có dòng trong sheet (người dùng đề nghị; dòng T63 "Tách môi trường Preview / Production" đã `Xong` ở T045).

## 1. Docs – yêu cầu

**Mục tiêu:** chỉ còn hai môi trường, `development` (máy local, `.env.local`) và `production` (Vercel, nhánh `main`). Vercel Preview không còn là nơi chạy development.

**Phạm vi:**
- Tắt Vercel tự deploy cho mọi nhánh khác `main` (cấu hình trong `vercel.json`).
- Gỡ phần redirect proxy chỉ phục vụ Preview.
- Sửa tài liệu, file mẫu biến, template PR, skill `/task`.

**Ngoài phạm vi:**
- Đổi cài đặt trên Vercel, GitHub, Google Cloud (người dùng tự làm; tài liệu ghi checklist).
- `src/core/app.ts` (`preview → production`, dự phòng chặt nhất) và `src/core/ops/vercel-build-plan.mts` (không migrate khi không phải production): giữ, vì `vercel deploy` từ máy vẫn tạo được Preview.
- File nhiệm vụ cũ trong `docs/tasks/`, sheet nhiệm vụ.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] AC1 — `vercel.json` chỉ cho deploy tự động nhánh `main`.
- [x] AC2 — `git grep -i preview` ngoài `docs/tasks/` chỉ còn các chỗ nói rõ Preview đã tắt / phòng vệ cho Preview tạo tay.
- [x] AC3 — `git grep REDIRECT_PROXY` ngoài `docs/tasks/` không còn chỗ đọc biến; Auth.js không dùng proxy kể cả khi biến còn sót trên môi trường (có test).
- [x] AC4 — Tài liệu có checklist dọn phần còn lại trên Vercel và Google Cloud.
- [ ] AC5 — 4 lệnh xanh; PR vào `develop` (PR: chờ PR).
- [ ] AC6 — Sau merge: push nhánh khác `main` không tạo deployment (chờ PR, kiểm sau merge).

**Tài liệu bị ảnh hưởng:** 01 môi trường · 02 Google · 03 DB · 04 kiến trúc · 07 · 08.

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | `"git": { "deploymentEnabled": { "**": false, "main": true } }` | `vercel.json` | tự làm | không (cấu hình; kiểm AC6) |
| P2 | Gỡ `resolveRedirectProxyIssue` và các hàm kèm, tham số của `resolveAuthMode`, dòng log, khối giải thích ở `/login`; `auth.ts` đặt cố định `redirectProxyUrl: ""` | `src/core/env.ts`, `src/core/auth/{auth,session}.ts`, `src/modules/auth/components/{misconfigured-alert,login-auth-panel}.tsx` và test | `google-integrator` | `auth.test.ts`: `redirectProxyUrl` là `""` dù `AUTH_REDIRECT_PROXY_URL` có giá trị |
| P3 | Tài liệu chỉ còn hai môi trường. 08: thay mục 7 bằng checklist tắt Preview (giữ số mục để link mục 8–10 không đổi); mục 10 (Sentry) kiểm ở máy | `docs/01`, `02`, `03`, `04`, `07`, `08`, `.env.example`, `.env.production.example` | tự làm | không |
| P4 | Bỏ bước xem Preview khỏi quy trình | `.github/pull_request_template.md`, `.claude/skills/task/SKILL.md` | tự làm | `grep` biến vị trí trong SKILL.md phải rỗng |

Rủi ro / phụ thuộc:
- Mất chỗ xem thử bản build trên Vercel trước khi merge. Lỗi chỉ xảy ra trên Vercel sẽ lộ ở lần deploy production (build đỏ thì production giữ bản cũ; lỗi lúc chạy thì phải rollback).
- Nhánh cũ chưa có `vercel.json` mới có thể vẫn được deploy (tài liệu Vercel không nói đọc file từ commit nào; chưa kiểm).
- Deployment Preview cũ còn sống với biến development tới khi người dùng xoá.
- Gỡ code mà không đặt `redirectProxyUrl: ""` thì Auth.js vẫn tự đọc `AUTH_REDIRECT_PROXY_URL` từ env (`@auth/core/lib/utils/env.js:39`).
- Worktree chưa có `node_modules`: cần `npm install` trước 4 lệnh.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-16), gồm gỡ code redirect proxy

## 3. Thực hiện + kiểm thử

P2 do phiên chính làm trực tiếp (không giao `google-integrator`).

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `chore(T063): P1` | không (cấu hình) | — | — | — | — |
| P2 | `6499cdc` | `auth.test.ts`: proxy chốt `""` (đỏ trước khi sửa) | ✓ | ✓ | 5611 | ✓ |
| P3, P4 | `510012e` | không | ✓ | ✓ | ✓ | ✓ |

`typecheck` trên worktree mới đỏ (`PageProps` / `LayoutProps`) tới khi `npm run build` sinh kiểu; không do nhiệm vụ này.

## 4. Review code

Reviewer đã chạy: `layer-reviewer`, `typescript-reviewer`, `security-reviewer`.

| # | Mức | File | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `.env.production.example` | còn nửa comment mồ côi về proxy | security, layer |
| R2 | MEDIUM | `docs/08-deploy.md` mục 7 | bước nghi lộ biến Preview thiếu 3 secret cần đổi | security, layer |
| R3 | MEDIUM | `auth.test.ts` | kết quả phụ thuộc thứ tự chạy | typescript |
| R4 | MEDIUM | `session.test.ts` | mất kiểm log của `getViewer` khi misconfigured | typescript |
| R5 | LOW | `auth.test.ts` | env stub không được dọn khi assert đỏ | security, typescript |
| R6 | LOW | `docs/08-deploy.md` | bước kiểm phải dùng nhánh đã có `vercel.json`; câu "vì cùng lý do" mất lý do | security, layer |
| R7 | LOW | `vercel-build*.mts/.mjs`, `docs/03` | comment còn nói "Preview của PR" | layer |

## 5. Fix bug

R1–R7 đã sửa trong `7f9a611`. Sau khi sửa: typecheck / lint / test (5611) / build xanh.

## 6. Review lại

Vòng 1 (ba reviewer trên `510012e..7f9a611`): không có CRITICAL / HIGH / MEDIUM. Một ghi chú LOW ghi ở *Việc để sau*.

## 7. Final

**Tóm tắt:** chỉ còn hai môi trường. `vercel.json` chỉ cho deploy tự động nhánh `main`; code redirect proxy đã gỡ, `auth.ts` chốt `redirectProxyUrl: ""`; tài liệu, file mẫu biến, template PR và skill `/task` bỏ bước xem Preview.

**Tiêu chí nghiệm thu:** AC1–AC4 đạt; AC5 còn mở PR; AC6 chờ sau merge (chưa kiểm cách Vercel đọc `git.deploymentEnabled`).

**Tài liệu đã cập nhật:** 01, 02, 03, 04, 07, 08.

**Pull Request:** điền khi mở PR · merge commit: xem GitHub (không có dòng sheet).

**Sheet nhiệm vụ:** không có dòng.

**Việc để sau:**
- Người dùng làm checklist 08 mục 7 (xoá biến và deployment Preview, redirect URI alias develop).
- Kiểm khi đổi secret: branch Neon `dev` có thể thừa hưởng mật khẩu role của production (chưa kiểm); trùng thì đổi cả hai.
- Tab *Release* của sheet còn nhắc Preview (người dùng quyết định có sửa không).
- Bản sửa tên lỗi Auth.js của T062 chưa được kiểm lại trên bản build (kiểm ở máy theo 08 mục 10).
