# T046 · Merge qua Pull Request trên GitHub + Vercel Preview cho mỗi PR

| | |
|---|---|
| Nhánh | `chore/T046-pr-merge-workflow` |
| Tạo từ | `develop` @ `1f2b917` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Đổi mã: trước là T045 (nhánh `chore/T045-pr-merge-workflow`), đổi ngày 2026-12-10 vì mã T044 trùng với một nhiệm vụ khác đã merge vào develop (`2f312a3`, dòng sheet T112), nên ba nhiệm vụ T044–T046 của đợt này lùi một số (T044→T045, T045→T046, T046→T047). Commit cũ vẫn mang mã T045.

Nguồn: sheet nhiệm vụ, dòng **T72** "Chuyển sang merge qua Pull Request trên GitHub + Vercel Preview cho mỗi PR" (phụ thuộc T08, T62; ghi chú "Xem tab Review code"). Gộp `develop` mới (có T044 của nhiệm vụ khác, T045) vào nhánh ở `0cee02e`.

## 1. Docs – yêu cầu

**Mục tiêu:** đổi quy trình `/task` từ "Claude merge `--no-ff` vào `develop` ở máy" sang **merge qua Pull Request trên GitHub**: Claude hỏi push → push nhánh nhiệm vụ → mở PR vào `develop`; người dùng xem bản Vercel Preview của PR (T045) rồi **tự bấm Merge** (merge commit) trên GitHub; lượt sau Claude xác nhận PR đã merge, kéo `develop` về, xoá nhánh, cập nhật sheet. Release `develop` → `main` cũng qua PR (tab Release mục 21), Claude không bao giờ merge vào `main` ở máy.

Quyết định (người dùng, 2026-12-09, trong chat): người dùng bấm Merge trên GitHub; Claude không chạy `gh pr merge` (hook `protect-main.mjs` đã bắt hỏi lại lệnh này).

Hiện trạng đã kiểm (2026-12-10):
- Máy **chưa cài GitHub CLI** (`gh` không có trong Bash lẫn PowerShell). Không kiểm được cài đặt repo hay branch protection từ máy.
- Chưa có CI (`.github/` không tồn tại; CI là dòng T52). PR chỉ có check deploy của Vercel.
- Bước 7 hiện có commit `docs(T<số>): record merge` thẳng lên `develop` (ngoại lệ duy nhất). Nếu `develop` bật branch protection "bắt buộc qua PR" thì commit + push đó bị chặn.

**Phạm vi:**
- `.claude/skills/task/SKILL.md`:
  - Luật cứng 3–4: merge vào `develop` chỉ qua PR do người dùng bấm Merge (merge commit, tương đương `--no-ff`); push nhánh nhiệm vụ vẫn phải hỏi trước mỗi lần.
  - Bước 7 tách hai lượt. **Lượt A** (trước PR): verifier, tiêu chí, docs, mục 7 (cột README ghi PR thay cho hash), commit `docs(T<số>): final summary` → gộp `develop` mới vào nhánh nếu `develop` đã đi trước (xung đột chỉ ở file của nhiệm vụ / dòng README thì tự giải, khác thì dừng hỏi) → hỏi push → `git push -u origin <nhánh>` → mở PR vào `develop` (`gh pr create` nếu có `gh`; không có thì đưa người dùng URL `https://github.com/<owner>/<repo>/compare/develop...<nhánh>?expand=1` kèm tiêu đề + mô tả soạn sẵn) → ghi link PR vào file nhiệm vụ, commit + push. *(Bước 5 R3: *Trạng thái* = `done` ngay ở commit `final summary`, không có `pr-open`.)* **Lượt B** (`/task continue` sau khi người dùng báo đã merge): `git fetch`, xác nhận commit cuối của nhánh đã nằm trong `origin/develop` (chưa thì dừng, báo), cập nhật `develop` ở máy (bước 5 R1 / vòng 2 S8: không `switch develop`), lấy hash merge commit, xoá nhánh ở máy (`-d`) và hỏi xoá nhánh trên GitHub nếu GitHub chưa tự xoá, cập nhật sheet (ghi "và push" vì đã ở GitHub). **Bỏ** commit `record merge` lên `develop` — hash merge ghi vào sheet; file nhiệm vụ và README giữ link PR.
  - Release: chuẩn bị như cũ, rồi hỏi push `develop` (nếu cần) và mở PR `develop` → `main`; người dùng merge trên GitHub. Không còn `git switch main && git merge`.
  - Khởi tạo: lấy mã mới = lớn nhất trong **cả** `docs/tasks/README.md` của `origin/develop` (sau `git fetch`) **và** tên nhánh ở máy / trên `origin` khớp `*/T<số>-*`, + 1 — để không lặp lại sự cố trùng T044 (hai phiên cấp cùng mã). Thêm vào phạm vi do sự cố 2026-12-10, không có trong dòng sheet.
- `docs/07-workflow.md`: sơ đồ nhánh, bảng 7 bước (bước 7 = PR), mục mới *Pull Request* (ai làm gì, mở PR khi không có `gh`, xem Preview, merge commit, sau merge), *Trạng thái* (`done` khi mở PR), bảng lệnh (`/task release` mở PR), cấp mã tránh trùng.
- `docs/tasks/_template.md`: mục 7 thay "Merge vào develop: commit" bằng "Pull Request: <link> · merge commit: (ghi vào sheet)".
- `docs/tasks/README.md`: tiêu đề cột *Merge vào develop* → ghi được link PR (các dòng cũ giữ hash).
- `.github/pull_request_template.md` (mới): mục tiêu / file nhiệm vụ, cách test, link Preview, checklist rút gọn từ tab Review code (tiêu chí nghiệm thu, 4 lệnh, review, docs, không secret).
- Checklist việc người dùng tự bấm trên GitHub (trong 07): Settings → General → Pull Requests: cho phép *merge commits*, nên tắt squash / rebase để luôn là merge commit, bật *Automatically delete head branches*; Settings → Branches: protection cho `develop` (bắt buộc PR, 0 approval vì làm một mình, cấm force push) — sau khi T046 merge. Cài `gh` + `gh auth login` là tuỳ chọn (Claude không tự cài: tải phần mềm cần người dùng làm).
- `docs/08-deploy.md` mục *Về sau*: dòng T72 trỏ về quy trình mới.

