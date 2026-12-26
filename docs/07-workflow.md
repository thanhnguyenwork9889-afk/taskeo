# 07 · Quy trình nhiệm vụ

Mỗi việc (tính năng, sửa lỗi, tài liệu…) là một **nhiệm vụ** có mã `T001`, `T002`…, một nhánh riêng và một file ghi nhận ở `docs/tasks/`. Chạy cả quy trình bằng lệnh `/task` trong Claude Code (skill ở `.claude/skills/task/`).

File này giữ **quy tắc và lý do**; các lệnh cụ thể nằm ở [`SKILL.md`](../.claude/skills/task/SKILL.md), tình huống lạ khi merge ở [`edge-cases.md`](../.claude/skills/task/references/edge-cases.md). Đừng chép nội dung qua lại giữa chúng.

## Nhánh

```
main / master   bản ổn định, production. Chỉ nhận PR release từ develop; người dùng bấm Merge.
   ↑ Pull Request develop → main
develop         nhánh tích hợp. Nhiệm vụ xong và xanh thì Claude merge --no-ff rồi push.
   ↑ merge commit
<loại>/T001-ten-ngan   mỗi nhiệm vụ một nhánh, tạo từ origin/develop.
```

- Tên nhánh: `<loại>/T<số>-<slug>`, loại theo conventional commits: `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf`, `ci`. Ví dụ `feat/T003-task-api`.
- Không commit thẳng lên `develop`: nó chỉ nhận merge commit của nhánh nhiệm vụ. Dùng `--no-ff`, không squash / rebase, để mỗi nhiệm vụ là một điểm rõ ràng trong lịch sử và gỡ được bằng một lần revert.
- Hook `.claude/hooks/protect-main.mjs` bắt hỏi người dùng trước mọi lệnh ghi vào `main` / `master`, và trước khi force push hoặc xoá `develop`. Push `develop` thường thì cho qua. Test của hook chạy cùng `npm test`. Hook chỉ là lưới an toàn cho Claude trên máy này; bảo vệ thật nằm ở luật nhánh trên GitHub.

## Bảy bước của một nhiệm vụ

| # | Bước | Ai làm | Điều kiện qua bước |
|---|---|---|---|
| 1 | **Docs** – yêu cầu | Claude (+ người dùng) | Tiêu chí nghiệm thu kiểm tra được |
| 2 | **Kế hoạch từng phần** | `planner` (cỡ lớn); cỡ nhỏ / chuẩn Claude tự lập | Cỡ lớn: người dùng duyệt (bỏ qua bằng `--yes`) |
| 3 | **Thực hiện + kiểm thử** | agent theo vùng file (cỡ nhỏ: Claude), rồi `verifier` | Bộ kiểm nhanh xanh sau mỗi phần |
| 4 | **Review code** | `layer-reviewer` + `typescript-reviewer` (+ `security-reviewer`) | Phát hiện được đánh số và ghi lại |
| 5 | **Fix bug** | agent của vùng file (cỡ nhỏ: Claude) | Hết mọi phát hiện, bộ kiểm nhanh xanh |
| 6 | **Review lại** | reviewer có file trong diff sửa | Không còn phát hiện. Tối đa 2 vòng 5↔6 |
| 7 | **Final** | Claude | Bộ kiểm đủ xanh, tiêu chí đạt → merge và push `develop` |

**Bộ kiểm** (`verifier`): **nhanh** = typecheck, lint, db:check, test; **đủ** = thêm build. Trùng với CI.

**Không chừa việc để sau** (từ T065): mọi phát hiện và việc phát sinh được giải quyết hết trong chính task đó; không làm được thì dừng và hỏi người dùng. Luật đầy đủ: [`.claude/rules/no-deferred-work.md`](../.claude/rules/no-deferred-work.md).

## Cỡ nhiệm vụ

Cuối bước 1 Claude xếp nhiệm vụ vào một cỡ và ghi một dòng ở đầu mục 2 của file nhiệm vụ; người dùng nói cỡ trong chat thì theo người dùng. Cỡ chỉ quyết định **ai làm và chờ gì**; mọi luật cứng (không đụng `main`, điều kiện merge vào `develop`) và luật không chừa việc để sau áp dụng cho cả ba cỡ.

