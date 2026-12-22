# T089 · Tải trước dữ liệu workspace ở server qua HydrationBoundary (dòng T107)

| | |
|---|---|
| Nhánh | `perf/T089-workspace-prefetch` |
| Tạo từ | `develop` @ `fdc9a1a` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: sheet nhiệm vụ, dòng **T107** "Prefetch / stream dữ liệu workspace từ server (HydrationBoundary) để static shell có nội dung thật ở chế độ configured".

## 1. Docs – yêu cầu

**Mục tiêu:** Ở chế độ configured, bốn danh sách workspace đi cùng luồng HTML của layout thay vì chờ bốn request `GET /api/*` từ trình duyệt.

**Phạm vi:**
- `prefetchWorkspace()` (`app/(app)/workspace-prefetch.ts`): `connection()` + phiên, đọc bằng cùng hàm DB của bốn route, `dehydrate`.
- `AppShell` nhận `workspaceStatePromise` (tuỳ chọn), `WorkspaceHydration` nạp bằng `HydrationBoundary` trước `WorkspaceGate`.
- Layout truyền promise, không await.

**Ngoài phạm vi:**
- Dữ liệu thật ngay trong static shell prerender: không thể, vì dữ liệu cần phiên (động) nên nằm ở phần stream; demo đọc localStorage nên không prefetch được.

**Tiêu chí nghiệm thu:**
- [x] Có trạng thái tải trước → trang có dữ liệu ngay, không có request nào tới 4 route workspace.
- [x] Thiếu một danh sách → chỉ route đó được tải ở client; trạng thái `null` → tải như trước.
- [x] Demo / chưa đăng nhập / lỗi → `null`, không đọc DB; lỗi chỉ log tên.
- [x] `connection()` đứng ngoài try/catch để prerender vẫn coi phần này là động (build không còn log nhiễu).
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 04

## 2. Kế hoạch từng phần

Cỡ: lớn (đụng layout, phiên và dữ liệu người dùng ở server; không migration, không scope mới)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | prefetchWorkspace + HydrationBoundary | `workspace-prefetch.ts`, `layout.tsx`, `app-shell.tsx` + test, docs 04 | Claude tự làm | 12 test mới |

Duyệt kế hoạch: ☑ không cần duyệt

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `perf(T089): P1` | 12 test mới | xanh | xanh | xanh | xanh |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `workspace-prefetch.ts` | Hiệu quả thực tế (thời gian tới nội dung đầu tiên) chưa đo trên Vercel / Neon thật; có thể chậm hơn cho trang đầu nếu server đọc DB lâu hơn bốn request song song từ trình duyệt | tự review |
| R2 | MEDIUM | `workspace-prefetch.ts` | Chưa chạy bằng trình duyệt thật (đăng nhập Google): kiểm hydration không lệch bằng test jsdom và build, chưa bằng `next dev` + phiên thật | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | cần người dùng so sánh trên production; không đo được ở đây | cùng commit |
| R2 | cần người dùng mở app một lần ở configured | cùng commit |

Kết quả lệnh kiểm tra sau khi sửa: typecheck, lint, test, build xanh.

## 6. Review lại

Vòng 1: sạch.

## 7. Final

**Tóm tắt:** Layout tải trước bốn danh sách ở server và nạp vào TanStack Query bằng HydrationBoundary, nên provider API có dữ liệu ngay lượt render đầu. Chưa kiểm bằng phiên Google thật.

**Pull Request:** điền khi mở PR.