**Ngoài phạm vi:**
- CI GitHub Actions (T52), Dependabot / `npm audit` (T68).
- Tự cài `gh`, đổi cài đặt repo / branch protection trên GitHub (người dùng tự làm theo checklist).
- Sửa hook `protect-main.mjs`: đã bắt hỏi `gh pr merge` và `gh api` ghi nhánh; nếu planner thấy thiếu ca nào cho luồng PR thì nêu, không tự mở rộng.
- Đổi lịch sử các nhiệm vụ đã merge (cột README cũ giữ hash).
- Vercel Preview cho PR: cấu hình ở T045 (08 mục 7); T046 chỉ dẫn người dùng xem link Preview Vercel gắn vào PR.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] SKILL.md và 07 không còn bước nào Claude `git merge` vào `develop` hay `main` ở máy, và không còn commit `record merge` lên `develop` (grep `record merge`, `git switch main` chỉ còn trong ngữ cảnh "không làm"; `merge --no-ff` chỉ còn ở lệnh gộp `origin/develop` **vào nhánh nhiệm vụ** — lượt A bước 4 — và câu lịch sử "các nhiệm vụ trước T046"). Sửa chữ tiêu chí ở bước 5 (R14).
- [x] SKILL.md bước 7 có hai lượt A/B như phạm vi, có nhánh "không có `gh`" (URL compare + nội dung PR soạn sẵn), và trạng thái `done` ghi từ commit `final summary` (bỏ `pr-open` ở bước 5, R3); `_template.md`, README, 07 dùng cùng tên trạng thái.
- [x] Khởi tạo lấy mã theo `origin/develop` + nhánh ở máy và trên `origin`; thử bằng lệnh ở máy hiện tại ra đúng `T048` (T047 đã có nhánh `feat/T047-token-key-rotation`). Ghi lệnh + kết quả ở mục 3.
- [x] `.github/pull_request_template.md` tồn tại, checklist khớp tab Review code (không chép nguyên văn sheet).
- [x] `node .claude/hooks/protect-main.test.mjs` vẫn xanh; 4 lệnh (typecheck, lint, test, build) xanh.
- [ ] Chính T046 được merge theo quy trình mới: Claude push nhánh + mở PR (hoặc đưa URL), người dùng bấm Merge, lượt B chạy đúng (xác nhận merge, kéo `develop`, xoá nhánh, cập nhật sheet). Cần người dùng cho phép push và tự bấm Merge. — **chờ PR** (lượt B đối chiếu)

**Tài liệu bị ảnh hưởng:** 07 quy trình · 08 deploy (*Về sau*) · `docs/tasks/_template.md`, `docs/tasks/README.md` · `.claude/skills/task/SKILL.md` · không đổi 01/02/03/04/06.

## 2. Kế hoạch từng phần

Lập bởi `planner` (2026-12-10). Nhiệm vụ chỉ sửa tài liệu quy trình / skill / template, không có code ứng dụng: mọi phần do Claude chính tự làm, `verifier` chạy 4 lệnh ở P8. Đã chạy thử ở máy: lệnh cấp mã dưới ra `T048`; tìm merge commit theo cha thứ hai đúng với merge T045 (`e230232`, cha thứ hai `c95606f` = đỉnh nhánh).

| Phần | Việc | File | Agent | Cách kiểm |
|---|---|---|---|---|
| P1 | Frontmatter `description` (merge qua PR). Luật cứng 3–4 (chỉ merge vào `develop` qua PR do người dùng bấm Merge, merge commit; mỗi lần push đều hỏi). Khởi tạo bước 3: cấp mã bằng lệnh dưới; ghi chú worktree | `.claude/skills/task/SKILL.md` | tự làm | `merge --no-ff` chỉ còn ngữ cảnh "không làm"; có `for-each-ref` và `10#` |
| P2 | Bước 7 thành **lượt A / lượt B** (luồng dưới); bỏ `record merge`; mẫu ghi chú sheet `đã merge vào develop qua PR #N (<hash>)` | SKILL.md | tự làm | `record merge` → 0 dòng (trừ câu "không còn"); có `is-ancestor`, `remote get-url origin`, `compare/develop...`, `pr-open`; không hardcode owner/repo |
| P3 | `continue` nhận biết lượt B; Release qua PR `develop` → `main` (bỏ `git switch main && git merge`); báo cáo cuối lượt thêm "chờ người dùng merge PR" | SKILL.md | tự làm | `git switch main`, `merge --no-ff develop` → 0; có `compare/main...develop` / `--base main` |
| P4 | `_template.md`: *Trạng thái* thêm `pr-open`; mục 7 `**Pull Request:** <link> · merge commit: (ghi vào sheet)`. README: dòng giải thích đầu bảng (cấp mã, trạng thái), tiêu đề cột *Merge vào develop* → *PR / merge*; dòng cũ giữ hash | `docs/tasks/_template.md`, `docs/tasks/README.md` | tự làm | `pr-open` có ở cả hai; "Merge vào develop" → 0 |
| P5 | 07: sơ đồ nhánh, gạch đầu dòng nhánh, bảng 7 bước (bước 7 = PR), mục mới **Pull Request** (ai làm gì, không có `gh`, xem Preview, merge commit, sau merge, checklist GitHub cho người dùng + chỉ bật protection `develop` sau khi T046 merge, không bật *Require linear history*), trạng thái, mục Sheet (lượt B), bảng Lệnh, cấp mã tránh trùng; ghi kẽ hở `git push origin HEAD:develop` để branch protection chặn | `docs/07-workflow.md` | tự làm | `merge --no-ff`, `record merge`, `git switch main` chỉ còn ngữ cảnh "không làm"; đối chiếu tên bước / trạng thái / lệnh với SKILL.md |
| P6 | PR template: mục tiêu + link file nhiệm vụ, cách test, link Preview, checklist rút gọn (tiêu chí, 4 lệnh, review, docs, không secret, migration đã áp lên Neon `dev`) | `.github/pull_request_template.md` (mới) | tự làm | file tồn tại; khớp ý tab Review code, không chép nguyên văn |
| P7 | 08 *Về sau*: dòng T72 trỏ `07-workflow.md#pull-request` | `docs/08-deploy.md` | tự làm | grep link |
| P8 | Kiểm chéo SKILL ↔ 07 ↔ template ↔ README; chạy lệnh cấp mã (ghi kết quả mục 3); `node .claude/hooks/protect-main.test.mjs`; 4 lệnh | — | tự làm + `verifier` | `pr-open` có ở đủ 4 file; `T048`; hook test + 4 lệnh xanh |
| P9 | Merge chính T046 theo quy trình mới: lượt A (cần người dùng cho push), người dùng bấm Merge, lượt B. Mục 7 file này dùng mẫu mới | `docs/tasks/T046-pr-merge-workflow.md` | tự làm + người dùng | PR có trên GitHub; `is-ancestor` = 0; nhánh đã xoá; sheet T72 = `Xong` |

