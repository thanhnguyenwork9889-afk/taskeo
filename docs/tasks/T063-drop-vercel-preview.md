# T063 · Bỏ hỗ trợ Vercel Preview

| | |
|---|---|
| Nhánh | `chore/T063-drop-vercel-preview` |
| Tạo từ | `develop` @ `7100068` |
| Trạng thái | 3-build |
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
- [ ] AC1 — `vercel.json` chỉ cho deploy tự động nhánh `main`.
- [ ] AC2 — `git grep -i preview` ngoài `docs/tasks/` chỉ còn các chỗ nói rõ Preview đã tắt / phòng vệ cho Preview tạo tay.
- [ ] AC3 — `git grep REDIRECT_PROXY` ngoài `docs/tasks/` không còn chỗ đọc biến; Auth.js không dùng proxy kể cả khi biến còn sót trên môi trường (có test).
- [ ] AC4 — Tài liệu có checklist dọn phần còn lại trên Vercel và Google Cloud.
- [ ] AC5 — 4 lệnh xanh; PR vào `develop`.
- [ ] AC6 — Sau merge: push nhánh khác `main` không tạo deployment (chờ PR).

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

## 4. Review code

## 5. Fix bug

## 6. Review lại

## 7. Final
