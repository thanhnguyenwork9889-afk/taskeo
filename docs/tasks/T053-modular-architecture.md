# T053 · Chuyển sang kiến trúc module

| | |
|---|---|
| Nhánh | `refactor/modular-architecture` |
| Tạo từ | `develop` @ `088d237` |
| Trạng thái | 3-build (Phase 3: xong module workspace, auth, docs, tasks, projects, spaces, calendar, search, dashboard, privacy) |
| Ngày tạo | 2026-12-13 |

Nguồn: không có dòng trong sheet (người dùng đề nghị).

## 1. Docs – yêu cầu

**Mục tiêu:** sắp xếp `src/` thành `app/` → `modules/<nghiệp-vụ>/` → `core/` + `shared/`, không đổi hành vi.

**Ngoài phạm vi:** viết lại logic nghiệp vụ.

**Tiêu chí nghiệm thu:**
- [ ] Module chỉ được import qua `index.ts` (code dùng được ở client) và `server.ts` (chỉ server), ESLint chặn import sâu
- [ ] `core/`, `shared/` không import `modules/`, `app/`
- [ ] typecheck, lint, test, build xanh sau mỗi bước

**Tài liệu bị ảnh hưởng:** 04 kiến trúc; các đường dẫn trong `docs/` và `.claude/agents/`.

## 2. Kế hoạch từng phần

| Phần | Việc |
|---|---|
| Phase 2 | `core/`, `shared/` |
| Phase 3 | Lần lượt: workspace, auth, docs, tasks, projects, spaces, calendar, search, dashboard, privacy, shell |
| Phase 4 | Xoá thư mục cũ, viết lại tài liệu, kiểm tra cuối |

Thêm so với đề bài: module `shell`, `workspace`; chuyển `deleteSpaceWithCalendarEvents` sang `spaces` để tránh vòng tasks ↔ spaces; chuyển `MAX_SPACES`, `MAX_PROJECTS_PER_SPACE`, `TASK_QUERY_PARAM` sang `shared/` ở bước module tương ứng.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-13)

## 3. Thực hiện + kiểm thử

Mốc trước khi sửa: 178 file test, 4886 test xanh.

| Phần | typecheck | lint | test | build |
|---|---|---|---|---|
| Phase 2 | đạt | đạt | 4886 đạt | đạt |
| Phase 3 · workspace | đạt | đạt | 4886 đạt | đạt |
| Phase 3 · auth | đạt | đạt | 4886 đạt | đạt |
| Phase 3 · docs | đạt | đạt | 4886 đạt | đạt |
| Phase 3 · tasks | đạt | đạt | 4886 đạt | đạt |
| Phase 3 · projects | đạt | đạt | 4886 đạt | đạt |
| Phase 3 · spaces | đạt | đạt | 4886 đạt | đạt |
| Phase 3 · calendar | đạt | đạt | 4886 đạt | đạt |
| Phase 3 · search | đạt | đạt | 4886 đạt | đạt |
| Phase 3 · dashboard | đạt | đạt | 4886 đạt | đạt |
| Phase 3 · privacy | đạt | đạt | 4886 đạt | đạt |