Thứ tự: P1 → P2 → P3 (cùng file) ∥ P4–P7 → P8 → P9.

**Luồng bước 7 (đưa vào SKILL.md):**
- **Lượt A (trước PR):** (1) verifier, tiêu chí, docs, mục 7 (dòng PR để trống), *Trạng thái* = `pr-open`, commit `docs(T<số>): final summary`. (2) `git fetch origin --prune`; `develop` đã đi trước (`git merge-base --is-ancestor origin/develop HEAD` ≠ 0) → `git merge --no-ff origin/develop` vào nhánh; xung đột chỉ ở file nhiệm vụ / dòng README thì tự giải (giữ cả hai dòng), file khác thì `--abort` và hỏi; có code mới thì verifier lại. (3) Hỏi push một lần cho cả lượt A (hai lần push). (4) `git push -u origin <nhánh>`. (5) Mở PR vào `develop`: có `gh` → `gh pr create --base develop --body-file …`; không có → URL `https://github.com/<owner/repo>/compare/develop...<nhánh>?expand=1` (owner/repo đọc từ `git remote get-url origin`) + tiêu đề / mô tả soạn sẵn từ file nhiệm vụ, xin người dùng dán link PR. Nhắc nếu Preview (08 mục 7) chưa dựng thì xem ở máy. (6) Ghi link PR vào mục 7 + README, *Trạng thái* = `done` (nghĩa "xong khi PR merge" — commit cuối của nhánh là thứ nằm lại trên `develop`), commit `docs(T<số>): PR link`, push. Dừng lượt: chờ người dùng bấm Merge (merge commit).
- **Lượt B (`/task continue` khi nhánh ở máy còn và chưa nằm trong `origin/develop`):** (1) `git fetch origin --prune`; `TIP=$(git rev-parse <nhánh>)`; `origin/<nhánh>` còn mà khác `TIP` → dừng. (2) `git merge-base --is-ancestor "$TIP" origin/develop` ≠ 0 → dừng, báo PR chưa merge hoặc đã squash / rebase. (3) Merge commit = commit trong `git log --merges --format='%H %P' "$TIP"..origin/develop` có cha thứ hai là `TIP`; số PR đọc từ subject `Merge pull request #N`. (4) `git switch develop && git pull --ff-only` (develop đang mở ở worktree khác → `git fetch origin develop:develop`). (5) `git branch -d <nhánh>` (nhánh mở ở worktree → hỏi `git worktree remove`); `git ls-remote --heads origin <nhánh>` còn → hỏi rồi `git push origin --delete`. (6) Sheet: `Xong`, ghi chú `Task T<số> trong code, đã merge vào develop qua PR #N (<hash7>). …`. Không commit gì lên `develop`.
- **Release:** `git fetch`; `git log --oneline origin/main..origin/develop`; verifier trên `develop`; `develop` ở máy có commit chưa push → dừng; hỏi người dùng → `gh pr create --base main --head develop` hoặc URL `compare/main...develop?expand=1`; người dùng bấm Merge. Không checkout `main`.

**Lệnh cấp mã (Git Bash):**
```bash
git fetch origin --prune --quiet
max=$( { git show origin/develop:docs/tasks/README.md; git show develop:docs/tasks/README.md; } 2>/dev/null \
        | grep -oE '^\| T[0-9]{3} \|' | grep -oE '[0-9]{3}';
       git for-each-ref --format='%(refname:short)' refs/heads refs/remotes/origin \
        | grep -oE '/T[0-9]{3}-' | grep -oE '[0-9]{3}' )
max=$(printf '%s\n' $max | sort -n | tail -1)
printf 'T%03d\n' $((10#$max + 1))
```
(`10#` bắt buộc: thiếu nó Bash đọc `047` là hệ 8.)

Quyết định (Claude, theo đề xuất planner): commit cuối của nhánh ghi `done` + link PR, không để `pr-open` nằm lại trên `develop` (nếu không `/task status` sẽ báo mọi nhiệm vụ đã merge là `pr-open`). `pr-open` chỉ tồn tại giữa lần push đầu và commit link PR.

