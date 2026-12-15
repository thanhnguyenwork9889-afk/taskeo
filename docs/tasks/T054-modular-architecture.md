# T054 · Chuyển sang kiến trúc module

| | |
|---|---|
| Nhánh | `refactor/modular-architecture` |
| Tạo từ | `develop` @ `088d237` (đã merge `develop` @ `172e504` vào nhánh) |
| Trạng thái | done (đã merge) |
| Ngày tạo | 2026-12-13 |

Nguồn: không có dòng trong sheet (người dùng đề nghị).

## 1. Docs – yêu cầu

**Mục tiêu:** sắp xếp `src/` thành `app/` → `modules/<nghiệp-vụ>/` → `core/` + `shared/`, không đổi hành vi.

**Ngoài phạm vi:** viết lại logic nghiệp vụ.

**Tiêu chí nghiệm thu:**
- [x] Module chỉ được import qua `index.ts` (code dùng được ở client) và `server.ts` (chỉ server), ESLint chặn import sâu
- [x] `core/`, `shared/` không import `modules/`, `app/`
- [x] typecheck, lint, test, build xanh sau mỗi bước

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
| Phase 3 · shell | đạt | đạt | 4886 đạt | đạt |
| Phase 4 | đạt | đạt | 4886 đạt | đạt |

## Còn lại

- Kiểm tay khi đã đăng nhập: Tổng quan, Công việc (bật / tắt đồng bộ lịch), xoá không gian có công việc đã đồng bộ, Tài liệu (tạo, gắn, bỏ gắn), Lịch, Ctrl+K, hộp thoại tạo mới.
- Review code: đã chạy trên cả nhánh, 4 phát hiện nhỏ, 3 đã sửa, 1 chưa đo (kích thước bundle client của các entry point module).

**Pull Request:** #18 (vào `main`) và #19 (vào `develop`), cả hai đã merge từ nhánh `refactor/modular-architecture`.

Chưa có xác nhận kiểm tay khi đã đăng nhập (danh sách ở trên); làm trên Preview hoặc production.

Ghi chú: nhiệm vụ này làm khi chưa có T053 chống CSRF nên commit trên nhánh ghi `(T053)`; số đúng là **T054** (T053 là `T053-csrf-protection.md`).
