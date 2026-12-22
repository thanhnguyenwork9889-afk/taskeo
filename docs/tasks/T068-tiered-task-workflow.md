# T068 · Quy trình /task theo cỡ nhiệm vụ

| | |
|---|---|
| Nhánh | `chore/T068-tiered-task-workflow` |
| Tạo từ | `develop` @ `c7ff67b` |
| Trạng thái | done |
| Ngày tạo | 2026-12-21 |

Nguồn: không có dòng trong sheet (người dùng đề nghị trong chat: quy trình agent hiện có quá chậm, cần xử lý nhanh và tối ưu).

## 1. Docs – yêu cầu

**Mục tiêu:** bỏ các bước thừa trong quy trình `/task` và agent mà không nới luật cứng hay luật không chừa việc để sau.

**Phạm vi:**
- Ba cỡ nhiệm vụ (nhỏ / chuẩn / lớn) quyết định ai lập kế hoạch, có chờ duyệt không, ai viết code, reviewer nào chạy.
- `verifier` có chế độ nhanh (typecheck, lint, test) và đủ (thêm build); build chỉ chạy một lần ở phần cuối và ở bước 7 lượt A.
- Review lại (bước 6) chỉ chạy reviewer có file trong diff sửa.
- Cập nhật `.claude/skills/task/SKILL.md`, `.claude/agents/verifier.md`, `docs/07-workflow.md`, `docs/05-agents.md`, `docs/tasks/_template.md`.

**Ngoài phạm vi:**
- Luật cứng của `/task` (không đụng `main`, chỉ vào `develop` qua PR, hỏi trước mỗi lượt push), hook `protect-main`, luật `no-deferred-work`.
- Rule toàn cục trong `~/.claude/rules` (nằm ngoài repo).

**Tiêu chí nghiệm thu:**
- [x] `07-workflow.md` có mục *Cỡ nhiệm vụ* với ba cỡ và điều kiện rõ ràng.
- [x] `SKILL.md` bước 1–6 và lượt A bước 1 khớp bảng cỡ và chế độ `verifier`.
- [x] `verifier.md` mô tả hai chế độ; `05-agents.md` và `_template.md` khớp.
- [x] Không có chỗ nào cho phép bỏ qua luật cứng hay hoãn phát hiện review.
- [x] `SKILL.md` không có dấu đô-la liền chữ số (ghi chú cho người sửa skill).

**Tài liệu bị ảnh hưởng:** 05 agents, 07 workflow, mẫu file nhiệm vụ.

## 2. Kế hoạch từng phần

Cỡ: nhỏ (chỉ đổi `docs/`, `.claude/agents/`, `.claude/skills/`)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Thêm cỡ nhiệm vụ, chế độ verifier, rút gọn bước 2–6 | `SKILL.md`, `verifier.md`, `07-workflow.md`, `05-agents.md`, `_template.md` | Claude tự làm | không (chỉ tài liệu) |

Duyệt kế hoạch: ☑ không cần duyệt (cỡ nhỏ)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build (chỉ phần cuối; phần trước ghi —) |
|---|---|---|---|---|---|---|
| P1 | `chore(T068): P1 tiered task workflow` | không | bỏ (chỉ tài liệu) | bỏ | bỏ | bỏ |

## 4. Review code

Reviewer đã chạy: Claude tự đọc diff (diff chỉ có tài liệu).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `docs/07-workflow.md` bảng cỡ | `.claude/hooks/` và `.claude/settings.json` bị tính là "chỉ tài liệu", nên có thể bỏ `verifier` khi sửa hook | tự review |
| R2 | LOW | `docs/07-workflow.md` bảng cỡ | Dấu gạch đứng trong ô bảng làm vỡ bảng | tự review |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: hook và settings tính là cấu hình ở cả `07-workflow.md` và `SKILL.md` | cùng commit P1 |
| R2 | đã sửa: liệt kê ba thư mục thay vì dùng dấu gạch đứng | cùng commit P1 |

Kết quả lệnh kiểm tra sau khi sửa: không áp dụng (chỉ tài liệu).

## 6. Review lại

Vòng 1: sạch (đọc lại diff hai chỗ sửa).

## 7. Final

**Tóm tắt:** `/task` có ba cỡ. Cỡ nhỏ và chuẩn không còn `planner` và cổng duyệt; chỉ cỡ lớn (vùng nhạy cảm, migration, đổi hướng) giữ cả hai. `verifier` chạy nhanh sau mỗi phần, build một lần ở cuối. Review lại chỉ chạy reviewer liên quan.

**Tiêu chí nghiệm thu:** đã đạt hết (đánh dấu ở mục 1).

**Tài liệu đã cập nhật:** 05, 07, `_template.md`, `SKILL.md`, `verifier.md`.

**Pull Request:** điền khi mở PR

**Sheet nhiệm vụ:** không có dòng

**Còn việc dở:** không (luật `.claude/rules/no-deferred-work.md`).