**Đã thay ở bước 5 (R3, 2026-12-10):** bỏ hẳn `pr-open`; *Trạng thái* = `done` từ commit `final summary`, vì người dùng có thể merge trước khi có commit link PR. Các chỗ nhắc `pr-open` trong bảng kế hoạch trên và nhật ký mục 3 (P4, P8) là lịch sử, giữ nguyên.

Hook `protect-main.mjs`: không sửa. `gh pr create --base main`, `git push origin develop` không ghi vào `main`; `gh pr merge`, `gh api …/merge` đã bị bắt hỏi. Kẽ hở `git push origin HEAD:develop` (bỏ qua PR) để branch protection trên GitHub chặn, ghi vào 07.

Rủi ro / phụ thuộc:
- Không có `gh`: thêm một vòng chat (người dùng tự tạo PR từ URL rồi dán link). Merge trước khi dán link → lượt B dựng link từ subject merge commit, chỉ ghi vào sheet.
- T047 đang dở chạy theo SKILL.md của nhánh nó (quy trình cũ) cho tới khi gộp `develop` sau khi T046 merge — phải gộp trước bước 7 của T047; README sẽ xung đột ở tiêu đề cột.
- Bật protection `develop` trước khi T046 merge chặn luồng cũ (push `develop`, `record merge`). *Require linear history* chặn merge commit — không bật. *Require status checks* sau này: Vercel đỏ sẽ chặn Merge.
- PR mở khi checklist Preview (T045) chưa làm: check Vercel đỏ (không bắt buộc), xem ở máy. PR có migration → `npm run db:migrate` lên `dev` trước khi xem Preview.
- Worktree: `git switch develop` / `git branch -d` lỗi khi nhánh đang mở ở worktree khác → lối thay thế ở lượt B.
- Người dùng squash / rebase trên GitHub: hash đổi, `is-ancestor` báo chưa merge → checklist 07 dặn tắt; lượt B gặp thì dừng báo.

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-10, trong chat: "Duyệt, làm P1") · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `a4833ae` | chạy khối lệnh cấp mã trích từ SKILL.md → `T048`; grep `for-each-ref`, `10#` có; `merge --no-ff` còn ở bước 7 / Release (P2, P3 sửa) | — chỉ docs, 4 lệnh chạy ở P8 | — | — | — |
| P2 | `bd5c502` | thử lệnh lượt B trên merge T045: tìm merge commit theo cha thứ hai ra `e230232`, `is-ancestor` đúng, đỉnh T046 báo chưa merge; `remote get-url` + sed ra owner/repo; grep: `record merge` 0, có `is-ancestor` / `remote get-url origin` / `compare/develop...` / `pr-open`, không hardcode owner/repo; `merge --no-ff` còn ở lượt A bước 4 (gộp develop *vào nhánh*) và Release (P3) | — chỉ docs, 4 lệnh ở P8 | — | — | — |
| P3 | `f625c6d` | grep SKILL.md: `git switch main`, `merge --no-ff develop`, `record merge` → 0; có `compare/main...develop` và `--base main`; `merge --no-ff` chỉ còn ở lượt A bước 4 (gộp `origin/develop` vào nhánh nhiệm vụ) | — chỉ docs, 4 lệnh ở P8 | — | — | — |
| P4 | `b5cf83c` | `pr-open` có ở `_template.md` và README; "Merge vào develop" → 0; cột README đổi thành *PR / merge*, khớp tên cột SKILL.md bước 7 lượt A mục 8 | — chỉ docs, 4 lệnh ở P8 | — | — | — |
| P5 | `d82c901` | 07: `record merge`, `git switch main` → 0; `--no-ff` chỉ còn câu lịch sử "các nhiệm vụ trước T046"; có mục *Pull Request* (ai làm gì, không có `gh`, Preview, merge commit, sau merge, checklist GitHub kèm *không* bật *Require linear history*, chỉ bật protection sau khi T046 merge), `pr-open`, cấp mã tránh trùng, bảng Lệnh | — chỉ docs, 4 lệnh ở P8 | — | — | — |
| P6 | `9f27bfa` | `.github/pull_request_template.md` tạo mới; checklist rút từ tab *Review code* (tiêu chí, 4 lệnh, review, tự đọc diff, secret, API auth/userId/Zod, migration, docs, demo/misconfigured), không chép nguyên văn | — chỉ docs, 4 lệnh ở P8 | — | — | — |
| P7 | `4b052c6` | `08-deploy.md` dòng T72 trỏ `07-workflow.md#pull-request` | — chỉ docs, 4 lệnh ở P8 | — | — | — |
| P8 | `ecdabb5` | kiểm chéo: `pr-open` có ở SKILL / 07 / template / README, cột *PR / merge* khớp SKILL ↔ README, anchor `#pull-request` có; sửa thêm `README.md` gốc dòng 07; khối cấp mã trích từ SKILL.md → `T048`; `node .claude/hooks/protect-main.test.mjs` 41/41. Typecheck lần đầu đỏ (`PageProps` / `LayoutProps` không có) vì worktree mới chưa có `.next/types`, chạy lại sau build thì xanh — không do T046 (không đổi `src/`) | — | ✅ | ✅ | ✅ 4531/4531 | ✅ |

## 4. Review code

