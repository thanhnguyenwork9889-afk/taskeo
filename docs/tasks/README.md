# Nhiệm vụ

Quy trình: [07-workflow.md](../07-workflow.md). Mẫu: [_template.md](_template.md). Mã tiếp theo = mã lớn nhất + 1, tính trên bảng này ở `origin/develop` và `develop` **và** tên nhánh `*/T<số>-*` ở máy / trên `origin` (lệnh ở `.claude/skills/task/SKILL.md`, mục *Khởi tạo*). Trạng thái: `1-docs` … `7-final`, `done`. Cột cuối: hash merge hoặc link PR của nhiệm vụ cũ; từ T135 để trống, tìm bằng `git log --merges --grep='T<số>'`.

| Mã | Nhiệm vụ | Nhánh | Trạng thái | PR / merge |
|---|---|---|---|---|
| T000 | [Thiết lập quy trình nhiệm vụ](T000-task-workflow.md) | `chore/T000-task-workflow` | done | `828ef1f` |
| T001 | [Đặt tên Taskeo + ba môi trường](T001-taskeo-environments.md) | `chore/T001-taskeo-environments` | done | `d3f97b9` |
| T002 | [Database Neon + migration đầu tiên](T002-neon-database.md) | `chore/T002-neon-database` | done | `81ccd2d` |
| T003 | [Deploy lên Vercel (production) + bỏ staging](T003-vercel-deploy.md) | `chore/T003-vercel-deploy` | done | `13292dc` |
| T004 | [API + UI CRUD Không gian](T004-spaces-api.md) | `feat/T004-spaces-api` | done | `c028a2e` |
| T005 | [API + UI CRUD Dự án trong Không gian](T005-projects-api.md) | `feat/T005-projects-api` | done | `96108c7` |
| T006 | [API CRUD Công việc](T006-tasks-api.md) | `feat/T006-tasks-api` | done | `891c9af` |
| T007 | [Sửa lỗi prerender `crypto.getRandomValues()`](T007-prerender-crypto.md) | `fix/T007-prerender-crypto` | done | `2a10f08` |
| T008 | [Ghi Activity khi tạo / hoàn thành công việc, tạo dự án](T008-activity-log.md) | `feat/T008-activity-log` | done | `4c62d86` |
| T009 | [Hoàn tất đăng nhập Google: test token + kiểm thử refresh thật](T009-google-auth-verify.md) | `chore/T009-google-auth-verify` | done | `1b9fea9` |
| T010 | [Thêm scope `drive.file` (xin quyền theo từng bước)](T010-drive-scope.md) | `feat/T010-drive-scope` | done | `3234e6c` |
| T011 | [Chặn gắn tài khoản Google thứ hai vào cùng một user](T011-block-second-google-account.md) | `fix/T011-block-second-google-account` | done | `aef0d7a` |
| T012 | [Kết nối Drive lúc đăng nhập + toggle Kết nối / Ngắt kết nối Drive](T012-drive-connect-toggle.md) | `feat/T012-drive-connect-toggle` | done | `ce37dea` |
| T013 | [Tạo thư mục Google Drive khi tạo không gian / dự án](T013-drive-folders.md) | `feat/T013-drive-folders` | done | `6f3752b` |
| T014 | [Thêm bước cập nhật sheet nhiệm vụ vào quy trình /task](T014-task-sheet-step.md) | `docs/T014-task-sheet-step` | done | `b31023c` |
| T015 | [Liệt kê file Drive theo không gian / dự án + Tài liệu gần đây](T015-drive-file-listing.md) | `feat/T015-drive-file-listing` | done | `f964164` |
| T016 | [Hiển thị dung lượng Google Drive ở sidebar](T016-drive-storage-quota.md) | `feat/T016-drive-storage-quota` | done | `bd26a0f` |
| T017 | [Tạo Doc / Sheet / Slide trong thư mục Drive, mở tab mới](T017-drive-create-file.md) | `feat/T017-drive-create-file` | done | `a4b9f71` |
| T018 | [Google Picker: gắn file có sẵn trên Drive vào dự án](T018-drive-picker.md) | `feat/T018-drive-picker` | done | `f970e4b` |
| T019 | [Tiêu đề trang theo loại tài liệu (đóng dòng T36)](T019-docs-type-pages.md) | `feat/T019-docs-type-pages` | done | `6366974` |
| T020 | [Thẻ Lịch làm việc hôm nay lấy từ Google Calendar](T020-calendar-today.md) | `feat/T020-calendar-today` | done | `628e7a1` |
| T021 | [Trang Lịch làm việc: xem theo tuần / tháng từ Google Calendar](T021-calendar-page.md) | `feat/T021-calendar-page` | done | `6dd6117` |
| T022 | [Thẻ Hoạt động lấy số liệu thật từ API](T022-activity-card-api.md) | `feat/T022-activity-card-api` | done | `da6648e` |
| T023 | [Hộp thoại tìm kiếm Ctrl+K (công việc, dự án, không gian, tên file Drive)](T023-search-palette.md) | `feat/T023-search-palette` | done | `1b3806f` |
| T024 | [Hạ tầng test component (vitest project dùng jsdom)](T024-jsdom-component-tests.md) | `test/T024-jsdom-component-tests` | done | `d1abb40` |
| T025 | [Nâng Vitest 3 → 4 (dọn advisory devDependency)](T025-upgrade-vitest.md) | `chore/T025-upgrade-vitest` | done | `5838e56` |
| T026 | [Trạng thái lỗi toàn app + xử lý token Google bị thu hồi](T026-loading-error-token-revoked.md) | `feat/T026-loading-error-token-revoked` | done | `8edbec9` |
| T027 | [Lỗi giải mã token Google phải log rõ (TokenDecryptError)](T027-token-decrypt-error.md) | `fix/T027-token-decrypt-error` | done | `3100e94` |
| T028 | [Gắn file Drive vào công việc (TaskFile)](T028-task-drive-files.md) | `feat/T028-task-drive-files` | done | `c015359` |
| T029 | [Thay store demo bằng TanStack Query (đóng dòng T59)](T029-tanstack-query-store.md) | `feat/T029-tanstack-query-store` | done | `2b82f1c` |
| T030 | [Đẩy hạn chót công việc lên Google Calendar (đóng dòng T39)](T030-calendar-task-deadline.md) | `feat/T030-calendar-task-deadline` | done | `85025a4` |
| T031 | [Sự kiện hạn chót: chống trùng, xoá theo không gian, sửa race](T031-calendar-event-followups.md) | `fix/T031-calendar-event-followups` | done | `7cfd996` |
| T032 | [Hết cảnh báo instant "dropped segment", dời marker connection() về đúng trang (dòng T92)](T032-instant-dropped-segment.md) | `fix/T032-instant-dropped-segment` | done | `14da1f0` |
| T033 | [UI gắn / bỏ gắn file Drive trong drawer công việc (dòng T82)](T033-task-drawer-drive-files.md) | `feat/T033-task-drawer-drive-files` | done | `2451c20` |
| T034 | [Tab Tài liệu ở trang không gian / dự án dùng dữ liệu Drive thật (dòng T81)](T034-space-docs-drive.md) | `feat/T034-space-docs-drive` | done | `4620f77` |
| T035 | [Bỏ gắn file ở không gian / dự án + lối tắt có file gốc bị xoá (dòng T83)](T035-project-file-unlink.md) | `feat/T035-project-file-unlink` | done | `a9cdd6c` |
| T036 | [Đồng bộ thư mục Drive khi đổi tên / xoá không gian, dự án + thư mục trong thùng rác (dòng T84)](T036-drive-folder-sync.md) | `feat/T036-drive-folder-sync` | done | `408dd1e` |
| T037 | [Làm mới danh sách file của Ctrl+K ngay sau khi tạo / gắn / bỏ gắn tài liệu (dòng T87)](T037-refresh-files-after-create.md) | `fix/T037-refresh-files-after-create` | done | `2132088` |
| T038 | [Phân trang `events.list` cho lưới Lịch tuần / tháng (dòng T88)](T038-calendar-events-pagination.md) | `fix/T038-calendar-events-pagination` | done | `dc5a19e` |
| T039 | [`GET /api/activities?from=` để thẻ Hoạt động không sót cảnh báo trần 200 (dòng T90)](T039-activities-from-param.md) | `feat/T039-activities-from-param` | done | `19ecc36` |
| T040 | [Server ghi Activity `task_updated` khi sửa công việc (dòng T102)](T040-task-updated-activity.md) | `feat/T040-task-updated-activity` | done | `48b51ba` |
| T041 | [Kiểm tay Tài liệu liên kết trong drawer công việc ở configured (dòng T108)](T041-drive-task-files-manual-check.md) | `test/T041-drive-task-files-manual-check` | done | `7727346` |
| T042 | [Hạn chờ phía client cho GET danh sách file của công việc (dòng T110)](T042-task-files-fetch-timeout.md) | `fix/T042-task-files-fetch-timeout` | done | `e0cf745`, `e4f7fe8` |
| T043 | [Kiểm tay đồng bộ thư mục Drive ở configured (dòng T111)](T043-drive-folder-sync-manual-check.md) | `test/T043-drive-folder-sync-manual-check` | done | `f3609a8` |
| T044 | [Ghi Activity khi bật / tắt lịch, gắn / bỏ gắn file vào công việc (dòng T112)](T044-task-calendar-files-activity.md) | `feat/T044-task-calendar-files-activity` | done | `2f312a3` |
| T045 | [Tách môi trường Preview / Production trên Vercel (dòng T63)](T045-vercel-preview-env.md) | `chore/T045-vercel-preview-env` | done | `e230232` |
| T046 | [Merge qua Pull Request trên GitHub + Vercel Preview cho mỗi PR (dòng T72)](T046-pr-merge-workflow.md) | `chore/T046-pr-merge-workflow` | done | [PR #5](https://github.com/thanhnguyenwork9889-afk/taskeo/pull/5) (PR vào `main` nhầm base, đã đưa về `develop` bằng PR `main` → `develop`) |
| T047 | [Cất giữ TOKEN_ENCRYPTION_KEY production + quy trình đổi khoá (dòng T74)](T047-token-key-rotation.md) | `feat/T047-token-key-rotation` | done | |
| T048 | [Vá luồng Pull Request của /task (PR nhầm base, biến vị trí trong skill, T1–T7)](T048-pr-flow-hardening.md) | `fix/T048-pr-flow-hardening` | done | |
| T049 | [Migration tự chạy khi deploy production + quy tắc thêm trước, xoá sau (dòng T67)](T049-migrate-deploy-build.md) | `chore/T049-migrate-deploy-build` | done | |
| T050 | [Trang chính sách bảo mật công khai /privacy (dòng T49)](T050-privacy-page.md) | `feat/T050-privacy-page` | done | |
| T051 | [Log lỗi không chứa nội dung người dùng và thông tin tài khoản](T051-sanitize-error-logs.md) | `fix/T051-sanitize-error-logs` | done | |
| T052 | [Trang /privacy: mục log khớp T051](T052-privacy-log-wording.md) | `fix/T052-privacy-log-wording` | done | |
| T053 | [Chống CSRF cho route ghi](T053-csrf-protection.md) | `feat/T053-csrf-protection` | done | |
| T054 | [Chuyển sang kiến trúc module (app / modules / core / shared)](T054-modular-architecture.md) | `refactor/modular-architecture` | done | |
| T055 | [Backup DB (Neon PITR) và thử khôi phục (dòng T69)](T055-neon-backup-restore.md) | `docs/T055-neon-backup-restore` | done | |
| T056 | [Kiểm trước release production đầu tiên (dòng T121)](T056-pre-release-production-checks.md) | `docs/T056-pre-release-production-checks` | done | |
| T057 | [Checklist GitHub và kiểm production (dòng T125)](T057-github-settings-prod-check.md) | `docs/T057-github-settings-prod-check` | done | |
| T058 | [Kiểm tay configured: đăng xuất + Back, Calendar, thẻ Hoạt động, Ctrl+K, tài liệu không gian / dự án (dòng T103 + T105 + T116)](T058-configured-manual-check-round.md) | `test/T058-configured-manual-check-round` | done | |
| T059 | [Số đếm tài liệu Drive thật, thu hồi quyền Google, hộp thoại xoá, file của dự án đã xoá (dòng T117 + T119 + T96 + T95)](T059-drive-counts-revoked-delete.md) | `fix/T059-drive-counts-revoked-delete` | done | |
| T060 | [Xử lý hết các mục "để sau" của T059](T060-t059-followups.md) | `fix/T060-t059-followups` | done | |
| T061 | [Trang điều khoản sử dụng công khai /terms (dòng T49)](T061-terms-page.md) | `feat/T061-terms-page` | done | |
| T062 | [Theo dõi lỗi server và client bằng Sentry (dòng T65)](T062-sentry-error-monitoring.md) | `feat/T062-sentry-error-monitoring` | done | [PR #32](https://github.com/thanhnguyenwork9889-afk/taskeo/pull/32) |
| T063 | [Bỏ hỗ trợ Vercel Preview](T063-drop-vercel-preview.md) | `chore/T063-drop-vercel-preview` | done | |
| T064 | [Ổn định test múi giờ: ghim TZ, mốc tzdata lịch sử (dòng T98)](T064-stable-timezone-tests.md) | `test/T064-stable-timezone-tests` | done | |
| T065 | [Luật không chừa việc để sau, dọn việc dở của T064](T065-no-deferred-work.md) | `docs/T065-no-deferred-work` | done | |
| T066 | [Hạn chờ (timeout) thống nhất (dòng T80)](T066-unified-timeouts.md) | `fix/T066-unified-timeouts` | done | |
| T067 | [Diễn tập đổi TOKEN_ENCRYPTION_KEY trên Neon dev (dòng T122)](T067-token-key-rotation-drill.md) | `chore/T067-token-key-rotation-drill` | done | push thẳng (`43ec558`) |
| T068 | [Quy trình /task theo cỡ nhiệm vụ](T068-tiered-task-workflow.md) | `chore/T068-tiered-task-workflow` | done | |
| T072 | [Ghi quyết định không dùng Prettier (dòng T101)](T072-no-prettier.md) | `docs/T072-no-prettier` | done | |
| T075 | [Sửa nội dung /terms và nhãn link ở chân /login (dòng T131)](T075-terms-wording.md) | `fix/T075-terms-wording` | done | |
| T076 | [Ctrl+K: không báo rỗng khi refetch nền, dọn cache và xếp hạng đúng dấu (dòng T129)](T076-search-refetch.md) | `fix/T076-search-refetch` | done | |
| T077 | [Đổi tên drive-switch / drive-status theo phạm vi Google; gộp helper lỗi Prisma (dòng T99)](T077-google-naming.md) | `refactor/T077-google-naming` | done | |
| T079 | [Dọn các mục LOW của review T033 (gắn file Drive vào công việc) (dòng T109)](T079-task-drawer-lows.md) | `fix/T079-task-drawer-lows` | done | |
| T080 | [Lỗi nhỏ UI: con trỏ Ctrl+K, khối dung lượng Drive (dòng T97)](T080-small-ui-bugs.md) | `fix/T080-small-ui-bugs` | done | |
| T081 | [Dọn các mục LOW của review T048, T053; sửa docs gọi nhầm "Neon main" (dòng T132)](T081-csrf-lows.md) | `fix/T081-csrf-lows` | done | |
| T082 | [Đồng bộ tên file đã gắn khi đổi tên trên Drive (dòng T85)](T082-taskfile-name-sync.md) | `feat/T082-taskfile-name-sync` | done | |
| T083 | [Nhãn "File gốc đã bị xoá" ở danh sách không lọc và file gắn vào công việc (dòng T118)](T083-target-missing-label.md) | `feat/T083-target-missing-label` | done | |
| T084 | [Phân trang danh sách file Drive khi vượt 100 file (dòng T86)](T084-files-pagination.md) | `feat/T084-files-pagination` | done | |
| T085 | [Đưa thư mục Drive khôi phục khỏi thùng rác về lại đúng thư mục cha (dòng T115)](T085-folder-restore-parent.md) | `fix/T085-folder-restore-parent` | done | |
| T086 | [Siết mã hoá token: định dạng v2 có AAD, base64 chặt, script đổi khoá an toàn hơn (dòng T123)](T086-token-crypto-v2.md) | `feat/T086-token-crypto-v2` | done | |
| T087 | [Lịch: mở sự kiện trên Google Calendar, +N bấm được, xem theo ngày (dòng T89)](T087-calendar-interactions.md) | `feat/T087-calendar-interactions` | done | |
| T088 | [Route thống kê công việc cho thẻ Hoạt động, bỏ tải mọi công việc (dòng T91, phần thẻ Hoạt động)](T088-task-stats.md) | `perf/T088-task-stats` | done | |
| T089 | [Tải trước dữ liệu workspace ở server qua HydrationBoundary (dòng T107)](T089-workspace-prefetch.md) | `perf/T089-workspace-prefetch` | done | |
| T090 | [PWA: manifest, icon, cài lên điện thoại (dòng T45)](T090-pwa.md) | `feat/T090-pwa` | done | |
| T091 | [Dọn các mục LOW còn lại của review T011, T034–T039, T041, T044, T049 (dòng T126)](T091-low-cleanup.md) | `chore/T091-low-cleanup` | done | |
| T092 | [Hướng dẫn bắt đầu nhanh cho người dùng mới (dòng T75)](T092-onboarding.md) | `feat/T092-onboarding` | done | |
| T069 | [Docs: thứ tự lỗi của hai route gắn file (dòng T100)](T069-attach-error-order.md) | `docs/T069-attach-error-order` | done | |
| T070 | [Chặn ghi trùng task_done khi hai PATCH đồng thời chuyển sang DONE (dòng T113)](T070-task-done-race.md) | `fix/T070-task-done-race` | done | |
| T071 | [Dọn các mục LOW của review T040 (activity task_updated) (dòng T114)](T071-task-update-lows.md) | `fix/T071-task-update-lows` | done | |
| T073 | [Tiêu đề tab cho các trang còn lại (dòng T93)](T073-page-metadata.md) | `feat/T073-page-metadata` | done | |
| T074 | [Nhãn "Kho lưu trữ" về labels.ts, sidebar sáng đúng khi ?type= sai (dòng T94)](T074-library-label.md) | `refactor/T074-library-label` | done | |
| T078 | [Làm chặt pages-gated.test.ts bằng cây cú pháp (dòng T106)](T078-pages-gated-strict.md) | `test/T078-pages-gated-strict` | done | |
| T093 | [GitHub Actions: kiểm lint, test, build cho mọi PR (dòng T52)](T093-github-actions.md) | `ci/T093-github-actions` | done | |
| T094 | [Thông báo hạn chót trong app (dòng T54)](T094-notifications.md) | `feat/T094-notifications` | done | |
| T095 | [Giấy phép MIT, hướng dẫn tự host, chuẩn bị mở mã nguồn (dòng T56)](T095-license-selfhost.md) | `docs/T095-license-selfhost` | done | |
| T096 | [Gmail: số thư chưa đọc và nút mở Gmail (dòng T55)](T096-gmail-unread.md) | `feat/T096-gmail-unread` | done | |
| T097 | [Sentry: source map, giảm SDK trình duyệt, nêu vị trí suy từ IP ở /privacy (dòng T130)](T097-sentry-sourcemaps.md) | `chore/T097-sentry-sourcemaps` | done | |
| T098 | [Dockerfile và docker-compose (app + Postgres) sau Traefik (dòng T50)](T098-docker.md) | `chore/T098-docker` | done | |
| T099 | [CI/CD deploy lên VPS bằng image Docker (dòng T51)](T099-deploy-vps.md) | `ci/T099-deploy-vps` | done | |
| T100 | [Backup Postgres định kỳ trong Docker (dòng T53)](T100-db-backup.md) | `chore/T100-db-backup` | done | |
| T129 | [Kiểm tay sau release (dòng T128)](T129-release-manual-check.md) | `docs/T129-release-manual-check` | done | |
| T130 | [Kiểm thử luồng chính (dòng T48)](T130-main-flow-checklist.md) | `docs/T130-main-flow-checklist` | done | |
| T131 | [Chạy các test case còn lại (tab Test case)](T131-test-case-run.md) | `test/T131-test-case-run` | done | |
| T132 | [Bỏ bốn chỗ vướng khi dùng hằng ngày](T132-daily-friction.md) | `feat/T132-daily-friction` | done | |
| T133 | [Chưa có không gian thì không hiện form tạo mới](T133-create-needs-space.md) | `fix/T133-create-needs-space` | done | |
| T134 | [Dọn code: thư mục route, comment, export thừa, hiệu năng](T134-project-cleanup.md) | `refactor/T134-project-cleanup` | done | |
| T135 | [Cập nhật tài liệu .claude, đổi luồng merge vào develop](T135-claude-docs-refresh.md) | `docs/T135-claude-docs-refresh` | done | |

## Việc chờ làm (backlog)

> Mục *Hiện trạng* và *Danh sách* (B1–B10) là ghi chép cũ, không còn cập nhật; việc đang theo dõi nằm ở sheet nhiệm vụ. Mục *Việc cần người dùng tự làm* vẫn còn hiệu lực.

Chưa có mã, nhánh hay file. Khi bắt đầu, chạy `/task new <mô tả>` để cấp mã theo bảng trên; thứ tự dưới đây là thứ tự đề xuất. Cập nhật lần cuối: 2026-11-23, theo code ở `develop` @ `2f46b34`.

### Hiện trạng (2026-11-23)

- Giai đoạn 1 đã có khung: Auth.js + Google, adapter Prisma, mã hoá token, `proxy.ts`, ba chế độ chạy. Chưa chạy thử với Google thật và chưa có migration (`prisma/` chỉ có `schema.prisma`).
- Dữ liệu vẫn là chế độ demo: `src/modules/workspace/store/workspace-store.ts` lưu localStorage; mọi trang vẽ hoàn toàn ở trình duyệt.
- Drive (giai đoạn 3) và Calendar (giai đoạn 4) mới là chữ chú thích và dữ liệu mẫu trong giao diện.
- typecheck xanh, 22/22 test (chỉ `domain/`: dates, task-filters, workspace-actions).

### Danh sách

| # | Việc | Loại | Agent chính | Phụ thuộc | Nguồn |
|---|---|---|---|---|---|
| B1 | Migration Prisma đầu tiên + kiểm thử đăng nhập Google thật ở chế độ `configured` (lưu token đã mã hoá, refresh) | chore | `google-integrator` | cần `.env.local`, Postgres | [03](../03-database.md), [02](../02-google-cloud.md) |
| B2 | Hàm truy vấn `src/server/` + API route `spaces` / `projects` / `tasks` (Prisma + Zod, kiểm tra `task.spaceId` khớp `project.spaceId`, mọi route gọi `auth()`) | feat | `api-builder` | B1 | [06](../06-api.md) |
| B3 | Thay store demo bằng TanStack Query giữ nguyên `useWorkspace()` / `updateWorkspace()`; giữ chế độ demo chạy được; đổi `instantInsights.validationLevel` về `"warning"` | feat | `api-builder` | B2 | [06](../06-api.md), `src/app/(app)/layout.tsx` |
| B4 | Ghi `Activity` cho mỗi thay đổi công việc và hiển thị thật ở card Hoạt động | feat | `api-builder` + `feature-builder` | B2 | [03](../03-database.md) |
| B5 | Drive: xin thêm scope `drive.file`, tạo thư mục cho không gian / dự án khi tạo mới | feat | `google-integrator` | B2 | `create-dialog.tsx`, `space-detail.tsx` |
| B6 | Drive: Google Picker thay hộp thoại dán liên kết, route trả access token ngắn hạn; mở file thật; tạo Doc/Sheet/Slide trong thư mục không gian | feat | `google-integrator` + `feature-builder` | B5 | `attach-drive-dialog.tsx`, `docs-view.tsx`, `file-row.tsx`, `task-drawer.tsx` |
| B7 | Calendar: scope `calendar.readonly`, route `/api/calendar/today`, thay `SAMPLE_EVENTS` ở Tổng quan và trang Lịch | feat | `google-integrator` | B1 | `today-calendar.tsx`, `calendar-view.tsx` |
| B8 | Calendar (tuỳ chọn): scope `calendar.events`, tạo sự kiện từ công việc | feat | `google-integrator` | B7 | `task-drawer.tsx` |
| B9 | CI: chạy typecheck / lint / test / build trên GitHub Actions cho PR vào `develop` và `main` | ci | tự làm | — | T000 · ngoài phạm vi |
| B10 | Test ngoài `domain/`: test tích hợp cho API route (B2) và e2e cho luồng tạo / hoàn thành công việc | test | `api-builder` / `feature-builder` | B2 | quy tắc test 80% |

### Việc cần người dùng tự làm (không phải nhiệm vụ code)

- Quyết định với nhánh local `master` (đang ở `b4e7a34`, lệch `origin/main`): xoá hay đồng bộ.
- Nhánh `feat/app-shell-scaffold` ở local đi trước remote 1 commit (`0d93f3a`, đã có trong `develop`): push hoặc bỏ.
- Trước giai đoạn 3–4: đối chiếu phân loại scope trên Google Cloud Console ([02](../02-google-cloud.md)).