| Cỡ | Khi nào | Bước 2 | Bước 3 | Bước 4 |
|---|---|---|---|---|
| **Nhỏ** | Chỉ đổi `docs/`, `.claude/agents/`, `.claude/skills/`, `.claude/rules/`, hoặc code ≤ 3 file thuộc một phần; không vùng nhạy cảm, không migration. `.claude/hooks/` và `.claude/settings.json` (hook bảo vệ `main`, quyền) tính là cấu hình: không thuộc "chỉ tài liệu" | Claude tự ghi một phần, không chờ duyệt | Claude tự làm, không gọi agent viết code; diff không có file mã nguồn / cấu hình thì bỏ `verifier` | Có code: `layer-reviewer` + `typescript-reviewer`. Không có code: Claude tự đọc diff, rà tài liệu liên quan |
| **Chuẩn** | Mọi nhiệm vụ không thuộc nhỏ hay lớn | Claude tự lập kế hoạch từ mục 1, không `planner`, không chờ duyệt | Agent theo vùng file, phần độc lập chạy song song | `layer-reviewer` + `typescript-reviewer` |
| **Lớn** | Đụng vùng nhạy cảm (`src/core/auth`, `src/core/google`, `src/core/crypto.ts`, `src/proxy.ts`, `src/core/env.ts`, `src/app/api`, Prisma), có migration, đổi kiến trúc hoặc scope Google, hoặc yêu cầu mơ hồ đến mức đổi hướng | `planner`, chờ người dùng duyệt (bỏ qua bằng `--yes`) | như chuẩn | `layer-reviewer` + `typescript-reviewer` + `security-reviewer` |

Ở mọi cỡ, `security-reviewer` vẫn chạy khi diff đụng auth, token, API, Prisma hay xử lý input người dùng. `verifier` chạy bộ **nhanh** sau mỗi phần và mỗi lần sửa, bộ **đủ** một lần trước khi merge.

Mỗi bước kết thúc bằng một commit trên nhánh nhiệm vụ, ví dụ `docs(T003): spec and plan`, `feat(T003): P1 task API route`, `fix(T003): address review findings`.

## File ghi nhận

- `docs/tasks/README.md`: bảng tất cả nhiệm vụ và trạng thái (`1-docs` … `7-final`, `done`). Cột cuối là hash merge hoặc link PR của các nhiệm vụ cũ; từ T135 để trống, tìm bằng `git log --merges --grep='T<số>'`.
- **Cấp mã mới:** lấy mã lớn nhất trên README của `origin/develop` và `develop` ở máy **và** trên tên nhánh `*/T<số>-*` ở máy / trên `origin`, + 1 (lệnh ở `SKILL.md`, mục *Khởi tạo*). Đọc cả tên nhánh vì có thể có phiên Claude khác đang làm song song: ngày 2026-12-10 hai phiên cấp cùng mã T044 do chỉ đọc README.
- `docs/tasks/T001-<slug>.md`: một file cho mỗi nhiệm vụ, chép từ [`docs/tasks/_template.md`](tasks/_template.md), điền dần qua bảy bước.

Khi nhiệm vụ đổi kiến trúc, API, biến môi trường hay scope Google, cập nhật luôn tài liệu đánh số tương ứng (04, 06, 01, 02) trong bước 7.

## Hai tầng test (từ T024)

`npm test` chạy **hai** vitest project trong một lệnh, phân tách theo **đuôi file**:

| Project | File | Môi trường | Dành cho |
|---|---|---|---|
| `node` | `src/**/*.test.ts`, `scripts/**/*.test.mjs`, `.claude/hooks/**/*.test.mjs` | `node` | Logic thuần: `services/`, `shared/utils/`, hàm chọn trạng thái, parser, schema, hàm truy vấn và API route (có mock) |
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