Reviewer đã chạy (2026-12-10) trên `git diff develop...HEAD`: `layer-reviewer` (luôn luôn) và `code-reviewer` cho các lệnh shell trong SKILL.md (không có file `.ts` / `.tsx` nên không chạy `typescript-reviewer`; không đụng auth / token / API nên không chạy `security-reviewer`). Cả hai đã chạy thử lệnh chỉ-đọc; `layer-reviewer` tái hiện R1 trong repo tạm, `code-reviewer` tái hiện R4, R5, R6. Không có CRITICAL. Tự kiểm: R1 khớp với máy này (`develop` thường mở ở thư mục repo chính, nhiệm vụ làm ở `workspace-wt/`); R3 đúng theo luồng (commit link PR chưa có thì không nằm trong PR).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | HIGH | `SKILL.md:32`, `:140` | Lối thay thế khi `develop` mở ở worktree khác là `git fetch origin develop:develop`, nhưng git từ chối fetch vào nhánh đang checkout ở **bất kỳ** worktree nào; còn `git switch develop` (chạy trước) cũng bị từ chối. Khởi tạo bước 2 và lượt B bước 4 hỏng đúng ca của máy này | layer + code |
| R2 | HIGH | `SKILL.md:24`, `:131` | `continue` mâu thuẫn: `pr-open` → lượt A, nhưng `pr-open` hoặc `done` mà nhánh còn → lượt B. Ca chưa push / chưa có link PR (không có `gh`) có thể chạy nhầm lượt B | layer |
| R3 | HIGH | `SKILL.md:124–126`, `:144` | Người dùng merge **trước khi** Claude ghi link PR (ca không có `gh`): commit `PR link` không nằm trong PR, lượt B cấm sửa file → file nhiệm vụ và README trên `develop` kẹt `pr-open`, không link; `/task status` báo sai | layer |
| R4 | HIGH | `SKILL.md:41` | Khối cấp mã lỗi `10#: invalid integer constant` khi `max` rỗng (repo mới, chưa có dòng / nhánh nào) | code |
| R5 | MEDIUM | `SKILL.md:124` | sed lấy owner/repo sai với `https://user@github.com/…`, `ssh://git@github.com/…`, URL có `/` cuối; dạng `https://user:token@…` làm lộ token ra output | code |
| R6 | MEDIUM | `SKILL.md:133` | "`origin/<nhánh>` còn mà khác TIP" chưa có lệnh; `git rev-parse origin/<nhánh>` khi nhánh đã bị GitHub xoá in `fatal` (rc 128), dễ hiểu nhầm | code |
| R7 | MEDIUM | `SKILL.md:134–139` | Bước 3 tìm merge commit theo "cha thứ hai = TIP" ra rỗng khi người dùng bấm *Update branch* / đẩy thêm commit trên GitHub, hoặc TIP vào `develop` theo đường khác; chưa nói xử lý khi rỗng. Bước 1 "dừng" chưa nói cách xử | layer + code |
| R8 | MEDIUM | `SKILL.md:105–146` | Không có đường cho PR cần sửa (review / Preview lỗi / người dùng yêu cầu) hoặc PR bị đóng không merge: sau lượt A trạng thái đã `done` | layer |
| R9 | MEDIUM | `SKILL.md:134`, `07:105` | Squash / rebase: lượt B "hỏi người dùng" nhưng không nói cách kết thúc (`branch -d` từ chối, sheet thiếu hash) | layer |
| R10 | MEDIUM | `SKILL.md:158–165`, `08:135` | Release không nhắc migration: deploy production chạy ngay khi người dùng bấm Merge PR `develop` → `main`, nên phải áp migration lên Neon `main` **trước** khi bấm | layer |
| R11 | MEDIUM | `SKILL.md:112`, `:126` | Tiêu chí "chờ PR" (chỉ kiểm được trên Preview / sau merge) không bao giờ được đối chiếu lại vì lượt B cấm sửa file nhiệm vụ | layer |
| R12 | LOW | `SKILL.md:137` | `awk '$3==t'` chỉ xét cha thứ hai; octopus merge (GitHub không tạo) thì sót | code |
| R13 | LOW | `SKILL.md:141` | `ls-remote --heads origin <nhánh>` khớp theo đuôi tên, luôn exit 0; `branch -d` khi HEAD đang là nhánh đó thì từ chối | code |
| R14 | LOW | `T046-…md` mục 1 tiêu chí 1 | Tiêu chí "`merge --no-ff` chỉ còn ngữ cảnh không làm" đọc theo nghĩa đen chưa đạt (lượt A bước 4 gộp `origin/develop` vào nhánh nhiệm vụ — đúng ý) | layer |
| R15 | LOW | `07:18` | Ghi hook "chặn"; thực tế hook bắt hỏi (`ask`) và không bắt push / merge vào `develop`. Comment đầu `protect-main.mjs` còn "Chỉ merge develop → main" | layer |
| R16 | LOW | `SKILL.md:162` | Release bước 3 "đã `git pull --ff-only`" mà không nói ở đâu; cũng vướng worktree như R1 | layer |
| R17 | LOW | `07:86` | Ghi cố định `thanhnguyenwork9889-afk/taskeo` trong 07 (skill đọc từ `origin`) | layer |

Tương thích hook: `layer-reviewer` đối chiếu từng lệnh trong skill với `protect-main.mjs` — không lệnh nào bị bắt hỏi sai; `gh pr merge`, `gh api …/merge` bị bắt hỏi đúng như docs.

## 5. Fix bug

