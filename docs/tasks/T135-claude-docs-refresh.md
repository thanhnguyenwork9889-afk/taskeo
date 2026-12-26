# T135 · Cập nhật tài liệu .claude, đổi luồng merge vào develop

| | |
|---|---|
| Nhánh | `docs/T135-claude-docs-refresh` |
| Tạo từ | `develop` @ `ea4ae5f` |
| Trạng thái | done |
| Ngày tạo | 2026-12-26 |

Nguồn: không có dòng trong sheet (người dùng yêu cầu trong chat ngày 2026-12-26, sau khi rà tài liệu `.claude`).

## 1. Docs – yêu cầu

**Mục tiêu:** tài liệu hướng dẫn Claude khớp với code và cách làm hiện tại.

**Phạm vi:**
1. `feature-builder`, `layer-reviewer`: ghi dữ liệu qua `useWorkspaceActions()`, không qua `updateWorkspace()`.
2. Luồng merge: nhiệm vụ xanh thì Claude tự merge `--no-ff` và push `develop`; `main` vẫn chỉ qua PR người dùng bấm Merge.
3. `api-builder` và `docs/06-api.md`: bỏ phần Giai đoạn 2 đã xong.
4. Rút gọn `SKILL.md`, tách tình huống lạ ra `references/edge-cases.md`, bỏ phần chép lại ở `docs/07-workflow.md`.
5. `verifier`: thêm `db:check`, yêu cầu Node 24.
6. `layer-reviewer`: so với `origin/develop`.
7. Hook: bắt refspec đại diện trỏ vào `main`, force push và xoá `develop`; test chạy trong `npm test` (và CI).
8. `google-integrator`: thêm Gmail và phần gọi Google trong các module.

**Ngoài phạm vi:**
- Luật chung `~/.claude/rules` (người dùng nói để riêng).

**Tiêu chí nghiệm thu:**
- [x] Không còn agent nào bảo dùng `updateWorkspace()` để ghi dữ liệu.
- [x] SKILL, 07, mẫu nhiệm vụ và mẫu PR mô tả cùng một luồng merge.
- [x] Hook hỏi ở các lệnh đã lọt trước đây, vẫn cho `git push origin develop`.
- [x] Test của hook chạy trong `npm test`.
- [x] Mọi đường dẫn và tên hàm nêu trong `.claude/` có thật.

**Tài liệu bị ảnh hưởng:** 04, 05, 06, 07, 08, README

## 2. Kế hoạch từng phần

Cỡ: chuẩn (tài liệu là chính, có đổi hook bảo vệ nhánh và cấu hình test). Không cần duyệt thêm: người dùng đã duyệt phạm vi trong chat (2026-12-26).

## 3. Thực hiện + kiểm thử

Test hook viết trước: 13 ca mới đỏ trên hook cũ, 49 ca cũ xanh; vá xong 62/62 xanh.

Lần đầu chạy `npm test` song song với lint và typecheck thì 2 ca jsdom đỏ vì hết hạn chờ (141 s); chạy một mình thì xanh. `verifier` giờ chạy test riêng.

## 4. Review code

Reviewer đã chạy: `layer-reviewer`.

| # | Mức | File | Vấn đề |
|---|---|---|---|
| R1 | HIGH | `SKILL.md` bước 7 | Fetch lại rồi merge mà không kiểm nhánh đã chứa `develop` mới |
| R2 | HIGH | `protect-main.mjs` | Chuyển hướng (`2>&1`, `>file`) bị coi là refspec, force push lọt |
| R3 | MEDIUM | `protect-main.mjs` | `--repo` làm mất ca push từ `main` không nêu nhánh |
| R4 | MEDIUM | `protect-main.mjs` | Lệnh nối dòng bằng `\` hay backtick lọt |
| R5 | MEDIUM | `protect-main.mjs` | `HEAD:"main"` lọt |
| R6 | MEDIUM | `protect-main.mjs` | `gh api` xoá / ghi đè `develop`, ghi file vào `main` lọt |
| R7 | MEDIUM | `edge-cases.md` | Biến `W` rỗng ở lần gọi shell sau |
| R8 | LOW | `protect-main.mjs` | Cờ viết tắt, cờ kèm giá trị (`-o x`), chú thích `#` |
| R9 | LOW | mẫu PR, 05, README nhiệm vụ | `auth()` cũ, sơ đồ luồng, chữ thừa, trạng thái lệch |

## 5. Fix bug

R1–R9 đã sửa. Hook: thêm 28 ca test, 23 ca đỏ trước khi sửa, sau đó 90/90 xanh.

## 6. Review lại

Tự kiểm phần sửa, không gọi lại agent: so hook mới với bản gốc trên 56.700 tổ hợp lệnh. Bản mới bắt thêm 315 ca; 22 ca không hỏi nữa đều là `git push -o x main`, trong đó `main` là tên remote (bản cũ báo nhầm). Không còn phát hiện.

## 7. Final

**Tóm tắt:** agent, skill và tài liệu quy trình khớp với code hiện tại; `SKILL.md` từ khoảng 5.400 còn khoảng 1.500 từ; nhiệm vụ xanh thì Claude tự merge và push `develop`, `main` vẫn chỉ qua PR người dùng bấm Merge.

**Tài liệu đã cập nhật:** 04 (module `gmail`, phụ thuộc giữa module), 05, 06 (bỏ Giai đoạn 2, rate limit), 07, 08, README, mẫu nhiệm vụ, mẫu PR.

**Bộ kiểm đủ trước khi merge:** typecheck, lint, db:check, test (6565), build xanh.

**Sheet nhiệm vụ:** không có dòng.

**Còn việc dở:** không.
