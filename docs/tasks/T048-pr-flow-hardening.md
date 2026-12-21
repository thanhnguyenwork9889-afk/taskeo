# T048 · Vá luồng Pull Request của /task (PR nhầm base, biến vị trí trong skill, T1–T7)

| | |
|---|---|
| Nhánh | `fix/T048-pr-flow-hardening` |
| Tạo từ | `origin/develop` @ `d66cfa9` |
| Trạng thái | done |
| Ngày tạo | 2026-12-10 |

Nguồn: không có dòng trong sheet (việc để sau của T046 — dòng T72; người dùng gõ `/task new` ngay sau đề xuất của Claude, 2026-12-10).

## 1. Docs – yêu cầu

**Mục tiêu:** vá các lỗ hổng của luồng Pull Request mà T046 để lại, nhất là những lỗi lộ ra khi chạy thật lần đầu (PR #5 / #6, 2026-12-10).

Hiện trạng đã kiểm:
- **PR nhầm base:** GitHub mặc định chọn base `main`. Link compare `…/compare/develop...<nhánh>?expand=1` vẫn mở PR vào `main`: hai PR #5 và #6 của T046 vào `main` (kéo theo T034–T045). Lượt B chỉ báo "chưa merge"; Claude phải mở trang PR mới biết.
- **`$0` trong skill bị thay mất:** khi chạy `/task <tham số>`, trình nạp skill thay `$0` bằng tham số đầu (ví dụ `/task new` hiện `awk '/^worktree /{w=substr(new,10)} new==b{print w}'`). Ba lệnh awk ở lượt B bước 1, 4, 5 (`B`, `W`, `MAIN`) vì thế sai khi Claude đọc skill. File trên đĩa vẫn đúng, nên kiểm bằng cách chạy lệnh trích từ file không bắt được lỗi này. Git 2.47 ở máy có `git for-each-ref --format='%(worktreepath)'`, thay được hai awk đầu mà không cần `$0`.
- **T1–T7** (T046 mục 6, review lại vòng 2): T1 (MEDIUM) lượt B bước 1 báo nhầm "force push" khi nhánh ở máy đi trước `origin/<nhánh>`; T2 squash + nhánh GitHub còn + chưa có link → mở PR lại; T3 push tay không `-u`; T4 đường squash chưa nói bỏ bước 3; T5 ghi chú đường dẫn bị trích dẫn chỉ có cho `W`; T6 `branch -d` thiếu `-C "$MAIN"`; T7 giữ nguyên (đã đúng hướng an toàn).
- **Comment đầu `.claude/hooks/protect-main.mjs`** còn mô tả luồng cũ ("Chỉ merge develop → main khi người dùng cho phép").

**Phạm vi:**
- `.claude/skills/task/SKILL.md`:
  - Lượt A bước 7: URL compare có sẵn base. Dạng `…/compare/develop...<nhánh>?expand=1` đã ghi base nhưng vẫn ra `main` ở PR #5, nên phải tìm hiểu nguyên nhân (planner kiểm tài liệu GitHub; nghi PR #5 được tạo từ banner "Compare & pull request" chứ không từ link). Nhắc người dùng kiểm ô base; khi người dùng dán link PR, Claude kiểm base trước khi ghi link (trang PR công khai, hoặc `gh pr view`).
  - Lượt B bước 2: khi `TIP` không có trong `origin/develop`, kiểm thêm `git merge-base --is-ancestor "$TIP" origin/main` → báo "PR merge nhầm vào `main`" kèm hướng xử lý (người dùng merge `main` vào `develop` qua PR, hoặc revert), không gọi là "chưa merge".
  - Bỏ `$0` khỏi mọi lệnh trong skill: `B` và `W` dùng `git for-each-ref --format='%(worktreepath)' refs/heads/<nhánh>`; `MAIN` dùng lệnh không có `$0` (ví dụ `git worktree list --porcelain | head -1 | cut -c10-`). Rà cả `$1`, `$2`, `$ARGUMENTS` và các biến shell khác có thể bị trình nạp skill thay.
  - T1–T6 như hiện trạng; T7 không đổi.
- `docs/07-workflow.md` mục *Pull Request*: nhắc kiểm base khi tạo PR, ghi ca PR nhầm `main`, và cách đã xử lý lần này (merge `main` vào `develop`).
- `.claude/hooks/protect-main.mjs`: chỉ sửa comment đầu file, không đổi logic; chạy lại `protect-main.test.mjs`.
- Ghi chú cho người viết skill (trong SKILL.md hoặc 07): không dùng `$0` / `$1`… trong khối lệnh của skill.

**Ngoài phạm vi:**
- Cài `gh`, đổi cài đặt repo GitHub (người dùng tự làm theo checklist 07).
- Đổi logic hook `protect-main.mjs`.
- Sửa lịch sử `main` / `develop` (PR #5 / #6 giữ nguyên).
- T047 (đổi khoá token).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] `grep -nE '\$[0-9]|\$ARGUMENTS' .claude/skills/task/SKILL.md` chỉ còn `$ARGUMENTS` ở mục *Tham số* (chỗ cố ý dùng); không còn `$0` trong lệnh awk. — kiểm lại ở bước 7: chỉ dòng 21 (`$ARGUMENTS`).
- [x] Lệnh `B`, `W`, `MAIN` mới chạy đúng ở máy: `W` = thư mục repo chính khi nó mở `develop`; `B` của nhánh không mở ở đâu = rỗng; `MAIN` = `C:/Users/nguye/Documents/code/workspace`. Ghi lệnh + kết quả ở mục 3. — bước 7: `B` của `feat/T047-…` (không mở) rỗng; `B` của nhánh T048 (đang mở ở repo chính) = `C:/Users/nguye/Documents/code/workspace`; `MAIN` = `C:/Users/nguye/Documents/code/workspace`; `W` rỗng vì `develop` hiện không mở ở đâu — ca "`develop` đang mở" kiểm qua cùng cơ chế (`for-each-ref` của nhánh đang mở ra đúng đường dẫn), xem P1.
- [x] Lượt B bước 2 có ca "đã vào `main`": chạy thử với đỉnh nhánh T046 (`d363a3d`) so với `origin/main` ra "đã vào main". — `d363a3d` là tổ tiên của `origin/main` (P3, kiểm lại ở bước 7). Nay `develop` đã gộp `main` nên lượt B của T046 sẽ dừng ở phép kiểm `develop` trước — đúng thứ tự.
- [x] Lượt A bước 7 nói rõ cách bảo đảm base `develop` và kiểm base khi nhận link PR; 07 có ghi chú tương ứng. — P5, P7; R1 tách Kiểm base / Ghi link.
- [x] T1–T6 sửa; mỗi cái một dòng ở mục 3 hoặc mục 5. — P1–P4 (mục 3).
- [x] Comment đầu `protect-main.mjs` mô tả đúng luồng PR; `node .claude/hooks/protect-main.test.mjs` xanh; 4 lệnh (typecheck, lint, test, build) xanh. — P8 (41/41); 4 lệnh xanh ở bước 7 (xem mục 7).

**Tài liệu bị ảnh hưởng:** `.claude/skills/task/SKILL.md` · 07 quy trình · comment `protect-main.mjs` · không đổi 01/02/03/04/06.

## 2. Kế hoạch từng phần

Lập bởi `planner` (2026-12-10). Chỉ sửa skill / docs / comment hook: mọi phần do Claude chính tự làm, `verifier` ở P10. Đã chạy thử ở máy (thư mục repo chính đang mở nhánh T048):
- `git for-each-ref --format='%(worktreepath)' refs/heads/develop` ra rỗng (không thư mục nào mở `develop`); với `refs/heads/main` ra rỗng; với nhánh T048 ra `C:/Users/nguye/Documents/code/workspace`.
- `git worktree list --porcelain | head -1 | cut -c10-` ra `C:/Users/nguye/Documents/code/workspace`.
- Vòng `while read -r c p1 rest` tìm merge commit: đỉnh `d363a3d` ra `d66cfa9` (PR #6), đỉnh `ab339b5` ra `c7dba6f` (PR #5).
- `git merge-base --is-ancestor d363a3d origin/main` thành công (T046 đã vào `main`).

| Phần | Việc | File | Agent | Cách kiểm |
|---|---|---|---|---|
| P1 | Lượt B bước 1, 4, 5: `B`, `W` bằng `%(worktreepath)`, `MAIN` bằng `head -1 \| cut -c10-`; một câu chung cho đường dẫn bị trích dẫn (T5) | SKILL.md | tự làm | không còn awk ở bước 1 / 4 / 5; chạy lệnh ở máy, ghi kết quả mục 3 |
| P2 | Lượt B bước 3: vòng `while read` thay awk; đường squash / rebase bỏ bước 3 (T4) | SKILL.md | tự làm | đỉnh `d363a3d` → `d66cfa9`, `ab339b5` → `c7dba6f` |
| P3 | Lượt B bước 2: ca "đã vào `main`" (sau ca `develop`); T2 (so cây trước khi về lượt A bước 7), T3 (`U` rỗng mà `R` có → như đã push, gợi ý `git branch -u`) | SKILL.md | tự làm | `is-ancestor d363a3d origin/main` = 0; thứ tự develop trước main |
| P4 | T1 (bước 1: bốn ca của `R` — rỗng / bằng, ff, máy đi trước, phân kỳ), T6 (`-C "$MAIN"` cho `branch -d`) | SKILL.md | tự làm | grep `rev-list --count`, `branch -d` |
| P5 | Lượt A bước 7–8: chỉ mở PR từ link (không banner "Compare & pull request"), xác nhận `base: develop`; nhận link PR → kiểm base (có `gh`: `gh pr view --json baseRefName`; không: trang PR qua trình duyệt tích hợp; không được thì hỏi); base sai → nhắc *Edit* đổi base | SKILL.md | tự làm | grep `base` ở bước 7, 8 |
| P6 | Ghi chú cho người viết skill, viết **bằng chữ** (không có ký hiệu đô-la + chữ số, vì chính ghi chú cũng bị thay) | SKILL.md | tự làm | `grep -nE '\$[0-9]' SKILL.md` rỗng |
| P7 | 07 mục *Pull Request*: kiểm base khi tạo PR và khi dán link; ca PR nhầm `main` và cách xử lý lần này; ghi chú về biến vị trí trong skill (có ví dụ ký hiệu — 07 không bị thay) | docs/07-workflow.md | tự làm | grep `nhầm`, `base` |
| P8 | Comment đầu hook (không đổi logic) | .claude/hooks/protect-main.mjs | tự làm | diff chỉ dòng comment; hook test xanh |
| P9 | Kiểm "nạp skill thật": (a) grep `\$[0-9]`, `$ARGUMENTS`, `${CLAUDE_` trong SKILL.md chỉ còn `$ARGUMENTS` ở mục *Tham số*; (b) gõ `/task status zzz` sau khi commit, xem nội dung skill đã nạp: `zzz` chỉ ở chỗ `$ARGUMENTS`, các lệnh `%(worktreepath)` và `while read -r c p1 rest` còn nguyên | SKILL.md | tự làm (+ người dùng gõ lệnh ở bước b) | như cột việc |
| P10 | 4 lệnh | — | `verifier` | xanh |

Thứ tự: P1 → P6 (cùng file, mỗi phần một commit) → P7 → P8 → P9 → P10.

Lệnh thay thế (không có biến vị trí):
```bash
B=$(git for-each-ref --format='%(worktreepath)' "refs/heads/<nhánh>")
W=$(git for-each-ref --format='%(worktreepath)' refs/heads/develop)
MAIN=$(git worktree list --porcelain | head -1 | cut -c10-)
M=$(git rev-list --merges --parents "$TIP"..origin/develop | while read -r c p1 rest; do
  case " $rest " in *" $TIP "*) echo "$c"; break;; esac
done)
```

PR nhầm base — nguyên nhân khả dĩ: người dùng bấm banner "Compare & pull request" trên trang repo (luôn lấy nhánh mặc định `main` làm base), hoặc đổi ô base. Không còn dấu vết để xác minh. `git ls-remote origin refs/pull/<N>/head` chỉ cho head, không cho base.

Rủi ro:
- Trình nạp skill còn có thể thay `$ARGUMENTS[N]`, `${CLAUDE_SKILL_DIR}`, `${CLAUDE_SESSION_ID}`; P9 grep cả các mẫu này.
- P9 (b) chỉ làm được sau commit (skill đọc từ cây làm việc) — cần người dùng gõ `/task status zzz`, hoặc làm ở lượt A.
- `MAIN` bằng `cut` sai khi đường dẫn bị trích dẫn — quy tắc T5 bắt.
- Kiểm base qua trang PR cần trình duyệt tích hợp (repo có thể riêng tư) — không được thì hỏi; lượt B ca `origin/main` là lưới an toàn sau cùng.
- Ca `main` ở bước 2 phải sau ca `develop`, nếu không mọi nhánh sau một lần release đều bị báo "nhầm main".

Duyệt kế hoạch: ☐ chờ · ☒ người dùng đã duyệt (2026-12-10, trong chat: "Duyệt, làm P1") · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Việc đã làm và kiểm thêm | Kết quả kiểm |
|---|---|---|---|
| P1 | `cc28285` | B, W bằng `git for-each-ref --format='%(worktreepath)'`, MAIN bằng `git worktree list --porcelain \| head -1 \| cut -c10-`; bỏ hai awk có biến vị trí; ghi chú chung đường dẫn bị trích dẫn cho B / W / MAIN (T5), bỏ câu riêng của W. Chạy ở máy: nhánh T048 → `C:/Users/nguye/Documents/code/workspace`, `main` → rỗng, `develop` → rỗng (không thư mục nào mở), MAIN → `C:/Users/nguye/Documents/code/workspace`. Biến vị trí còn lại: chỉ dòng tìm merge commit (P2 sửa) | chỉ docs, 4 lệnh ở P10 |
| P2 | `6f626d2` | lượt B bước 3 dùng `git rev-list --merges --parents … \| while read -r c p1 rest` thay awk; đường squash / rebase ghi "bỏ bước 3, hash người dùng xác nhận là merge commit" (T4). Chạy khối lệnh trích từ SKILL.md: đỉnh `d363a3d` → subject PR #6, `ab339b5` → PR #5, `c95606f` (T045, merge ở máy) → `merge: T045 …` (không phải PR → quy trình dừng hỏi, đúng). `grep -nE '\$[0-9]' SKILL.md` → rỗng | chỉ docs, 4 lệnh ở P10 |
| P3 | `7dc0b01` | lượt B bước 2: ca "đã vào `main`" xét sau `develop` (báo "PR merge nhầm vào `main`", hai hướng: PR `main` → `develop` hoặc revert, Claude không đụng `main`); so cây đưa lên đầu để dùng chung; T3 (`U` rỗng mà `R` có → coi như đã push, gợi ý `git branch -u`); T2 (nhánh còn trên GitHub, chưa có link → so cây trước, rồi hỏi đã tạo / đóng PR chưa mới về lượt A bước 7). Chạy thử: `d363a3d` → develop có, main có, so cây "đã có trong develop" (bước 2 dừng ở develop, đúng thứ tự); đỉnh T048 → develop không, main không, so cây không, `U` và `R` rỗng → về lượt A bước 4 (đúng: chưa push). `grep -nE '\$[0-9]'` rỗng | chỉ docs, 4 lệnh ở P10 |
| P4 | `1aeb4a7` | T1: lượt B bước 1 tách bốn ca của `R` (rỗng / bằng → bước 2; ff lên `R`; máy đi trước → liệt kê commit chưa push, hỏi push hoặc `-D` khi đã merge; phân kỳ → mới báo force push). T6: `branch -d` ở bước 5 đều chạy `git -C "$MAIN"` (ca `B` rỗng và ca `B` = `MAIN`). Chạy thử phân loại: `TIP=HEAD~2, R=HEAD` → ff; `TIP=HEAD, R=HEAD~3` → máy đi trước 3; `R=HEAD` → bằng; `TIP=HEAD, R=feat/T047…` → phân kỳ. Không còn ký hiệu đô-la + chữ số | chỉ docs, 4 lệnh ở P10 |
| P5 | `ca80650` | lượt A bước 7 (không `gh`): chỉ mở PR từ link compare, không dùng banner "Compare & pull request" / *New pull request* (lấy `main` làm base), xác nhận `base: develop ← compare: <nhánh>` trước khi bấm Create. Bước 8 mở đầu bằng **Kiểm base**: `gh pr view --json baseRefName,state` / trang PR qua trình duyệt tích hợp / hỏi người dùng; base sai và PR còn mở → nhắc *Edit* đổi base; đã merge vào `main` → sang lượt B ca "đã vào `main`". Kiểm: grep `base: develop ← compare` = 1, `Kiểm base` = 1; không còn ký hiệu đô-la + chữ số | chỉ docs, 4 lệnh ở P10 |
| P6 | `dfdacc5` | mục mới *Ghi chú cho người sửa skill này* (trước *Báo cáo cuối mỗi lượt*), viết bằng chữ: trình nạp thay dấu đô-la liền chữ số và liền ARGUMENTS; trong lệnh dùng `for-each-ref --format`, `head` / `cut`, `while read`; ví dụ ký hiệu để ở 07; cách kiểm bằng grep. Kiểm: `grep -nE '\$[0-9]' SKILL.md` rỗng; `$ARGUMENTS` / `${CLAUDE_` chỉ còn dòng 21 (mục *Tham số*) | chỉ docs, 4 lệnh ở P10 |
| P7 | `1781939` | 07 mục *Pull Request*: đoạn *Không có `gh`* dặn mở đúng link, không dùng banner / *New pull request*, kiểm `base: develop ← compare`; đoạn mới *Kiểm base khi nhận link PR*; đoạn mới *PR merge nhầm vào `main`* (sự cố PR #5 / #6, thứ tự kiểm develop trước main, hai hướng xử lý, cách đã làm `d66cfa9`); đoạn *Biến vị trí trong skill* có ví dụ ký hiệu và ba lệnh thay thế. Kiểm: grep `nhầm`, `Kiểm base`, `base: develop ← compare` có | chỉ docs, 4 lệnh ở P10 |
| P8 | `a8e017b` | comment đầu `protect-main.mjs`: `main` chỉ nhận code qua PR release, người dùng bấm Merge; `gh pr merge` / `gh api …/merge` bị hỏi lại (khớp `ghReason`); hook không bắt ghi vào `develop` → branch protection. Không đổi logic (diff 2+ / 1−, chỉ comment) | `node .claude/hooks/protect-main.test.mjs` → all 41 passed |
| P9 | — | kiểm skill đã nạp thật: người dùng gõ `/task status zzz` (2026-12-10) trên nhánh T048. Trong bản đã nạp: `zzz` chỉ xuất hiện ở dòng mục *Tham số* ("Đọc status zzz:" — chỗ đặt ARGUMENTS); các lệnh còn nguyên văn: `git for-each-ref --format='%(worktreepath)' "refs/heads/<nhánh>"`, `… refs/heads/develop`, `git worktree list --porcelain \| head -1 \| cut -c10-`, `while read -r c p1 rest`, `case " $rest " in *" $TIP "*`, `"$R..$TIP"`. Không còn chỗ nào bị thay. Lệnh `status` in bảng, nhánh `fix/T048-pr-flow-hardening`, `git status --short` sạch | chỉ docs/skill, không chạy 4 lệnh |
| P10 | — | `verifier` trên nhánh T048 (sau P9) | typecheck ✅ · lint ✅ · test ✅ 167 file / 4531 test · build ✅ (Next.js 16.4.6) |

## 4. Review code

Reviewer đã chạy: `layer-reviewer` (tài liệu, quy ước repo), `code-reviewer` (logic lệnh shell trong SKILL.md, có chạy thử trên repo). Không có `typescript-reviewer` hay `security-reviewer` vì diff không có file `.ts`/`.tsx` và không đụng auth, token hay API. Không có CRITICAL hoặc HIGH.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `.claude/skills/task/SKILL.md` ~129–130 (lượt A bước 8) | Câu "PR đã merge rồi → bỏ qua bước này" mơ hồ, có thể bị đọc là bỏ cả phần Kiểm base. Nếu PR đã merge vào `main`, ca "sang lượt B" sẽ không bao giờ chạy. Phần kiểm base cũng không nói rõ chỉ chạy khi đã có link. Cách sửa: tách 8a (kiểm base, chạy khi có link) và 8b (ghi link, bỏ nếu đã merge). | code-reviewer |
| R2 | MEDIUM | `.claude/skills/task/SKILL.md` ~160 (lượt B bước 2, ca `U` rỗng và `R` rỗng) | Ca này kết luận "chưa từng push" mà không so cây. Kịch bản lỗi: push tay không có `-u`, PR squash, GitHub tự xoá nhánh. Khi đó skill hỏi push lại nhánh đã có trong `develop`. Cách sửa: chạy so cây đầu mục "Còn lại", trước mọi ca dựa trên `U`/`G`. | code-reviewer |
| R3 | MEDIUM | `docs/07-workflow.md`:109 | Đoạn squash vẫn ghi "báo chưa merge", trái với SKILL (giờ so cây trước). Đoạn này cũng thiếu ca T1 "máy đi trước" và ca T3 (`U` rỗng, `R` có). | layer-reviewer |
| R4 | MEDIUM | `docs/07-workflow.md`:135 | Đường "merge nhầm vào main" bảo kiểm env production, còn SKILL chỉ nói kiểm migration. Hai chỗ phải thống nhất. | layer-reviewer |
| R5 | MEDIUM | `docs/tasks/T048-pr-flow-hardening.md` mục 1 | Tiêu chí nghiệm thu chưa đánh dấu. Việc này thuộc bước 7 (lượt A bước 2), không sửa ở bước 5. | layer-reviewer |
| R6 | LOW | `.claude/skills/task/SKILL.md` ~153 (ghi chú trước bước 2) | Ghi chú "đường dẫn bắt đầu bằng dấu nháy kép" gán cho cả `B`, `W` và `MAIN`. Thực tế `for-each-ref %(worktreepath)` trả đường dẫn thô, chỉ `MAIN` (lấy từ porcelain) có thể bị quote. | code-reviewer |
| R7 | LOW | `.claude/skills/task/SKILL.md` bước 1 và bước 4 (`B`, `W`) | Worktree bị xoá tay (prunable) vẫn trả đường dẫn, nên `git -C` lỗi "cannot change to" và có thể bị hiểu nhầm. Cách sửa: chạy `git worktree prune` đầu bước 1, hoặc ghi cách xử lý lỗi này. | code-reviewer |
| R8 | LOW | `.claude/skills/task/SKILL.md` ~137–148 (bước 1, ca `R` rỗng) | Nhánh đã bị GitHub xoá mà máy còn commit chưa push thì vẫn an toàn (bước 3 dừng), nhưng thông báo không nêu lý do. Cách sửa: gợi ý `git log --oneline origin/develop..<nhánh>`. | code-reviewer |
| R9 | LOW | `.claude/skills/task/SKILL.md` ~152 (ca "Đã vào `main`") | Ca này không phân biệt merge nhầm với `develop` bị reset sau release (hiếm). Cách sửa: kiểm subject của merge commit trên `main`, không khớp thì hỏi. | code-reviewer |
| R10 | LOW | `.claude/skills/task/SKILL.md`:147 | "hỏi push như lượt A bước 8" nên trỏ tới bước 5/6, nơi có lời hỏi push. | layer-reviewer, code-reviewer |
| R11 | LOW | `.claude/skills/task/SKILL.md`:164 | "bỏ bước 3" bị chôn ở cuối dòng, nên tách thành gạch đầu dòng riêng. | layer-reviewer |
| R12 | LOW | `docs/tasks/T048-pr-flow-hardening.md` mục 3 | Bảng lệch cột: chữ dài nằm ở cột "Test thêm", kết quả P10 nằm sai cột. | layer-reviewer |
| R13 | LOW | tiêu đề T048, dòng README T048 | Có ký tự `$0`. Vô hại trong file docs nhưng trái tinh thần ghi chú sửa skill; nên đổi thành chữ. | layer-reviewer |
| R14 | LOW | `docs/tasks/README.md` dòng T046 | Link PR #5 không có ghi chú là PR này đã vào `main`. | layer-reviewer |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: lượt A bước 8 chia hai phần. **Kiểm base** luôn làm khi có link, kể cả khi PR đã merge. **Ghi link** chỉ khi base là `develop` và PR còn mở. "PR đã merge vào `develop` → bỏ phần ghi link (phần kiểm base vẫn làm)". | xem dưới |
| R2 | đã sửa: lượt B bước 2, mục "Còn lại" chạy **so cây trước**. Khớp thì sang đường squash, không xét upstream. Không khớp mới xét `U`/`G`. Ca T2 bỏ bước so cây trùng. | xem dưới |
| R3 | đã sửa: 07, đoạn *Merge commit, không squash / rebase* mô tả so cây trước, bỏ chữ "báo chưa merge", nêu các ca upstream. Thêm đoạn *Máy đi trước GitHub* (T1). Ca T3 (push tay không `-u`) nằm trong đoạn squash. | xem dưới |
| R4 | đã sửa: SKILL và 07 cùng nói kiểm `prisma/migrations` như Release bước 4, và người dùng đối chiếu biến môi trường production trên Vercel nếu có biến mới. | xem dưới |
| R5 | để bước 7: đánh dấu tiêu chí nghiệm thu ở lượt A bước 2. | — |
| R6 | đã sửa: ghi chú nêu rõ `B`/`W` (từ `for-each-ref`) là đường dẫn thô. Chỉ `MAIN` (từ porcelain) có thể bị trích dẫn. | xem dưới |
| R7 | đã sửa: lượt B bước 1 chạy `git worktree prune` sau `fetch`. Thêm dòng: `git -C` báo "cannot change to" thì prune rồi tra lại, đừng hiểu là có thay đổi chưa commit. | xem dưới |
| R8 | để sau (LOW, ca hiếm, vẫn an toàn vì bước 3 dừng). Ca `U` rỗng và `R` rỗng đã có gợi ý `git log --oneline origin/develop..<nhánh>`, nhưng ca `G` = `[gone]` chưa có. | — |
| R9 | để sau (LOW, ca hiếm: `develop` bị reset sau release). | — |
| R10 | đã sửa: "hỏi push như lượt A bước 5, rồi `git push`". | xem dưới |
| R11 | đã sửa: đường squash thành danh sách riêng, "**Bỏ bước 3**" là một dòng. | xem dưới |
| R12 | đã sửa: bảng mục 3 còn 4 cột (Phần, Commit, Việc đã làm và kiểm thêm, Kết quả kiểm). Kết quả P10 nằm đúng cột. | xem dưới |
| R13 | đã sửa: tiêu đề T048 và dòng README dùng chữ "biến vị trí trong skill". Ký hiệu trong thân mục 1 giữ nguyên vì nó mô tả lỗi. | xem dưới |
| R14 | để sau: dòng T046 thuộc nhiệm vụ khác. Ghi chú PR vào `main` đã có ở sheet và ở 07, đoạn *PR merge nhầm vào `main`*. | — |

Commit sửa: `107d53d fix(T048): address review findings` (SKILL.md, 07, file nhiệm vụ, README).

Kết quả kiểm sau khi sửa (chỉ docs/skill, không đổi code nên không chạy lại 4 lệnh, P10 vẫn đúng):
- `grep -nE '\$[0-9]' .claude/skills/task/SKILL.md` → rỗng. Dòng *Tham số* (dòng 21) chỉ còn ARGUMENTS.
- `node .claude/hooks/protect-main.test.mjs` → all 41 passed.
- Chạy thử lượt B bước 1–2 trên nhánh T048 (chưa push):
  - `B` = `C:/Users/nguye/Documents/code/workspace`, `R` rỗng.
  - Không ở `develop`, không ở `main`, so cây không khớp, `U` rỗng → ca "lượt A bước 4". Đúng.
- So cây với `TIP` = `origin/develop~1` → in "đã có trong develop". Đường squash nhận đúng.

Vòng 2 (sau review lại vòng 1; người dùng chọn sửa R15–R17, LOW R18–R21 để sau):

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R15 | đã sửa: đường squash có lệnh tìm commit squash. Lệnh lấy các commit trên `develop` sau điểm rẽ nhánh có `(T<số>)` trong message (`git log --fixed-strings --grep`). Đúng một dòng thì đưa người dùng xác nhận, không có hoặc nhiều dòng thì hỏi hash. Số PR đọc từ `(#N)`, không có thì lấy từ link ở mục 7 hoặc hỏi. | xem dưới |
| R16 | đã sửa: so cây khớp mà người dùng phủ nhận đã squash thì xét upstream như ca không khớp. | xem dưới |
| R17 | đã sửa: bỏ `git worktree prune` ở bước 1. Khi `git -C` báo "cannot change to" (bước 1, 4, 5), hỏi người dùng thư mục đã bị xoá thật chưa. Đã xoá thì chỉ chạy `git -C "$MAIN" worktree remove "<thư mục>"` cho đúng worktree đó. Chưa xoá (ổ chưa gắn) thì dừng. Ghi rõ không dùng `prune`. | xem dưới |

Kiểm sau vòng 2:
- `grep -nE '\$[0-9]'` trên SKILL.md rỗng. SKILL.md chỉ còn nhắc `worktree prune` để cấm.
- Lệnh tìm squash: tạo commit giả lập bằng `git commit-tree` (không gắn nhánh nào), message `fix(T999): giả lập squash (#99)`, cha là `origin/develop`. Lệnh trả đúng một dòng `b074102 fix(T999): giả lập squash (#99)`.
- Với T046 (`TIP` = `d363a3d`), lệnh trả merge commit `d66cfa9` vì body của nó chứa tiêu đề PR `chore(T046): …`. Ca này không đi đường squash (bước 2 đã thấy `TIP` ở `develop`). Ở đường squash thì nhiều dòng sẽ dẫn đến hỏi người dùng.

Vòng 3 (sau review lại vòng 2; người dùng chọn sửa R23, R24; không mở vòng review thứ 3, tự kiểm bằng chạy thử; LOW R25–R28 để sau):

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R23 | đã sửa: `MAIN=$(git worktree list --porcelain \| head -1 \| cut -c10-)` gán ở lượt B bước 1, cạnh `B`. Bước 5 chỉ trỏ về bước 1. Thêm câu: mỗi lần gọi Bash là một shell mới, lệnh nào dùng `TIP`/`B`/`MAIN`/`W` thì gán lại biến đó trong cùng lệnh (gồm cả R26). Nếu chính `MAIN` không truy cập được thì dừng lượt B. | xem dưới |
| R24 | đã sửa: `worktree remove` báo "locked" thì báo người dùng, không tự thêm `-f`. Chỉ khi họ đồng ý mới `worktree unlock` rồi `remove`. "Chưa xoá → dừng" đổi thành "dừng lượt B … rồi chạy lại `/task continue`". | xem dưới |

Kiểm sau vòng 3:
- `grep -nE '\$[0-9]'` trên SKILL.md rỗng. `MAIN=` chỉ còn một chỗ, ở bước 1.
- Ở repo thật, `MAIN` = `C:/Users/nguye/Documents/code/workspace`.
- Chạy thử trong repo tạm ở scratchpad (đã xoá sau khi chạy):
  - Tạo hai worktree, khoá một cái, rồi xoá tay cả hai thư mục.
  - `git -C` vào thư mục đã mất báo "cannot change to".
  - `worktree remove` với worktree không khoá: rc 0.
  - Với worktree đã khoá: rc 128, báo "cannot remove a locked working tree".
  - `unlock` rồi `remove`: rc 0. `worktree list` còn lại đúng repo chính.

## 6. Review lại

Vòng 1 (2026-12-10), diff `b93ff37..107d53d`. Reviewer: `layer-reviewer` và `code-reviewer` (lệnh shell trong SKILL.md).

Cả hai xác nhận R1–R4, R6, R7, R10–R13 đã sửa đúng. `grep -nE '\$[0-9]'` trên SKILL.md rỗng. **Không có CRITICAL hoặc HIGH.** Phát hiện mới:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R15 | MEDIUM | `.claude/skills/task/SKILL.md` đường squash | Vào đường squash vì so cây khớp thì không rõ hash commit squash và số PR (bước 6 cần) lấy từ đâu, vì bước 3 đã bỏ. Đề xuất: tìm trên `origin/develop` theo subject `(#N)` hoặc tiêu đề PR. Có đúng một ứng viên thì nhờ người dùng xác nhận, không thì hỏi hash. | cả hai |
| R16 | MEDIUM | `.claude/skills/task/SKILL.md` lượt B bước 2, "Còn lại" | So cây khớp nhưng người dùng phủ nhận đã squash (ví dụ cherry-pick, nội dung trùng): luồng không chỉ đi đâu tiếp. Đề xuất: quay lại xét upstream như ca không khớp. | code-reviewer |
| R17 | MEDIUM | `.claude/skills/task/SKILL.md` lượt B bước 1 | `git worktree prune` không `--expire` bỏ đăng ký mọi worktree có thư mục không truy cập được lúc đó, kể cả worktree trên ổ ngoài hoặc ổ mạng chưa gắn (worktree đã `lock` thì không bị bỏ). Đề xuất: chỉ prune khi `git -C` báo "cannot change to", hoặc chỉ khi worktree của nhánh này là `prunable`. Ghi rõ đây là lệnh ghi metadata. | code-reviewer |
| R18 | LOW | `.claude/skills/task/SKILL.md` lượt B bước 2 | "Đường squash" đứng cùng cấp với các ca "xét lần lượt", nên dễ bị đọc là ca thứ ba. Nên tách thành mục riêng. | layer-reviewer |
| R19 | LOW | `.claude/skills/task/SKILL.md` lượt A bước 8 | Không nói kiểm lại base sau khi người dùng đổi base. Thiếu ca PR đã merge vào base khác `develop` và khác `main` (hỏi người dùng). | layer-reviewer |
| R20 | LOW | `.claude/skills/task/SKILL.md` lượt B bước 4, lệnh so cây | Nếu `git -C "$W" status` lỗi thì đầu ra rỗng, bị hiểu là "sạch" (chỉ làm lỗi lộ ra ở `merge`). `merge-tree --write-tree` ghi object vào kho và `2>/dev/null` nuốt lỗi. Cả hai đều vô hại. | code-reviewer |
| R21 | LOW | `docs/07-workflow.md` | Chưa nói kiểm base vẫn chạy khi PR đã merge, và đường squash hỏi hash. | layer-reviewer |
| R22 | LOW | `docs/tasks/T048-pr-flow-hardening.md` mục 5 | Thiếu hash commit sửa. Đã ghi bên dưới: `107d53d`. | layer-reviewer |

Commit sửa ở bước 5: `107d53d`.

Kết luận vòng 1: sạch theo quy tắc bước 6 (không còn CRITICAL hoặc HIGH), nên *Trạng thái* = `7-final`. R15–R17 là MEDIUM nhỏ trong phạm vi, chờ người dùng quyết sửa trước bước 7 hay để sau.

Vòng 2 (2026-12-10), diff `dd9f65a..aa7844b`. Reviewer: `layer-reviewer` và `code-reviewer`. `code-reviewer` chạy thử `worktree remove` trong một repo tạm.

Cả hai xác nhận R15, R16, R17 đi đúng hướng. `grep -nE '\$[0-9]'` trên SKILL.md rỗng. `prune` chỉ còn ở câu cấm và ở `fetch --prune`. `git worktree remove` với thư mục đã mất chạy được (exit 0), không cần `--force`. **Không có CRITICAL hoặc HIGH.** Phát hiện mới:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R23 | MEDIUM | `.claude/skills/task/SKILL.md`:150 (dùng), :193 (định nghĩa) | Câu xử lý "cannot change to" dùng `"$MAIN"` ở bước 1 và 4, nhưng `MAIN` đến bước 5 mới được gán. Mỗi lần gọi Bash là một shell mới, nên lệnh thành `git -C ""`. Lỗi này do lần sửa R17 sinh ra. Đề xuất: gán `MAIN` ở bước 1 cạnh `B`, và nhắc gán lại trong cùng lệnh. | cả hai |
| R24 | MEDIUM | `.claude/skills/task/SKILL.md`:150 | Worktree đã `lock` thì `worktree remove` từ chối ("cannot remove a locked working tree"). Câu hiện tại không nói phải làm gì. Đề xuất: báo người dùng. Chỉ khi họ đồng ý mới `git worktree unlock` rồi `remove`. Không tự thêm `-f`. "Chưa xoá → dừng" nên ghi rõ là dừng lượt B. | cả hai |
| R25 | LOW | `docs/07-workflow.md`:109 | Chưa có R16 (người dùng phủ nhận squash thì xét upstream) và R15 (lấy hash và số PR bằng `git log --grep`). | layer-reviewer |
| R26 | LOW | `.claude/skills/task/SKILL.md`:168–171 | Nếu lệnh tìm squash chạy trong shell không còn `TIP` thì `merge-base` rỗng, dải thành `HEAD..origin/develop`, kết quả sai mà không báo. Vẫn có bước người dùng xác nhận hash. Nên nhắc gán lại `TIP` trong cùng lệnh. | code-reviewer |
| R27 | LOW | `.claude/skills/task/SKILL.md`:157–160 | So cây khớp, người dùng phủ nhận, `U` và `R` cùng rỗng: skill về lượt A bước 4 với danh sách commit có thể rỗng. Nên nói rõ "nội dung đã có trong develop" và hỏi đóng nhiệm vụ hay không. | code-reviewer |
| R28 | LOW | `.claude/skills/task/SKILL.md`:167–173 | Hai gạch đầu dòng của đường squash cùng dẫn tới một lệnh, gộp lại được. Không phải lỗi. | layer-reviewer |

Kết luận vòng 2: không còn CRITICAL hoặc HIGH, đã hết 2 vòng theo bước 6, nên *Trạng thái* = `7-final`. R23 là lỗi thật do sửa R17 sinh ra, sửa nhỏ. R24 nhỏ. Chờ người dùng quyết có sửa trước bước 7 không.

## 7. Final

**Tóm tắt:** vá luồng Pull Request của `/task` sau sự cố PR #5 / #6 của T046 vào `main`.
- `SKILL.md` lượt A: chỉ mở PR từ link compare (không banner / *New pull request*), xác nhận `base: develop ← compare`; bước 8 tách **Kiểm base** (luôn làm khi có link) và **Ghi link** (chỉ khi base `develop` và PR còn mở).
- `SKILL.md` lượt B: bỏ mọi biến vị trí (trình nạp skill thay chúng) — `B`/`W` bằng `for-each-ref --format='%(worktreepath)'`, `MAIN` bằng `worktree list --porcelain | head -1 | cut -c10-` (gán ở bước 1), merge commit bằng vòng `while read`; bước 1 tách bốn ca của `origin/<nhánh>` (máy đi trước ≠ force push); bước 2 kiểm `develop` → `main` (báo "PR merge nhầm vào `main`", hai hướng) → so cây trước upstream; đường squash tìm commit theo `(T<số>)`; worktree mất / bị khoá xử lý có hỏi, không `prune`.
- Mục mới *Ghi chú cho người sửa skill này*; `docs/07-workflow.md` mục *Pull Request* khớp skill; comment đầu `protect-main.mjs` đúng luồng PR (không đổi logic).
- Review 2 vòng + một lượt sửa nhỏ (R1–R4, R6, R7, R10–R13, R15–R17, R23, R24 đã sửa).

**Tiêu chí nghiệm thu:** 6/6 đạt (đánh dấu ở mục 1). Không có tiêu chí "chờ PR".

**Kiểm cuối:** verifier — typecheck ✅ · lint ✅ · test ✅ 167 file / 4531 test · build ✅ (Next.js 16.4.6), HEAD `b2c9d72` · hook test 41/41 · grep biến vị trí trên SKILL.md chỉ còn `$ARGUMENTS` ở mục *Tham số*.

**Tài liệu đã cập nhật:** `.claude/skills/task/SKILL.md` · `docs/07-workflow.md` (mục *Pull Request*) · comment đầu `.claude/hooks/protect-main.mjs`. Không đổi 01/02/03/04/06.

**Pull Request:** điền khi mở PR · merge commit: ghi ở báo cáo lượt B (không có dòng sheet)

**Sheet nhiệm vụ:** không có dòng.

**Việc để sau:**
- LOW R8, R9, R14, R18–R22, R25, R27, R28 (mục 4, 6): thông báo ca hiếm, 07 chưa ghi R15/R16 và kiểm base khi PR đã merge, kiểm lại base sau khi đổi, tách "Đường squash" khỏi danh sách "xét lần lượt", dòng T046 trong README.
- Cài `gh` + làm checklist GitHub ở 07 (người dùng).
- T047 phải gộp `develop` mới (có T048) trước bước 7.

> Các mục LOW còn lại ở trên (R8, R9, R14, R18–R22, R25, R27, R28) đã được xử lý ở T081.