Commit trước bước 5: `79ec827`. Mọi sửa trong một commit (`fix(T046): address review findings`, hash ở mục 6).

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: Khởi tạo tạo nhánh bằng `git switch --no-track -c <nhánh> origin/develop` (không `switch develop`); lượt B mục 4 tìm thư mục giữ `develop` bằng `git worktree list --porcelain` → không có thì `git fetch origin develop:develop`, có và sạch thì `git -C <thư mục> pull --ff-only`, có mà bẩn thì báo người dùng. Release bước 3 dùng cùng cách (R16) | bước 5 |
| R2 | đã sửa: `continue` chỉ còn quy tắc "`done` + nhánh ở máy còn → lượt B"; lượt B bước 2 phân loại khi chưa merge: chưa lên `origin` → lượt A bước 5, chưa có link → lượt A bước 7, có PR → hỏi (chờ / sửa / đóng / squash) | bước 5 |
| R3 | đã sửa: *Trạng thái* = `done` ngay ở commit `final summary` (commit đầu có trong PR); commit link PR chỉ làm khi PR còn mở, đã merge thì link vào sheet. Bỏ trạng thái `pr-open` ở SKILL, 07, `_template.md`, README | bước 5 |
| R4 | đã sửa: `$((10#${max:-0} + 1))`; thử trong repo rỗng ra `T001`, repo này ra `T048` | bước 5 |
| R5 | đã sửa: `sed -E 's#^.*github\.com[:/]+##; s#/+$##; s#\.git$##'`, ghi chú không in URL gốc; thử 7 dạng URL (https, không `.git`, scp, `user@`, `user:token@`, `ssh://`, `/` cuối) đều ra `o/r`, không lộ token | bước 5 |
| R6 | đã sửa: `R=$(git rev-parse --verify -q "origin/<nhánh>") \|\| R=`; khác TIP mà TIP là tổ tiên → hỏi rồi `merge --ff-only`; không phải → dừng (force push). Thử với nhánh không tồn tại: `R` rỗng, không in lỗi | bước 5 |
| R7 | đã sửa: fallback `git log --merges --ancestry-path --reverse … \| head -1` + kiểm subject `Merge pull request #N`; rỗng → dừng hỏi. Thử trên T045 cả hai cách ra `e230232` | bước 5 |
| R8 | đã sửa: mục *PR cần sửa* (về `5-fix`, sửa + review lại, chạy lại lượt A, push mới phải hỏi) và *PR bị đóng* (báo, hỏi, không xoá nhánh) trong SKILL và 07 | bước 5 |
| R9 | đã sửa: lượt B bước 2 xác nhận squash / rebase bằng `git cherry origin/develop "$TIP"`, hash squash vào sheet, `branch -D` chỉ khi người dùng đồng ý, nhắc checklist GitHub | bước 5 |
| R10 | đã sửa: Release bước 4 kiểm `git diff --name-only origin/main..origin/develop -- prisma/migrations`, nhắc áp migration lên Neon `main` (08 mục 5) trước khi bấm Merge, ghi vào mô tả PR; 07 thêm đoạn *Release có migration*; báo cáo cuối lượt nêu việc này | bước 5 |
| R11 | đã sửa: lượt A bước 2 đánh dấu "chờ PR"; lượt B bước 6 đối chiếu lại, ghi kết quả / "chưa kiểm" vào ghi chú sheet và báo cáo | bước 5 |
| R12 | đã sửa (rẻ): awk xét mọi cha từ thứ hai trở đi | bước 5 |
| R13 | đã sửa (rẻ): `git ls-remote --exit-code --heads origin "refs/heads/<nhánh>"` (exit 2 = không còn; thử ra 2); lượt B bước 5 nói chuyển thư mục khỏi nhánh trước `branch -d` | bước 5 |
| R14 | đã sửa: chữ tiêu chí 1–2 ở mục 1 (ngoại lệ gộp `origin/develop` vào nhánh; bỏ `pr-open`) | bước 5 |
| R15 | đã sửa: 07 dòng 18 "bắt hỏi lại (không chặn hẳn; không bắt push / merge vào `develop`)". Comment đầu `protect-main.mjs`: để sau (ngoài phạm vi, không sửa hook) | bước 5 |
| R16 | đã sửa cùng R1 | bước 5 |
| R17 | đã sửa: 07 ghi "repo của remote `origin`" thay tên repo cố định | bước 5 |

Sửa thêm ngoài bảng: bảng mục 3 có các dòng P4–P8 bị chèn nhầm vào bảng kế hoạch mục 2 (script chèn tìm nhầm dòng P3 của kế hoạch) — đã chuyển về mục 3, nội dung không đổi.

Thử lệnh sau khi sửa: khối cấp mã trích từ SKILL.md → `T048` (repo rỗng → `T001`); `node .claude/hooks/protect-main.test.mjs` 41/41.

Kết quả 4 lệnh sau khi sửa (`verifier`): typecheck ✅ · lint ✅ · test ✅ 4531/4531 · build ✅.

Vòng 2 (sau review lại vòng 1, commit trước vòng 2: `1cfdaa1`):

| Phát hiện | Xử lý | Commit |
|---|---|---|
| S1 | đã sửa: lượt B bước 2 phân loại bằng upstream — `U=$(git for-each-ref --format='%(upstream)' …)` rỗng = chưa từng push → lượt A bước 4; `G=%(upstream:track)` = `[gone]` = đã push rồi bị GitHub xoá → hỏi người dùng (không hỏi push lại). Thử trong repo tạm (bare remote, `push -u`, xoá nhánh trên remote, `fetch --prune`): `G` = `[gone]`; nhánh chưa push: `U` rỗng. Lưu ý đã bắt được khi thử: gộp hai trường vào một format in ra `" "` chứ không rỗng, nên tách hai biến | vòng 2 |
| S2 | đã sửa: squash xác nhận bằng `git merge-tree --write-tree origin/develop "$TIP"` = cây `origin/develop^{tree}` (git 2.47 ở máy, cần ≥ 2.38); không khớp → hỏi hash squash. Thử: đỉnh T045 khớp, đỉnh T046 không. 07 sửa theo | vòng 2 |
| S3 | đã sửa: fallback thêm `--first-parent --topo-order`; subject phải là `Merge pull request #N from <owner>/<nhánh>` đúng tên nhánh, không khớp → dừng hỏi. Thử: fallback trên T045 ra `e230232` nhưng subject là merge ở máy (`merge: T045 …`) → đúng là sẽ dừng hỏi | vòng 2 |
| S4 | đã sửa: bước 5 tính `B` (thư mục mở nhánh) và `MAIN`; worktree riêng → hỏi rồi `git -C "$MAIN" worktree remove "$B"` + `git -C "$MAIN" branch -d`; nhánh mở ở `MAIN` → `switch develop` nếu không ai giữ develop, không thì hỏi. Thử: `B` = `…/workspace-wt/T046`, `MAIN` = `…/workspace` | vòng 2 |
| S5 | đã sửa: mục 1 Phạm vi, ghi chú dưới kế hoạch mục 2 ("đã thay ở bước 5 R3"), mục 7 (dòng *Pull Request*, sheet "lượt B mục 6"). Nhật ký mục 3 giữ nguyên làm lịch sử | vòng 2 |
| S6 | đã sửa: ff nhánh dùng `git -C "$B" merge --ff-only` hoặc `git fetch origin "<nhánh>:<nhánh>"` khi không thư mục nào mở nhánh | vòng 2 |
| S7 | đã sửa: chưa từng push → về lượt A **bước 4** | vòng 2 |
| S8 | đã sửa: `git -C "$W" merge --ff-only origin/develop` (đã fetch ở bước 1); `W` bắt đầu bằng `"` → báo người dùng | vòng 2 |
| S9 | đã sửa: Khởi tạo bước 2 không fetch nữa, trỏ sang dòng đầu khối bước 3 | vòng 2 |
| S10 | đã sửa: luật cứng 2 và 07:16 ghi "thực tế tạo từ `origin/develop`"; 07:18 viết lại thành câu thường | vòng 2 |
| S11 | để sau: comment đầu `protect-main.mjs` (ngoài phạm vi, không sửa hook) | — |