Việc người dùng làm một lần trên GitHub, sau khi workflow chạy xanh ít nhất một lần: *Settings → Rules → Rulesets* (hoặc *Branches*) của `develop` và `main`, thêm *Require status checks to pass* và chọn check `verify`. Với `develop`, admin vẫn phải được bỏ qua luật này, vì check chỉ chạy sau khi push (xem [Merge và release](#merge-và-release)). Dependabot / `npm audit` chưa có (dòng T68 đang tạm hoãn).

## Merge và release

**Nhiệm vụ → `develop` (từ T135): Claude tự merge và push**, không cần hỏi từng lần, khi bộ kiểm đủ xanh, không còn phát hiện review và mọi tiêu chí nghiệm thu đạt. Từ T046 đến trước T135 quy trình bắt mỗi nhiệm vụ một PR do người dùng bấm Merge; làm một mình thì bước đó chỉ gây chờ, và thực tế đã bỏ. Đổi lại, CI chạy **sau** khi push `develop`, nên bộ kiểm ở máy phải đủ và CI đỏ phải sửa ngay.

**`develop` → `main` (release): luôn qua Pull Request, người dùng bấm Merge** (kiểu *Create a merge commit*). `main` là production: Vercel tự deploy và tự áp migration ([03](03-database.md#migration-khi-deploy-production)). Claude chỉ soạn PR, không checkout, merge hay push `main`. Release có migration thì người dùng đọc SQL và chạy câu kiểm dữ liệu đi kèm trên Neon `main` trước khi bấm Merge; build đỏ ở bước migrate thì production giữ bản cũ, chạy tay theo [08 mục 5](08-deploy.md) chỉ là dự phòng.

**Đóng góp từ ngoài** vẫn đi qua PR vào `develop`, mô tả theo [`.github/pull_request_template.md`](../.github/pull_request_template.md). Khi mở PR phải kiểm dòng `base`: GitHub mặc định lấy `main`, và PR nhầm base từng kéo cả một loạt nhiệm vụ lên production (T046).

**Chạy thử:** không có Vercel Preview (bỏ ở T063). Kiểm ở máy bằng `npm run dev` và `npm run build`; lỗi chỉ xảy ra trên Vercel sẽ lộ ở lần deploy production.

**Luật nhánh trên GitHub** (người dùng tự đặt; Claude không đổi cài đặt repo). Trạng thái ghi nhận ở [T057](tasks/T057-github-settings-prod-check.md), 2026-12-15:

- Chỉ bật *merge commit*; squash và rebase tắt; tự xoá nhánh sau khi merge PR.
- `main` và `develop`: không force push, không xoá, không bật *Require linear history* (nó chặn merge commit).
- Cả hai đang có *Require a pull request before merging*, nhưng admin được bỏ qua, nên push thẳng `develop` vẫn được. Bật "Do not allow bypassing" cho `develop` sẽ chặn luồng này: Claude khi đó đẩy nhánh nhiệm vụ và đưa link PR.

## Sheet nhiệm vụ

Danh sách nhiệm vụ gốc của dự án (mã `T01`…`T75`, khác mã `T001`… của file nhiệm vụ) nằm ở sheet **Danh sách nhiệm vụ – Workspace cá nhân**, một Sheets artifact trên claude.ai: https://claude.ai/artifact/CgmHoabvhVbWtY8JAQsjK1 (tab *Nhiệm vụ*; tab *Review code*, *Test case*, *Release* là hướng dẫn).

- **Khởi tạo:** file nhiệm vụ ghi dòng *Nguồn* (`sheet nhiệm vụ, dòng T<xx>` hoặc `không có dòng trong sheet`); dòng đó chuyển sang `Đang làm` (đã `Đang làm` thì giữ).
- **Sau khi merge vào `develop`:** dòng đó chuyển sang `Xong`, cột *Ghi chú* tóm tắt đã làm gì, đã kiểm gì, kèm hash merge (mẫu ở `SKILL.md`).
- Claude sửa sheet qua docs connector; chỉ sửa cột D *Trạng thái* và I *Ghi chú* của đúng dòng nhiệm vụ. Không sửa được → đưa người dùng nội dung hai ô để tự dán.

## Định dạng code

Quyết định (T072, dòng sheet T101): **không dùng Prettier**. Code hiện có hơn 1700 dòng dài hơn 120 ký tự (câu giải thích tiếng Việt trong chú thích, bảng test), nên chạy Prettier sẽ đổi hàng nghìn dòng ở mọi file và gây xung đột với các nhánh đang mở, mà không bắt thêm lỗi nào ESLint chưa bắt. Quy ước giữ nguyên: ESLint (`npm run lint`) kiểm cú pháp và ranh giới lớp; dấu nháy kép, dấu chấm phẩy, thụt hai dấu cách theo file xung quanh; chú thích viết tiếng Việt, chỉ nói **vì sao** khi code không tự nói được, tối đa khoảng hai dòng; không ghi mã nhiệm vụ hay mã review (lịch sử nằm ở git và `docs/tasks/`). Muốn đổi quyết định (ví dụ khi có nhiều người đóng góp) thì mở nhiệm vụ riêng: thêm `prettier`, `.prettierrc`, chạy một lần trên cả repo ở một PR chỉ chứa định dạng.

## Lệnh

`/task new [--yes] <mô tả>`, `/task continue [T00x]`, `/task status`, `/task release`: ý nghĩa từng lệnh ở mục *Tham số* của [`SKILL.md`](../.claude/skills/task/SKILL.md).
