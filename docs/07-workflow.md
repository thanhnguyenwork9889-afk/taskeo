# 07 · Quy trình nhiệm vụ

Mỗi việc (tính năng, sửa lỗi, tài liệu…) là một **nhiệm vụ** có mã `T001`, `T002`…, một nhánh riêng và một file ghi nhận ở `docs/tasks/`. Chạy cả quy trình bằng lệnh `/task` trong Claude Code (skill ở `.claude/skills/task/`).

## Nhánh

```
main / master   bản ổn định. Chỉ nhận PR release từ develop; người dùng bấm Merge.
   ↑ Pull Request develop → main (người dùng merge)
develop         nhánh tích hợp. Nhiệm vụ xong thì vào đây qua Pull Request.
   ↑ Pull Request <nhánh> → develop (người dùng bấm Merge, kiểu merge commit)
<loại>/T001-ten-ngan   mỗi nhiệm vụ một nhánh, tạo từ develop.
```

- Tên nhánh: `<loại>/T<số>-<slug>`, loại theo conventional commits: `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf`, `ci`. Ví dụ `feat/T003-task-api`.
- Luôn tạo nhánh từ `develop` mới nhất (lệnh tạo từ `origin/develop`, nên không cần mở `develop` ở máy). Không commit thẳng lên `develop`, `main`, `master`, và không push thẳng lên chúng (kể cả `git push origin HEAD:develop`).
- Nhiệm vụ xong (bước 7 lượt A) thì Claude push nhánh và mở **Pull Request** vào `develop`; người dùng xem rồi bấm Merge trên GitHub; lượt B Claude kéo `develop` về và xoá nhánh nhiệm vụ (`git branch -d`, và trên GitHub nếu còn). Lịch sử vẫn còn trong `develop` qua merge commit; file ở `docs/tasks/` thì giữ lại. Chi tiết ở mục [Pull Request](#pull-request). Các nhiệm vụ trước T046 merge `--no-ff` ở máy; cột cuối README của chúng ghi hash merge.
- **Không** merge, rebase, push hay commit vào `main` / `master` khi chưa được người dùng cho phép. Hook `.claude/hooks/protect-main.mjs` bắt hỏi lại người dùng trước các lệnh này; nó không chặn hẳn và không bắt push / merge vào `develop`. Sửa hook thì chạy `node .claude/hooks/protect-main.test.mjs`. Hook là lưới an toàn cho Claude trên máy này; bảo vệ thật nằm ở branch protection trên GitHub.
- Push lên GitHub là việc ra ngoài: hỏi người dùng trước **mỗi** lượt push. Claude không push `develop` hay `main` trong luồng PR (chúng chỉ đổi qua nút Merge trên GitHub).

## Bảy bước của một nhiệm vụ

| # | Bước | Ai làm | Ghi vào file nhiệm vụ | Điều kiện qua bước |
|---|---|---|---|---|
| 1 | **Docs** – yêu cầu | Claude (+ người dùng) | Mục tiêu, phạm vi, ngoài phạm vi, tiêu chí nghiệm thu, tài liệu bị ảnh hưởng | Tiêu chí nghiệm thu kiểm tra được |
| 2 | **Kế hoạch từng phần** | `planner` (cỡ lớn); cỡ nhỏ / chuẩn Claude tự lập | Danh sách phần P1…Pn: file, agent, test cần viết | Cỡ lớn: **người dùng duyệt kế hoạch** (bỏ qua bằng `--yes`). Cỡ nhỏ / chuẩn: không chờ duyệt |
| 3 | **Thực hiện + kiểm thử** | `feature-builder` / `api-builder` / `google-integrator` (cỡ nhỏ: Claude tự làm), rồi `verifier` | Mỗi phần: commit, test đã thêm, kết quả lệnh kiểm tra | 3 lệnh nhanh (typecheck, lint, test) xanh sau mỗi phần; xong phần cuối chạy đủ 4 lệnh một lần |
| 4 | **Review code** | `layer-reviewer` + `typescript-reviewer` (+ `security-reviewer` nếu đụng auth, token, API, DB) | Bảng phát hiện: mức, file:dòng, vấn đề | — |
| 5 | **Fix bug** | agent viết code của phần đó, rồi `verifier` | Phát hiện nào đã sửa, commit nào; cái nào sai (bằng chứng) hoặc bỏ theo người dùng | Hết mọi phát hiện (kể cả MEDIUM / LOW), 3 lệnh nhanh xanh |
| 6 | **Review lại** | chỉ reviewer ở bước 4 có file trong diff sửa thuộc phạm vi của họ, chỉ trên diff sửa | Kết quả vòng review lại | Không còn phát hiện nào. Tối đa 2 vòng 5↔6, quá thì dừng hỏi người dùng |
| 7 | **Final** (qua PR) | Claude mở PR, **người dùng** bấm Merge | Tóm tắt, tiêu chí nghiệm thu đã đạt, tài liệu đã cập nhật, link PR | Lượt A: 4 lệnh xanh, push + mở PR vào `develop`. Lượt B (sau khi người dùng merge): xác nhận merge, kéo `develop`, xoá nhánh, cập nhật sheet nhiệm vụ (xem dưới) |

**Không chừa việc để sau** (từ T065): mọi phát hiện và việc phát sinh được giải quyết hết trong chính task đó; không làm được thì dừng và hỏi người dùng. Luật đầy đủ: [`.claude/rules/no-deferred-work.md`](../.claude/rules/no-deferred-work.md).

## Cỡ nhiệm vụ

Cuối bước 1 Claude xếp nhiệm vụ vào một cỡ và ghi một dòng ở đầu mục 2 của file nhiệm vụ; người dùng nói cỡ trong chat thì theo người dùng. Cỡ chỉ quyết định **ai làm và chờ gì**; mọi luật cứng (không đụng `main`, chỉ vào `develop` qua PR, hỏi trước mỗi lượt push) và luật không chừa việc để sau áp dụng cho cả ba cỡ.

| Cỡ | Khi nào | Bước 2 | Bước 3 | Bước 4 |
|---|---|---|---|---|
| **Nhỏ** | Chỉ đổi `docs/`, `.claude/agents/`, `.claude/skills/`, `.claude/rules/`, hoặc code ≤ 3 file thuộc một phần; không vùng nhạy cảm, không migration. `.claude/hooks/` và `.claude/settings.json` (hook bảo vệ `main`, quyền) tính là cấu hình: không thuộc "chỉ tài liệu" | Claude tự ghi một phần, không chờ duyệt | Claude tự làm, không gọi agent viết code; diff không có file mã nguồn / cấu hình thì bỏ `verifier` | Có code: `layer-reviewer` + `typescript-reviewer`. Không có code: Claude tự đọc diff, rà tài liệu liên quan |
| **Chuẩn** | Mọi nhiệm vụ không thuộc nhỏ hay lớn | Claude tự lập kế hoạch từ mục 1, không `planner`, không chờ duyệt | Agent theo vùng file, phần độc lập chạy song song | `layer-reviewer` + `typescript-reviewer` |
| **Lớn** | Đụng vùng nhạy cảm (`src/core/auth`, `src/core/google`, `src/core/crypto.ts`, `src/proxy.ts`, `src/core/env.ts`, `src/app/api`, Prisma), có migration, đổi kiến trúc hoặc scope Google, hoặc yêu cầu mơ hồ đến mức đổi hướng | `planner`, chờ người dùng duyệt (bỏ qua bằng `--yes`) | như chuẩn | `layer-reviewer` + `typescript-reviewer` + `security-reviewer` |

Ở mọi cỡ, `security-reviewer` vẫn chạy khi diff đụng auth, token, API, Prisma hay xử lý input người dùng. `verifier` có hai chế độ: **nhanh** (typecheck, lint, test) sau mỗi phần và mỗi lần sửa; **đủ** (thêm build) một lần khi xong phần cuối và ở bước 7 lượt A (bỏ qua nếu lần đủ gần nhất xanh và sau đó chỉ đổi `docs/` hoặc file nhiệm vụ).

Mỗi bước kết thúc bằng một commit trên nhánh nhiệm vụ, ví dụ `docs(T003): spec and plan`, `feat(T003): P1 task API route`, `fix(T003): address review findings`.

## File ghi nhận

- `docs/tasks/README.md`: bảng tất cả nhiệm vụ và trạng thái (`1-docs` … `7-final`, `done`; `done` ghi ngay khi mở PR, nghĩa "xong khi PR merge"), cột cuối là link PR (hoặc hash merge với nhiệm vụ trước T046).
- **Cấp mã mới:** lấy mã lớn nhất trên README của `origin/develop` và `develop` ở máy **và** trên tên nhánh `*/T<số>-*` ở máy / trên `origin`, + 1 (lệnh ở `.claude/skills/task/SKILL.md`, Khởi tạo bước 3). Đọc cả tên nhánh vì có thể có phiên Claude khác đang làm song song: ngày 2026-12-10 hai phiên cấp cùng mã T044 do chỉ đọc README.
- `docs/tasks/T001-<slug>.md`: một file cho mỗi nhiệm vụ, chép từ [`docs/tasks/_template.md`](tasks/_template.md), điền dần qua bảy bước.

Khi nhiệm vụ đổi kiến trúc, API, biến môi trường hay scope Google, cập nhật luôn tài liệu đánh số tương ứng (04, 06, 01, 02) trong bước 7.

## Hai tầng test (từ T024)

`npm test` chạy **hai** vitest project trong một lệnh, phân tách theo **đuôi file**:

| Project | File | Môi trường | Dành cho |
|---|---|---|---|
| `node` | `src/**/*.test.ts`, `scripts/**/*.test.mjs` | `node` | Logic thuần: `services/`, `shared/utils/`, hàm chọn trạng thái, parser, schema, hàm truy vấn và API route (có mock) |
| `jsdom` | `src/**/*.test.tsx` | `jsdom` | Component và hook: phần **nối dây**, bàn phím, focus, trạng thái tải / lỗi / lời mời |

`scripts/**/*.test.mjs` (T126) là test của script Node chạy ở build / vận hành (`check-migrations`, `vercel-build-steps`): cùng project `node`; phần I/O của script được tách thành hàm nhận phụ thuộc để test được mà không chạy `main()`.

Quy tắc viết test:

- **Múi giờ được ghim** (từ T064): `vitest.config.mts` đặt `TZ=Asia/Tokyo` cho cả hai project, đè cả `TZ` của shell. Test cần múi giờ khác thì tự đổi `process.env.TZ` rồi khôi phục. +09 cố ý khác múi giờ mặc định của app (+07). Vì mọi máy chạy ở +09, code chỉ đúng ở một múi giờ vẫn có thể lọt: logic phụ thuộc múi giờ phải có ca chạy ở múi giờ khác.
- **Kỳ vọng theo luật DST dùng mốc đã qua** (hiện dùng 2024). Luật giờ của mốc tương lai, hoặc vừa qua, còn có thể đổi ở bản tzdata sau và làm test đỏ dù code đúng.
- **Tách được thành hàm thuần thì vẫn tách**, và test nó ở `.test.ts`. Tầng `jsdom` không làm việc đó
  thừa — nó chỉ phủ phần **không** tách ra được.
- Test đặt trong thư mục `tests/` của mục nó kiểm, không đặt cạnh code (xem [04](04-architecture.md#chia-nhỏ-thư-mục-và-chỗ-đặt-test)).
- `.test.tsx` **phải** nằm trong `src/`. Đặt ngoài thì cả hai `include` đều không khớp và file bị bỏ
  qua **im lặng** — không có gì báo cho bạn biết.
- **Đừng để một `.test.ts` và một `.test.tsx` trùng tên gốc trong cùng thư mục.** `tsconfig.json`
  dùng `include: ["**/*.ts", "**/*.tsx"]`, và TypeScript áp **thứ tự ưu tiên đuôi file**: đã có
  `x.test.ts` thì `x.test.tsx` bị loại khỏi chương trình **im lặng** — `npm run typecheck` xanh
  trong khi file đó không được kiểm kiểu một dòng nào (vitest vẫn chạy nó, nên không gì lộ ra).
  Đây là cái bẫy do chính quy ước tách theo đuôi file ở trên sinh ra: cùng một thứ (`use-search-data.ts`)
  thường cần **cả hai** tầng test. Thêm một phần phân biệt vào tên tầng `jsdom`, ví dụ
  `use-search-data.test.ts` + `use-search-data.hook.test.tsx`. Kiểm nhanh:
  `npx tsc --noEmit --listFilesOnly | grep <tên file>` phải in ra file đó.
- Đừng đặt `vi.mock("next/navigation")` vào `setupFiles`: mock toàn cục làm mọi test sau này ngầm
  chạy với router giả mà không ai thấy. Factory dùng chung ở `src/test/next-navigation.ts`, lời gọi
  `vi.mock` khai ở **từng file test**.
- `vi.mock` code server (`@/core/**`, `services/server/**`) trong `.test.tsx` chỉ để chặn Prisma và `next/server` lọt vào graph
  jsdom. **Mock tới đâu thì phần đó không còn được test**: mọi luật quyền (scope Google, lọc theo
  `userId`, chặn liên kết tài khoản…) phải có `.test.ts` riêng ở project `node`, và đừng coi một
  `.test.tsx` xanh là bằng chứng cho lớp đã bị mock.
- Đường lỗi trong test chỉ dùng **401 / 403**. Nhiều query đặt `retry` ở *từng query* nên
  `retry: false` của `QueryClient` không thắng, và 500 sẽ bị retry làm test chập chờn.
  **Ngoại lệ có chủ đích (T126):** *mutation* (không có `retry` mặc định) được dùng **404** cho đường lỗi
  "đã bị gỡ ở nơi khác" (vd. bỏ gắn lối tắt, `use-unlink-drive-file.hook.test.tsx`), vì 404 là mã thật của
  nhánh đó và 401 / 403 không đi vào nhánh ấy. Query đọc vẫn chỉ dùng 401 / 403; ca cần lỗi máy chủ (nút
  Thử lại) phải nêu lý do ngay tại test, như `scoped-drive-files.hook.test.tsx`.
- Không dùng `vi.useFakeTimers()` chung với `@testing-library/user-event` v14.

**Một test chỉ có giá trị khi nó đỏ được.** Khi viết test cho một bản sửa, hãy **tạm phá lại chỗ vừa
sửa** và xác nhận đúng ca đó chuyển đỏ, rồi hoàn nguyên; ghi kết quả vào mục 3 của file nhiệm vụ.
T024 làm vậy cho cả 5 bản sửa và bắt được hai ca mà trực giác nói là đã phủ nhưng thật ra không:
khẳng định trên `fetch` **không** chặn được việc bỏ nhánh `isDemo` ở `SearchDialogBranch`, và test
`Modal` thiếu ô nhập `autoFocus` thì xanh ở **cả** bản đúng lẫn bản lỗi. Chọn đột biến cũng phải
cẩn thận: đổi chỗ hai nguồn khác kiểu nhau thì `tsc` bắt trước, chứng minh bằng nó là tự lừa mình.

## CI (GitHub Actions, T093)

`.github/workflows/ci.yml` chạy ở mọi Pull Request vào `develop` / `main` và mỗi lần đẩy lên `develop`: `npm ci` → `next typegen` (sinh kiểu `PageProps` / `LayoutProps`, runner mới chưa có) → `typecheck` → `lint` → `db:check` → `test` → `build` (Node 24, cache npm, huỷ lượt cũ của cùng nhánh). Không dùng secret và không chạm database: build chạy ở chế độ demo (đã thử bằng cách bỏ `.env.local`). CI **không deploy**: Vercel tự deploy nhánh `main` (`vercel.json`), `develop` không có Preview.

Việc người dùng làm một lần trên GitHub, sau khi workflow chạy xanh ít nhất một lần: *Settings → Rules → Rulesets* (hoặc *Branches*) của `develop` và `main`, thêm *Require status checks to pass* và chọn check `verify`. Dependabot / `npm audit` chưa có (dòng T68 đang tạm hoãn).

## Pull Request

Từ T046 mọi nhiệm vụ vào `develop` qua Pull Request trên GitHub (repo của remote `origin`); release `develop` → `main` cũng vậy. Lý do: PR lưu lịch sử review, và sau này CI (dòng T52) chạy lại 4 lệnh trên máy sạch.

**Ai làm gì**

| Việc | Ai |
|---|---|
| Bước 1–6, lượt A bước 7 (kiểm, gộp `develop` mới vào nhánh, soạn mô tả PR) | Claude |
| Cho phép push nhánh nhiệm vụ | Người dùng (hỏi mỗi lượt) |
| Push nhánh, mở PR vào `develop` | Claude (`gh pr create`) — hoặc người dùng tạo PR từ link Claude đưa khi máy không có `gh` |
| Xem diff (tab *Files changed*), chạy tay test case liên quan ở máy | Người dùng |
| Bấm **Merge** (kiểu *Create a merge commit*) | **Người dùng**. Claude không chạy `gh pr merge` (hook bắt hỏi lại) |
| Lượt B: xác nhận đã merge, kéo `develop`, xoá nhánh, cập nhật sheet | Claude, ở lần `/task continue` sau đó |

**Không có `gh`:** Claude đưa link `https://github.com/<owner/repo>/compare/develop...<nhánh>?expand=1` (owner/repo đọc từ `git remote get-url origin`) cùng tiêu đề và mô tả soạn sẵn; người dùng mở **đúng link đó** (không dùng banner vàng "Compare & pull request" hay nút *New pull request* trên trang repo — chúng lấy nhánh mặc định `main` làm base), kiểm dòng `base: develop ← compare: <nhánh>`, dán mô tả, bấm *Create pull request*, rồi dán link PR lại cho Claude. Cài GitHub CLI và chạy `gh auth login` thì Claude tự mở PR được — việc này người dùng tự làm.

**Kiểm base khi nhận link PR:** trước khi ghi link vào file nhiệm vụ, Claude kiểm base của PR là `develop` (`gh pr view <N> --json baseRefName`; không có `gh` thì đọc trang PR bằng trình duyệt tích hợp; không đọc được thì hỏi). Base sai mà PR còn mở → người dùng bấm *Edit* cạnh tiêu đề PR và đổi base sang `develop`. `git ls-remote origin refs/pull/<N>/head` chỉ cho head, không cho base. Phần kiểm base **vẫn chạy khi PR đã merge** (đã merge vào `main` hoặc một base lạ thì lượt B xử lý riêng, không ghi link); sau khi người dùng đổi base thì kiểm lại trước khi ghi link.

**PR merge nhầm vào `main`** (đã xảy ra: PR #5 và #6 của T046, 2026-12-10 — kéo cả T034–T046 lên production): lượt B thấy đỉnh nhánh không có trong `origin/develop` nhưng có trong `origin/main` (`git merge-base --is-ancestor <đỉnh> origin/main`) và báo "PR merge nhầm vào `main`" thay vì "chưa merge". Phép kiểm `main` luôn chạy **sau** phép kiểm `develop`, vì sau mỗi lần release `main` chứa mọi nhánh cũ. Hướng xử lý, người dùng chọn: (1) mở PR `main` → `develop` kiểu merge commit để `develop` có lại nhánh — cách đã làm lần đó (`develop` = `main` = `d66cfa9`); (2) revert trên `main` (deploy production lần nữa). Cả hai đều kiểm `prisma/migrations` mới như `/task release` bước 4 (áp lên Neon `production`), và người dùng đối chiếu biến môi trường production trên Vercel nếu các nhánh vừa lên mang biến mới. Claude không tự làm gì trên `main`.

**Mô tả PR** theo [`.github/pull_request_template.md`](../.github/pull_request_template.md): mục tiêu, file nhiệm vụ, cách kiểm, checklist trước khi merge.

**Chạy thử trước khi merge:** không có Vercel Preview (bỏ ở T063), Vercel chỉ deploy nhánh `main`. Kiểm PR ở máy: `npm run dev` để chạy tay test case, `npm run build` để bắt lỗi build. PR có migration → chạy `npm run db:migrate` lên Neon `dev` trước. Lỗi chỉ xảy ra trên Vercel sẽ lộ ở lần deploy production.

**Merge commit, không squash / rebase:** lượt B xác nhận PR đã merge bằng `git merge-base --is-ancestor <đỉnh nhánh> origin/develop` và tìm merge commit có một cha (từ cha thứ hai) là đỉnh nhánh. Squash hay rebase đổi hash nên phép kiểm đó không thành công; lượt B khi đó **so cây trước** (`git merge-tree --write-tree origin/develop <đỉnh>` cho ra đúng cây của `origin/develop` = thay đổi đã có trong `develop`) rồi mới xét upstream. So cây khớp → hỏi người dùng xác nhận đã squash / rebase, không báo "chưa merge"; người dùng phủ nhận (cherry-pick, nội dung trùng) thì xét upstream như ca không khớp. Đã xác nhận squash → **đường squash**: tìm commit squash bằng `git log --grep='(T<số>)'` trên `develop` kể từ điểm rẽ nhánh, hỏi người dùng hash khi không có đúng một dòng, lấy số PR từ `(#N)` ở cuối subject; hash đó thay merge commit ở bước ghi sheet; xoá nhánh bằng `-D` khi được đồng ý. So cây không khớp → xét upstream của nhánh: chưa từng push thì về lượt A bước 4; đã push tay không `-u` thì coi như đã push; còn lại thì hỏi người dùng trạng thái PR.

**Máy đi trước GitHub:** lượt B so nhánh ở máy với `origin/<nhánh>`. Máy có commit chưa push (`origin/<nhánh>` là tổ tiên của nhánh ở máy) không phải force push: Claude liệt kê các commit đó và hỏi — PR còn mở thì push (hỏi trước), PR đã merge thì các commit đó không có trong PR và xoá nhánh cần `-D`. Hai bên phân kỳ mới là force push → dừng, hỏi.

**PR cần sửa** (review trên GitHub, chạy thử ở máy lỗi): quay lại bước 5–6 trên chính nhánh đó, chạy lại lượt A (push mới phải hỏi lại); PR tự cập nhật. **PR bị đóng không merge:** Claude báo và hỏi, không tự xoá nhánh.

**Release có migration:** từ T049 build Production tự chạy `prisma migrate deploy` lên Neon `production` trước `next build` ([03](03-database.md#migration-khi-deploy-production)); không còn áp tay trước khi Merge. `/task release` liệt kê migration mới, chạy `npm run db:check`, và nhắc người dùng đọc SQL, chạy câu kiểm dữ liệu đi kèm (nếu 03 có) trên `main` trước khi bấm Merge, rồi theo dõi log build Production. Build lỗi ở bước migrate → production giữ bản cũ; chạy tay theo [08 mục 5](08-deploy.md) chỉ là dự phòng.

**Sau merge:** file nhiệm vụ và README trên `develop` giữ link PR, trạng thái `done` (ghi từ commit `final summary`, nên đúng cả khi người dùng merge trước khi Claude kịp ghi link PR — khi đó link chỉ nằm ở sheet); hash merge chỉ ghi vào sheet. Không có commit `record merge` lên `develop` nữa.

**Nhiệm vụ đang dở khi quy trình này vào `develop`** (ví dụ T047): skill được đọc từ cây làm việc của nhánh, nên phải gộp `develop` mới vào nhánh đó trước bước 7; README sẽ xung đột ở tiêu đề cột — giữ tiêu đề mới và dòng của cả hai bên.

**Biến vị trí trong skill:** khi chạy `/task <tham số>`, trình nạp skill thay `$0`, `$1`… (và `$ARGUMENTS`) trong `SKILL.md` bằng tham số — kể cả trong khối lệnh, nên awk kiểu `awk '{print $1}'` hay `substr($0,10)` bị hỏng (ví dụ `/task new` biến `substr($0,10)` thành `substr(new,10)`). File trên đĩa vẫn đúng, nên chạy lệnh chép từ file không lộ lỗi. T048 thay các lệnh đó bằng `git for-each-ref --format='%(worktreepath)' refs/heads/<nhánh>` (thư mục đang mở nhánh), `git worktree list --porcelain | head -1 | cut -c10-` (thư mục repo chính) và `git rev-list --merges --parents … | while read -r c p1 rest` (tìm merge commit). Sửa skill xong: `grep -nE '\$[0-9]' .claude/skills/task/SKILL.md` phải rỗng.

**Checklist trên GitHub** (người dùng tự làm, Claude không đổi cài đặt repo):

1. *Settings → General → Pull Requests*: bật *Allow merge commits*; tắt *Allow squash merging* và *Allow rebase merging* để nút Merge luôn là merge commit; bật *Automatically delete head branches*.
2. *Settings → Branches* (hoặc *Rules → Rulesets*), **chỉ sau khi T046 đã merge** (trước đó luồng cũ còn push thẳng `develop`): thêm luật cho `develop` và `main` — *Require a pull request before merging* (số approval 0, vì làm một mình), chặn force push và xoá nhánh. **Không** bật *Require linear history* (chặn merge commit). *Require status checks* để dành khi có CI (T52). Không bật với check Vercel: nhánh khác `main` không được deploy nên check đó không bao giờ tới.
3. Luật trên cũng bịt kẽ hở mà hook `protect-main.mjs` không bắt: `git push origin HEAD:develop` từ nhánh nhiệm vụ.

**Kết quả checklist (T057, 2026-12-15):** mục 1 xong: squash và rebase tắt, tự xoá nhánh bật, chỉ còn merge commit. Mục 2 xong: luật `develop` tạo mới (bắt buộc PR, không force push, không xoá, không linear history); luật `main` đã bỏ cho phép force push và xoá nhánh (trước đó cả hai đều đang bật). Số approval 0, không bật "Do not allow bypassing" (admin duy nhất). Status checks để dành cho CI (T52). Mục 3 là hệ quả của mục 2. Chi tiết: [T057](tasks/T057-github-settings-prod-check.md).

## Sheet nhiệm vụ

Danh sách nhiệm vụ gốc của dự án (mã `T01`…`T75`, khác mã `T001`… của file nhiệm vụ) nằm ở sheet **Danh sách nhiệm vụ – Workspace cá nhân**, một Sheets artifact trên claude.ai: https://claude.ai/artifact/CgmHoabvhVbWtY8JAQsjK1 (tab *Nhiệm vụ*; tab *Review code*, *Test case*, *Release* là hướng dẫn).

- **Khởi tạo:** file nhiệm vụ ghi dòng *Nguồn* (`sheet nhiệm vụ, dòng T<xx>` hoặc `không có dòng trong sheet`); dòng đó chuyển sang `Đang làm` (đã `Đang làm` thì giữ).
- **Bước 7 lượt B, sau khi người dùng đã merge PR:** dòng đó chuyển sang `Xong`, cột *Ghi chú* tóm tắt: mã `T<số>`, số PR và hash merge commit, đã làm gì, đã kiểm gì. Mẫu ghi chú đầy đủ ở `.claude/skills/task/SKILL.md` (Bước 7, lượt B mục 6). Kết quả nêu trong báo cáo, không ghi thêm vào file nhiệm vụ.
- Claude sửa sheet qua docs connector; chỉ sửa cột D *Trạng thái* và I *Ghi chú* của đúng dòng nhiệm vụ. Không sửa được → đưa người dùng nội dung hai ô để tự dán.

## Định dạng code

Quyết định (T072, dòng sheet T101): **không dùng Prettier**. Code hiện có hơn 1700 dòng dài hơn 120 ký tự (câu giải thích tiếng Việt trong chú thích, bảng test), nên chạy Prettier sẽ đổi hàng nghìn dòng ở mọi file và gây xung đột với các nhánh đang mở, mà không bắt thêm lỗi nào ESLint chưa bắt. Quy ước giữ nguyên: ESLint (`npm run lint`) kiểm cú pháp và ranh giới lớp; dấu nháy kép, dấu chấm phẩy, thụt hai dấu cách theo file xung quanh; chú thích viết tiếng Việt, chỉ nói **vì sao** khi code không tự nói được, tối đa khoảng hai dòng; không ghi mã nhiệm vụ hay mã review (lịch sử nằm ở git và `docs/tasks/`). Muốn đổi quyết định (ví dụ khi có nhiều người đóng góp) thì mở nhiệm vụ riêng: thêm `prettier`, `.prettierrc`, chạy một lần trên cả repo ở một PR chỉ chứa định dạng.

## Lệnh

| Lệnh | Việc |
|---|---|
| `/task new <mô tả>` | Tạo nhiệm vụ mới: mã, nhánh, file ghi nhận, chạy bước 1–2 rồi chờ duyệt |
| `/task new --yes <mô tả>` | Như trên nhưng không chờ duyệt kế hoạch |
| `/task continue [T00x]` | Chạy tiếp từ bước đang dở của nhiệm vụ (mặc định: nhánh hiện tại). Sau khi người dùng merge PR: chạy lượt B của bước 7 |
| `/task status` | Liệt kê nhiệm vụ, bước hiện tại, nhánh |
| `/task release` | Chuẩn bị release: tóm tắt thay đổi, chạy `verifier`, **hỏi người dùng** rồi mở PR `develop` → `main`; người dùng bấm Merge. Claude không checkout / merge / push `main` |