Thử lệnh sau vòng 2: khối cấp mã → `T048`; test hook 41/41.

Kết quả 4 lệnh sau vòng 2 (`verifier`): typecheck ✅ · lint ✅ · test ✅ 4531/4531 · build ✅.

## 6. Review lại

Vòng 1 (2026-12-10, diff `79ec827..588a7db`, cùng hai reviewer bước 4): `layer-reviewer` xác nhận R1–R14, R16, R17 sửa đúng, R15 sửa một nửa (comment hook để sau); `code-reviewer` xác nhận R1, R4–R6, R12, R13 đúng, R7 đúng một phần. Hook không bắt hỏi thừa lệnh nào. Còn **1 HIGH** → quay lại bước 5 (vòng 2/2).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| S1 | HIGH | `SKILL.md` lượt B bước 2 nhánh 1 | `ls-remote` exit 2 "và chưa có PR" → lượt A bước 5; nhưng GitHub tự xoá nhánh sau merge / squash (checklist 07 bật *Automatically delete head branches*) cũng ra exit 2, không có `gh` thì không kiểm được "chưa có PR" → hỏi push lại nhánh đã merge. Phân biệt bằng upstream: `%(upstream:track)` = `[gone]` (đã push rồi bị xoá) vs rỗng (chưa từng push) | layer (HIGH) + code (MEDIUM) |
| S2 | MEDIUM | lượt B bước 2, squash | `git cherry` so patch từng commit; squash gộp nhiều commit nên gần như luôn ra `+` (đã thử ra `+`). Dùng so cây: `git merge-tree --write-tree origin/develop "$TIP"` bằng cây `origin/develop^{tree}` | code |
| S3 | MEDIUM | lượt B bước 3, fallback | `--reverse` theo ngày, có thể chọn merge của PR khác chứa `TIP`; thêm `--first-parent --topo-order` và kiểm subject chứa `/<nhánh>`, không khớp thì dừng hỏi | code |
| S4 | MEDIUM | lượt B bước 5 | Ca máy này: nhánh đang checkout ở worktree riêng, `develop` ở thư mục repo chính → `branch -d` / `worktree remove` phải chạy từ thư mục khác: `git -C "$W" worktree remove …` rồi `git -C "$W" branch -d …` (hỏi trước) | layer |
| S5 | MEDIUM | file T046 mục 1–2, mục 7 | Phạm vi / kế hoạch còn nói thêm `pr-open`; mục 7 còn "bước 7, mục 8" | layer |
| S6 | LOW | lượt B bước 1 | `merge --ff-only origin/<nhánh>` không nói phải đang ở nhánh đó | layer |
| S7 | LOW | lượt B bước 2 | Lượt A dừng trước push thì về bước 4 (gộp develop + verifier), không phải bước 5 | layer |
| S8 | LOW | lượt B bước 4 | `pull --ff-only` phụ thuộc upstream + fetch lại; dùng `merge --ff-only origin/develop`. Đường dẫn worktree không-ASCII bị git trích dẫn (máy này ASCII) | code |
| S9 | LOW | Khởi tạo bước 2–3 | `git fetch` hai lần liên tiếp | code |
| S10 | LOW | luật cứng 2, 07:16, 07:18 | "tạo từ `develop`" vs `origin/develop`; câu 07:18 hai ngoặc liền nhau | layer |
| S11 | LOW | `protect-main.mjs:2` | comment đầu hook còn luồng cũ — để sau (ngoài phạm vi) | layer |

Vòng 2 (2026-12-10, diff `1cfdaa1..3daf979`, cùng hai reviewer): **không có CRITICAL / HIGH**. `layer-reviewer` xác nhận S1–S10 sửa đúng, tham chiếu chéo khớp, hook không bắt hỏi thừa lệnh mới nào (`git -C "$MAIN" switch develop`, `git -C "$W" merge --ff-only`, `fetch "<nhánh>:<nhánh>"`, `worktree remove`). `code-reviewer` dựng repo tạm trong scratchpad (bare remote + clone + worktree có dấu cách, dấu tiếng Việt) và thử lượt B bước 1, 2, 4, 5: đều đúng (`[gone]` sau khi xoá nhánh trên remote; `merge-tree` xung đột → exit 1, không so; `worktree remove` từ `MAIN` rồi `branch -d` được; squash → `-d` báo not fully merged, khớp ghi chú `-D`). Bước 3 (fallback) chưa dựng ca thử.

Còn lại (không chặn, ghi vào *Việc để sau* mục 7 — vượt 2 vòng sửa nên không sửa tiếp trong nhiệm vụ này):

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| T1 | MEDIUM | `SKILL.md` lượt B bước 1 | Nhánh ở máy **đi trước** `origin/<nhánh>` (commit chưa push, ví dụ `PR link`): rơi vào "dừng, báo force push" — báo sai; cần ca `R` là tổ tiên của `TIP` (bỏ qua hoặc hỏi push), chỉ gọi force push khi phân kỳ. An toàn (chỉ dừng hỏi) | layer |
| T2 | LOW | lượt B bước 2 | Squash đã merge, nhánh GitHub chưa xoá, chưa có link → về lượt A bước 7 (mở PR lại); nên hỏi "PR đã merge / đóng chưa?" hoặc so cây trước | layer |
| T3 | LOW | lượt B bước 2 | `U` rỗng vì người dùng push tay không `-u` → hỏi push lại (hiếm, an toàn) | layer |
| T4 | LOW | lượt B bước 2–3 | Đường squash chưa nói bỏ bước 3 (dùng hash người dùng đưa) | layer |
| T5 | LOW | lượt B bước 1, 4, 5 | Ghi chú đường dẫn bị trích dẫn (`"…`) chỉ có cho `W`, chưa cho `B` / `MAIN` (chỉ xảy ra với tên có ký tự xuống dòng) | layer + code |
| T6 | LOW | lượt B bước 5 | Ca `B` = `MAIN`: `git branch -d` thiếu `-C "$MAIN"` | layer |
| T7 | LOW | lượt B bước 2 | Squash mà `develop` đã sửa tiếp các file đó → so cây không khớp → hỏi hash (đúng hướng an toàn, giữ nguyên) | code |

## 7. Final

**Tóm tắt:** `/task` chuyển từ "Claude merge `--no-ff` vào `develop` ở máy" sang **merge qua Pull Request**: bước 7 chia lượt A (verifier, tiêu chí, mục 7 + *Trạng thái* `done`, gộp `develop` mới vào nhánh, hỏi push, push, mở PR — `gh pr create` hoặc link compare + nội dung soạn sẵn khi không có `gh`, ghi link nếu PR còn mở) và lượt B (xác nhận merge chỉ bằng git: `is-ancestor`, merge commit có cha là đỉnh nhánh, upstream `[gone]`, so cây khi squash; cập nhật `develop` ở thư mục đang giữ nó bằng `merge --ff-only`; xoá nhánh / worktree từ thư mục repo chính; cập nhật sheet). Bỏ commit `record merge` lên `develop`. Release `develop` → `main` qua PR, nhắc áp migration lên Neon `main` trước khi bấm Merge. Cấp mã mới theo README của `origin/develop` + `develop` **và** tên nhánh ở máy / trên `origin` (chống trùng mã như T044). Có đường *PR cần sửa*, *PR bị đóng*, squash / rebase. Thêm `.github/pull_request_template.md`; 07 có mục *Pull Request* và checklist cài đặt GitHub cho người dùng. Review: 17 phát hiện (4 HIGH) → sửa; vòng lại 1 còn 1 HIGH (S1) → sửa; vòng lại 2 sạch.

**Tiêu chí nghiệm thu:** 5/6 đạt (đánh dấu ở mục 1). Tiêu chí 6 (chính T046 đi qua quy trình mới) **chờ PR**: lượt A chạy ở lượt này, lượt B sau khi người dùng bấm Merge.

**Tài liệu đã cập nhật:** `.claude/skills/task/SKILL.md`, `docs/07-workflow.md`, `docs/08-deploy.md` (*Về sau*), `docs/tasks/_template.md`, `docs/tasks/README.md` (cột *PR / merge*), `README.md` gốc (dòng 07), `.github/pull_request_template.md` (mới). Không đổi 01 / 02 / 03 / 04 / 06.

**Kiểm cuối:** `verifier` typecheck ✅ · lint ✅ · test ✅ 4531/4531 · build ✅; `node .claude/hooks/protect-main.test.mjs` 41/41; khối cấp mã → `T048`.

**Pull Request:** [#5](https://github.com/thanhnguyenwork9889-afk/taskeo/pull/5) (vào `develop`, mở 2026-12-10) · merge commit: ghi vào sheet ở bước 7 lượt B

**Sheet nhiệm vụ:** dòng T72 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B mục 6; kết quả nêu trong báo cáo)

**Việc để sau:**
- T1–T7 (mục 6 vòng 2): lượt B báo nhầm "force push" khi nhánh ở máy đi trước `origin/<nhánh>` (MEDIUM, chỉ dừng hỏi); squash mà nhánh GitHub chưa xoá; push tay không `-u`; đường squash bỏ bước 3; ghi chú đường dẫn trích dẫn cho `B` / `MAIN`; `branch -d` thiếu `-C "$MAIN"`.
- Comment đầu `.claude/hooks/protect-main.mjs` còn luồng cũ (R15 / S11).
- Người dùng làm checklist GitHub ở 07 mục *Pull Request*: cho phép merge commit, tắt squash / rebase, tự xoá nhánh; **sau khi T046 merge** mới bật protection cho `develop` / `main` (không bật *Require linear history*).
- Cài GitHub CLI + `gh auth login` (tuỳ chọn) để Claude tự mở PR.
- T047 đang dở: gộp `develop` mới (có T046) vào nhánh trước bước 7 để chạy theo quy trình PR; README sẽ xung đột ở tiêu đề cột.
- CI trên checkout sạch (T52): chạy `next typegen` hoặc build trước typecheck (worktree mới thiếu `.next/types` làm typecheck đỏ — gặp ở P8).
- Lệnh dự phòng tìm merge commit (lượt B bước 3) chưa có ca thử dựng sẵn.
