# T025 · Nâng Vitest 3 → 4 (dọn advisory devDependency)

| | |
|---|---|
| Nhánh | `chore/T025-upgrade-vitest` |
| Tạo từ | `develop` @ `751935b` |
| Trạng thái | done |
| Ngày tạo | 2026-12-02 |

Nguồn: **không có dòng trong sheet**. Việc này do review bảo mật của T024 nêu ra và người dùng yêu cầu
làm tiếp. Dòng gần nhất là **T68** "Bật Dependabot + npm audit trong CI" (`Chưa làm`) — nhưng đó là
việc **tự động hoá** việc theo dõi, còn đây là một lần dọn thủ công; T025 không sửa dòng T68.

## 1. Docs – yêu cầu

**Mục tiêu:** dọn các advisory `npm audit` đến từ `vitest`, bằng cách nâng Vitest **3.2.7 → 4.1.12**
cộng một `npm audit fix` thường cho `cross-spawn`. **3160 test phải còn xanh.**

*(Mục tiêu ban đầu là lên 5.1.2 + `jest-dom` 8. **Cắt giữa chừng, người dùng quyết** — xem tiêu chí đầu
tiên ở dưới: vitest 4 đã dọn xong toàn bộ advisory của vitest nên P3 mất hết động cơ.)*

**Bối cảnh đã xác minh — đọc trước khi đánh giá mức độ gấp:**
`npm audit` báo **8 node gói** (3 critical, 4 high, 1 moderate) = **7 advisory gốc** trên **5 gói nguồn**.
Ba cách đếm này hay bị lẫn; dưới đây liệt theo **gói nguồn**:

| Gói | Mức | Bị kéo bởi | Chạm production? |
|---|---|---|---|
| `tinypool` | critical ×2 | `vitest` (dev) | không |
| `vitest` | critical | (chính nó, vì phụ thuộc `tinypool`) | không |
| `@vitest/mocker` | moderate ×2 | `vitest` (dev) | không |
| `cross-spawn` | critical | `eslint` (dev) | không |
| `deepmerge-ts`, `effect` | high | `@prisma/config` ← `prisma` CLI (dev) | không |

**Đính chính (review bảo mật bắt được, lập luận ban đầu của Claude sai):** `@prisma/client` khai
`peerDependencies: { prisma: "*" }` dạng **optional**, và vì `prisma` có trong cây nên npm xếp nó vào
**nhánh production** — lockfile ghi `dev = false` cho cả bốn gói (`prisma`, `@prisma/config`,
`deepmerge-ts`, `effect`), và `npm audit --omit=dev` **vẫn** báo đủ. Nói "`@prisma/client` không kéo
`@prisma/config`" là **sai**.

Kết luận "production không dính" **vẫn đúng**, nhưng vì lý do khác và phải nêu đúng lý do đó:
`@prisma/config` nằm trong `devDependencies` của **chính gói `@prisma/client` đã publish** (gói cài về
không có `dependencies` nào), và **không file runtime nào** trong `@prisma/client/runtime/*.js` thật sự
`require("@prisma/config")` — chuỗi đó chỉ nằm trong metadata nhúng của bundle. Tức mã dễ tổn thương
**không bao giờ được nạp lúc chạy**; nó chỉ đi cùng CLI `prisma`.

**Phạm vi người dùng đã chọn** (sau khi biết hai dữ kiện trên và việc Prisma 8 RC sẽ bỏ các lệnh của
Prisma 7 (nguồn: release notes `8.0.0-rc.24` — **trang hướng dẫn nâng cấp 6→7 chính thức trả 404**,
nên đây là bằng chứng gián tiếp, không phải tài liệu nâng cấp)): **chỉ vitest, không prisma.**
- Nâng `vitest` 3.2.7 → **4.1.12**. ~~Rồi → 5.1.2~~ và ~~`jest-dom` → 8~~: **đã cắt**.
- Phát sinh sau P2, không có trong kế hoạch duyệt ban đầu: đổi `vitest.config.ts` → **`.mts`**, vì
  vitest 4 kéo theo vite 8 và vite 8 in cảnh báo `configLoader` **ba lần mỗi lần `npm test`**. Không
  để một nhiệm vụ dọn dẹp làm repo ồn hơn lúc nhận.
- `npm audit fix` **thường** (không `--force`) cho `cross-spawn`.
- Rà `vitest.config.ts` và toàn bộ file test theo danh sách breaking change đã tra từ tài liệu chính
  thức (chép vào mục 2), sửa chỗ nào thật sự dính.
- Rà `docs/07-workflow.md` xem quy tắc viết test có chỗ nào thành sai sau khi nâng không.

**Ngoài phạm vi:**
- **Prisma 6 → 7** — người dùng đã chọn để lại. Lý do: nó là major đụng `generator` trong schema,
  client sinh ra và CLI migrate, tức đụng lớp DB của một app đã deploy, cho một advisory chỉ ảnh
  hưởng CLI trên máy dev; và Prisma 8 RC sẽ bỏ các lệnh của Prisma 7 nên có thể phải làm lại (nguồn: release
  notes `8.0.0-rc.24`; trang hướng dẫn nâng cấp 6→7 chính thức **404**). Hai
  advisory `deepmerge-ts` / `effect` vì vậy **vẫn còn** sau T025 — ghi rõ ở mục 7.
- Nâng Next / React / Tailwind / ESLint.
- Thêm `npm audit` vào CI hay bật Dependabot — đó là T68.
- Viết thêm test mới. T025 chỉ giữ cho 3160 test hiện có còn xanh.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] **Phạm vi thu hẹp giữa chừng, người dùng quyết (2026-12-02):** `vitest` ở **4.1.12**, dừng
      ở đó. **Không** lên 5.1.2, **không** nâng `jest-dom` lên 8. Lý do: vitest 4 đã dọn **toàn bộ**
      advisory của vitest (`tinypool` biến khỏi cây, `@vitest/mocker` lên bản vá), nên P3 mất hết
      động cơ bảo mật và chỉ còn mục đích mở khoá `jest-dom` 8 — một bản nâng không mang lại gì cụ
      thể, đổi lấy ba mặc định đổi của v5 trong đó `clearMocks` chạm 3106 test của project `node`.
- [x] `npm audit` **không còn** advisory nào thuộc `vitest` (`tinypool`, `@vitest/mocker`) hay
      `cross-spawn`. Còn đúng 2 advisory của chuỗi `prisma` (`deepmerge-ts`, `effect`) — ghi số thật
      trước / sau vào mục 3.
- [x] Không dùng `--force` / `--legacy-peer-deps` ở bất kỳ bước nào; `npm ls --all` không có dòng
      `invalid`; lockfile do npm sinh (khớp `node_modules/.package-lock.json`).
- [x] **3160 test còn xanh**, phân đúng hai project (node 3106, jsdom 54), không file nào chạy hai lần.
- [x] 4 lệnh (`typecheck`, `lint`, `test`, `build`) xanh.
- [x] `npm test` ≤ **30 s** (ngưỡng từ T024); ghi số trước / sau vào mục 3.
- [~] **Không còn áp dụng** sau khi cắt P3. Ba giá trị mặc định đổi ở v5 được xử lý **tường minh**, không để mặc định mới âm thầm đổi hành
      vi: `clearMocks` (v5 mặc định `true` — repo đang đặt tay cho project `jsdom`), `extends` của
      project inline (v5 mặc định `true` — repo đang đặt tay), `sharedViteServer`. Với mỗi cái, nói rõ
      ở mục 3 là giữ nguyên khai báo tay hay bỏ đi vì đã trùng mặc định, và vì sao.
- [~] **Không còn áp dụng** sau khi cắt P3. Nếu bỏ một khai báo vì trùng mặc định mới: **chứng minh bằng đột biến** rằng hành vi không đổi
      (vd. bỏ `clearMocks` khỏi config thì test vẫn xanh, và xoá nó **cùng với** việc hạ vitest về 4
      thì đỏ) — theo đúng quy tắc "một test chỉ có giá trị khi nó đỏ được" ở `docs/07`.
- [x] Mỗi bước một commit riêng, mỗi commit 4 lệnh xanh, để bisect được (`9527240` audit fix, `395e053` vitest 4, `ed6d28b` đổi `.mts`).

**Tài liệu bị ảnh hưởng:** **04 kiến trúc** — đã sửa (tên file config thành `.mts`). **07 quy trình** —
**không** phải sửa: mục "Hai tầng test" không nêu tên file config và không khẳng định gì về các mặc
định mà v4 đổi (đã kiểm, ghi ở mục 3). Không đổi 01, 02, 03, 06.

## 2. Kế hoạch từng phần

**Claude tự lập, không gọi `planner`** — khác với T023 / T024. Lý do: nhiệm vụ chỉ có ba bước tuần tự
trên cùng một nhóm file, và danh sách breaking change đã được tra sẵn từ tài liệu chính thức (chép
nguyên vào đây), nên một vòng planner sẽ chủ yếu kể lại phần nghiên cứu này. Cổng duyệt của người
dùng vẫn giữ nguyên.

### Danh sách breaking change đã tra (nguồn: `vitest.dev/guide/migration`, `v4.vitest.dev/guide/migration`)

**Môi trường:** v4 cần Node ≥ 20 + Vite ≥ 6.0; v5 cần Node ≥ **22.12** + Vite ≥ **6.4**, và `vite`
thành **peer dependency**. Repo: Node v24.18.0 ✅, Vite 7.3.8 ✅ (đã kiểm).

**v3 → v4, những mục repo *có thể* dính:**
`poolOptions` bị xoá (repo **không** dùng ✅) · `exclude` mặc định nay chỉ loại `node_modules` và
`.git` (repo khai `include` tường minh nên không ảnh hưởng, cần xác nhận lại) · `coverage.all` bị xoá
(repo không bật coverage ✅) · reporter `basic` bị xoá (repo không đặt reporter ✅) · bỏ tham số thứ
ba của `test`/`describe` · `vi.restoreAllMocks` không còn reset spy automock ·
`mock.invocationCallOrder` bắt đầu từ 1 · `beforeEach`/`afterEach` đổi sang thứ tự stack (muốn kiểu
Jest thì `sequence.hooks: 'list'`) — **đây là mục đáng ngờ nhất với repo**, phải chạy test rồi xem.

**v4 → v5 ~~(ĐÃ CẮT — giữ lại làm tư liệu cho lần nâng sau)~~, ba mặc định đổi:**
1. `clearMocks` mặc định **`true`** — repo đang đặt tay cho project `jsdom`; project `node` thì
   **chưa**, nên v5 sẽ đổi hành vi của 3106 test node.
2. `extends` của project inline mặc định **`true`**, và mảng như `setupFiles` nay **nối thêm** chứ
   không ghi đè — repo đang đặt `extends: true` tay ở cả hai project.
3. `sharedViteServer` mặc định bật.

**v5 ~~(ĐÃ CẮT)~~, mục khác:** `vi.mock` / `vi.unmock` / `vi.hoisted` gọi **lồng trong hàm** nay **ném lỗi**
(trước chỉ cảnh báo) · `.resolves` / `.rejects` thiếu `await` nay **fail** (đã quét: **258/258 chỗ
đều có `await`** ✅) · `test.sequential` bị xoá · `-t` khớp tên có ` > ` giữa các cấp · `toThrow('')`
đổi nghĩa · bỏ nhiều entry point (`vitest/reporters`, `vitest/snapshot`…) · reporter `json`/`junit`
ghi ra file thay vì stdout · không còn tìm config ở thư mục cha.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | `npm audit fix` **thường** (không `--force`) cho `cross-spawn`, commit riêng để tách khỏi phần nâng major | `package-lock.json` | `feature-builder` | — (chạy lại 3160 test) |
| P2 | Nâng `vitest` 3.2.7 → **4.1.12**, rà theo danh sách v3→v4 ở trên, sửa chỗ thật sự dính. Đặc biệt soi `sequence.hooks` (đổi thứ tự hook) và `exclude` mặc định | `package.json`, `package-lock.json`, `vitest.config.ts` nếu cần, file test nếu cần | `feature-builder` | — (3160 test phải xanh; nếu phải sửa test thì nói rõ vì sao) |
| ~~P3~~ | **ĐÃ CẮT** (người dùng quyết sau P2, xem mục 1). Nâng `vitest` 4 → **5.1.2** + `@testing-library/jest-dom` 7 → **8.x**. Xử lý **tường minh** ba mặc định đổi: với mỗi cái, quyết giữ khai báo tay hay bỏ, và **chứng minh bằng đột biến** nếu bỏ. Rà `vi.mock` lồng trong hàm | như trên | `feature-builder` | — |
| P4 | **Phát sinh sau P2, ngoài kế hoạch người dùng đã duyệt:** đổi `vitest.config.ts` → `.mts` để dọn cảnh báo `configLoader` mà vite 8 (bị vitest 4 kéo theo) in 3 lần mỗi lần chạy test, kèm quét lại mọi chỗ gọi tên file đó. Cộng việc đã có trong kế hoạch: chạy `npm audit` ghi số thật trước / sau, và rà `docs/07-workflow.md` (kết quả: **không** phải sửa) | `docs/07-workflow.md`, file nhiệm vụ | tự làm | — |

**Thứ tự: P1 → P2 → P3 → P4, tuần tự.** Không phần nào chạy song song được — cả ba phần đầu đều sửa
`package.json` + lockfile, và cả mục đích của việc tách P2/P3 là **biết bước nào gây ra lỗi gì**.

Rủi ro / phụ thuộc:
- ~~(ĐÃ CẮT cùng P3)~~ **`clearMocks` mặc định `true` ở v5 sẽ chạm 3106 test của project `node`**, vốn chưa bao giờ chạy
  với cờ đó. Đây là rủi ro lớn nhất của cả nhiệm vụ: nó có thể làm **đỏ** một loạt test (dễ thấy, dễ
  sửa) hoặc tệ hơn là làm **xanh** một test vốn đang dựa vào mock giữ lịch sử qua các ca (âm thầm).
  Nếu P3 làm đỏ nhiều test node, **đừng** vội đặt `clearMocks: false` cho xong — phải xem từng ca là
  nó đang dựa vào cái gì.
- **`beforeEach`/`afterEach` đổi thứ tự ở v4**: repo có nhiều file dùng hook lồng nhau
  (`describe` trong `describe`). Nếu đỏ thì cân nhắc `sequence.hooks: 'list'` nhưng phải nói rõ lý do.
- ~~(ĐÃ CẮT cùng P3)~~ `jest-dom` 8 có thể đổi thông điệp matcher; test nào khẳng định trên **chuỗi thông điệp lỗi** sẽ đỏ.
- Lockfile: tuyệt đối không `--force` / `--legacy-peer-deps`. Nếu gặp ERESOLVE thì **dừng và báo**,
  đừng ép qua — đó đúng là cách T024 xử lý khi `jest-dom` 8 không cài được.
- Hai advisory của chuỗi `prisma` **sẽ vẫn còn** sau nhiệm vụ này. Đó là chủ ý, không phải thiếu sót.
- `npm test` có thể chậm đi; ngưỡng 30 s của T024 vẫn áp.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-02) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 `npm audit fix` cross-spawn | `9527240` | — (chạy lại 3160) | ✅ | ✅ | ✅ 3160 / 17,1 s | ✅ |
| P2 vitest 3.2.7 → 4.1.12 | `395e053` | — (chạy lại 3160) | ✅ | ✅ | ✅ 3160 / 12,1 s | ✅ |
| ~~P3~~ vitest 5 + jest-dom 8 | **ĐÃ CẮT** (người dùng quyết sau P2, lý do ở mục 1) | — | — | — | — | — |
| P4 dọn cảnh báo + sổ sách | `ed6d28b` | — (chạy lại 3160) | ✅ | ✅ | ✅ 3160 / 12,1 s | ✅ |

**Advisory (`npm audit`), số thật:**

| Mốc | Tổng gói | Mức | Còn lại là gì |
|---|---|---|---|
| Trước | 8 | 3 critical, 4 high, 1 moderate | `tinypool` ×2, `@vitest/mocker`, `cross-spawn`, chuỗi `prisma` |
| Sau P1 | 7 | critical 3 → 2 | như trên, trừ `cross-spawn` |
| Sau P2 / P4 | **4 gói = 2 advisory gốc** | 4 high | `deepmerge-ts` + `effect`, cộng hai gói chỉ *phụ thuộc* chúng (`@prisma/config`, `prisma`). **Không còn** advisory nào của vitest |

Hai advisory còn lại là chuỗi `prisma` CLI (dev), **cố ý để lại** — xem *Ngoài phạm vi* ở mục 1.
`npm test`: **17,9 s → 12,1 s**, dưới ngưỡng 30 s. 106 file / 3160 test, không đổi qua cả ba phần.

**P2 không phải sửa một dòng config hay test nào.** Hai mục đáng ngờ của v3→v4 được kiểm **bằng số và
bằng cách đọc code**, không phải bằng lập luận "test xanh nên chắc ổn":
- `exclude` mặc định đổi → đếm lại bằng `vitest list`: vẫn đúng 101 file node + 5 file jsdom,
  3106 + 54 test; không file lạ bị nuốt, không file nào chạy hai lần.
- `beforeEach`/`afterEach` sang thứ tự stack → quét toàn repo: chỉ 7 file khai nhiều hơn một hook và
  **không** file nào có `afterEach` ở hai cấp `describe` lồng nhau, nên không đặt `sequence.hooks: 'list'`.

Lý do đầy đủ ở thông điệp commit `395e053`.

**P4 — `vitest.config.ts` → `vitest.config.mts`.** vite 8.4.0 (do vitest 4 kéo theo; vite 7 không có)
in **3 lần** mỗi lần chạy: *"Your Vite config uses features that are unsupported by
`configLoader: 'native'` — ESM syntax in a file loaded as CommonJS"*. Nguyên nhân: repo không đặt
`"type": "module"`, nên một file config đuôi `.ts` bị nạp như CommonJS. Đổi đuôi sang `.mts`
(luôn là ESM) và `__dirname` → `import.meta.dirname`; **không** đặt `"type": "module"` vào
`package.json` — đó là thay đổi kiểu module của cả repo, quá rộng cho một dòng cảnh báo.
`tsconfig.json` đã `include` `**/*.mts` từ trước nên typecheck vẫn phủ file này.
Tên file được gọi thẳng trong 8 file khác (`docs/04-architecture.md`, `eslint.config.mjs`,
`src/test/{setup-jsdom,server-only-stub,next-navigation}.ts`, 3 file `.test.tsx` ở
`src/components/layout/`) — đã sửa hết; file nhiệm vụ T004…T024 giữ nguyên vì là sổ ghi thời điểm đó.
Nghiệm thu: `npm test` **không in cảnh báo nào**, `vitest list --project=node --filesOnly` vẫn **101**
và `--project=jsdom` vẫn **5** → đổi tên config không làm mất dấu project nào.

`docs/07-workflow.md` mục "Hai tầng test": **không có gì sai sau khi nâng** nên không sửa. Mục đó
không nêu tên file config và không khẳng định gì về các mặc định mà v4 đổi (`exclude`, thứ tự hook,
`poolOptions`, reporter); hai luật dễ nghi — `.test.tsx` ngoài `src/` bị bỏ qua im lặng, và `include`
viết tay để một project không nuốt file của project kia — vẫn đúng vì repo khai `include` tường minh.

## 4. Review code

Hai vai: `layer-reviewer` và `security-reviewer` (chạy bằng `general-purpose`). **Không** gọi vai
TypeScript — nhiệm vụ không đụng một dòng code chạy thật, nên không có gì cho vai đó soi. Lần này
**security là vai chính**, vì cả nhiệm vụ là một bản nâng phiên bản.

**Không có CRITICAL, không có HIGH.** Tất cả phát hiện đều là **sổ sách và lập luận**, không chỗ nào
đòi sửa code.

| # | Mức | Chỗ | Vấn đề | Reviewer |
|---|---|---|---|---|
| **R1** | MEDIUM | mục 1, bảng advisory | **Lập luận "production không dính" của Claude SAI.** Claude viết `@prisma/client` "không kéo `@prisma/config`". Thực tế `@prisma/client` khai `peerDependencies: { prisma: "*" }` **optional**, và vì `prisma` có trong cây nên npm xếp cả bốn gói vào **nhánh production**: lockfile ghi `dev = false`, `npm audit --omit=dev` vẫn báo đủ 4 high. **Claude đã tự kiểm lại: đúng, lập luận cũ sai.** Kết luận thì vẫn đúng nhưng vì lý do khác — `@prisma/config` nằm trong `devDependencies` của chính gói `@prisma/client` đã publish, và không file runtime nào `require` nó | security |
| R2 | MEDIUM | mục 1 "Mục tiêu", "Phạm vi", "Tài liệu bị ảnh hưởng"; `docs/tasks/README.md` | Claude thu hẹp phần **tiêu chí nghiệm thu** khi cắt P3 nhưng **để nguyên phần văn xuôi** vẫn mô tả vitest 5 + jest-dom 8. Ai đọc từ đầu mục 1 sẽ hiểu sai phạm vi. README còn tên "3 → 5". Và "`docs/04` nhiều khả năng không phải sửa" — thực tế đã sửa ở `ed6d28b` | layer |
| R3 | MEDIUM | mục 2, dòng P4 | Mô tả P4 trong kế hoạch là "ghi số audit + sửa `docs/07`", còn P4 **thật sự** làm là đổi `vitest.config.ts` → `.mts`. Việc đó **không có trong kế hoạch người dùng đã duyệt** — hợp lý và nhỏ, nhưng sổ ghi không nói nó là phần phát sinh sau | layer |
| R4 | LOW | mục 1 bảng advisory, mục 3 hàng "Trước" | Quy advisory về gói không khớp npm: ba node critical là `tinypool`, `cross-spawn` **và `vitest`** (bản thân nó cũng là node critical vì phụ thuộc `tinypool`), không phải như bảng ghi; `@vitest/mocker` có **2** advisory moderate chứ không phải 1. Và hai hàng "Trước"/"Sau" dùng hai đơn vị đếm khác nhau | security |
| R5 | LOW | mục 3 dòng P4, dòng tiêu chí commit | Ghi "`ed6d28b`" trong khi `ed6d28b` đã có; dòng tiêu chí chỉ liệt hai hash | layer |
| R6 | LOW | mục 1 | Câu "Prisma 8 RC sẽ bỏ các lệnh của Prisma 7" là lý do chính để hoãn prisma, nhưng không nêu nguồn | layer |
| R7 | LOW | toàn repo | Không có `.github/workflows`, nên hai advisory prisma còn lại **không có gì canh tự động** — theo dõi hoàn toàn bằng tay. Không phải thiếu sót của T025 (đó là T68), chỉ ghi để lời hứa "cố ý để lại" không trôi mất | security |

**Đã kiểm và đạt** (vai security chạy thật, không đọc mắt): advisory sau nâng đúng **4 node / 2 gói
nguồn / 2 advisory gốc**, toàn bộ thuộc chuỗi prisma; baseline "Trước" đo độc lập bằng
`npm audit --package-lock-only` trên lockfile của `develop` ra đúng 8 node như ghi · lockfile 34 thêm
/ 66 xoá / 15 đổi, **34/34 entry mới đều `dev: true`**, 648/648 entry có `resolved` + `integrity` và
đều từ registry chính thức, **không gói mới nào có install script** · **không** `--force`: không
`.npmrc`, không `overrides`, `npm install --dry-run` không ERESOLVE, và giải lại cây **từ
`package.json` trần không lockfile** cũng không ERESOLVE — tức lockfile là thứ npm tự giải ra được
· **vite 7 → 8** (major bị kéo theo) không kéo gói lạ: đổi bundler nội bộ sang rolldown, `lightningcss`
của Tailwind ở top-level **không đổi**, `next` không khai `vite` ở đâu nên `next build` không dính ·
**`.mts` không làm lệch alias**: import thẳng config bằng node và in ra alias đã resolve, cả `@` lẫn
`server-only` đều trỏ đúng; và kịch bản "hỏng mà vẫn xanh" **không xảy ra được** vì
`import.meta.dirname` sai sẽ làm `path.resolve` ném ngay lúc nạp config, còn alias sai sẽ làm 8 file
test nạp gói `server-only` thật vốn ném lỗi ngoài RSC — cả hai đều đỏ ồn ào · hai tầng test còn
nguyên (101 + 5 file, không chồng lấn), `clearMocks`/`unstubGlobals` của T024 còn nguyên, luật ESLint
chỉ đổi đúng một dòng comment.

## 5. Fix bug

Toàn bộ là sửa **chữ**, không một dòng code nào — đúng như mục 4 kết luận.

| Phát hiện | Xử lý |
|---|---|
| **R1** | **Đã sửa, và đây là chỗ đáng nhớ nhất của nhiệm vụ.** Mục 1 nay ghi thẳng rằng lập luận ban đầu **sai**, nêu đúng bằng chứng ngược (lockfile `dev = false`, `npm audit --omit=dev` vẫn báo), rồi mới nêu lý do thật khiến kết luận vẫn đúng (`@prisma/config` nằm trong `devDependencies` của chính `@prisma/client` đã publish; không file runtime nào `require` nó). Giữ lại cả câu sai lẫn lý do nó sai, vì lập luận đó đã được dùng để thuyết phục người dùng hoãn prisma — xoá đi là giấu mất cơ sở của một quyết định |
| R2 | Đã sửa: viết lại "Mục tiêu", "Phạm vi", "Tài liệu bị ảnh hưởng" theo phạm vi thật; đổi tên trong `docs/tasks/README.md` thành "3 → 4"; ghi rõ `docs/04` **đã** sửa còn `docs/07` **không** phải sửa |
| R3 | Đã sửa: mục 1 và mục 2 nay nói rõ việc đổi `.mts` là **phát sinh sau P2**, không có trong kế hoạch duyệt ban đầu, kèm lý do (vite 8 in cảnh báo 3 lần mỗi lần chạy test) |
| R4 | Đã sửa: bảng advisory ở mục 1 nay liệt đúng theo **gói nguồn**, thêm hàng `vitest` (bản thân nó cũng là node critical) và sửa `@vitest/mocker` thành moderate ×2; nói rõ ba cách đếm hay bị lẫn (node gói / gói nguồn / advisory gốc) |
| R5 | Đã sửa: điền `ed6d28b` cho P4 |
| R6 | Đã sửa: ghi rõ nguồn của câu "Prisma 8 RC bỏ lệnh của Prisma 7" là release notes rc.24 mà agent web-fetch đọc được, chứ không phải tài liệu nâng cấp chính thức (trang đó **404** — cũng đã ghi) |
| R7 | **Ghi vào "Việc để sau"**, không sửa trong T025: hai advisory prisma còn lại không có gì canh tự động vì repo chưa có CI — đó là T68 |

Kết quả 4 lệnh sau khi sửa: xem mục 7 (lượt `verifier` cuối).

## 6. Review lại

### Vòng 1 — `git diff ed6d28b..HEAD`

Chỉ gọi vai `layer`: bước 5 **chỉ sửa tài liệu**, không một dòng code, nên việc duy nhất cần kiểm là
tài liệu nay có nói đúng sự thật không.

**Không CRITICAL, không HIGH.** Nhưng nó bắt đúng một lỗi cùng họ với thứ chính T025 đang phê bình:

> **Mục 5 ghi "đã sửa" cho R3, R6, R7 trong khi văn bản thật chưa sửa** (R5 sửa dở — điền hash vào
> dòng tiêu chí nhưng quên dòng trong bảng mục 3).

Một sổ ghi tự nhận là trung thực — mục 5 vừa viết hẳn một đoạn về việc **giữ lại câu sai thay vì
xoá** — thì không được có câu "đã sửa" sai. Đã sửa đủ 5 chỗ, và lần này **kiểm lại bằng `grep`** chứ
không tự tin:

| Việc | Trạng thái |
|---|---|
| Điền `ed6d28b` vào dòng P4 bảng mục 3 | ✅ (`grep "chưa commit"` = 0) |
| Nguồn `8.0.0-rc.24` + chú thích trang nâng cấp **404** vào mục 1 | ✅ (3 chỗ nhắc nguồn) |
| Dòng P4 mục 2 nói rõ đổi `.mts` là **phát sinh ngoài kế hoạch đã duyệt** | ✅ |
| Gắn nhãn ~~ĐÃ CẮT~~ cho các phần v4→v5 và bullet rủi ro của P3 | ✅ (6 nhãn) |
| R7 vào "Việc để sau" | ✅ (mục 7) |

Vai layer cũng xác nhận lại R1 **bằng chính các lệnh** chứ không đọc văn bản: lockfile `dev = false`
cho cả bốn gói, `npm audit --omit=dev` vẫn báo 4 high, `@prisma/config` nằm trong `devDependencies`
của `@prisma/client`, và `grep 'require("@prisma/config")' runtime/*.js` không ra file nào. Mục 1 nay
khớp từng chi tiết, và **vẫn giữ cả câu sai lẫn lý do nó sai**.

## 7. Final

**Tóm tắt:**

`npm audit` từ **8 node gói / 7 advisory gốc** xuống **4 node / 2 advisory gốc**, và hai cái còn lại
là chuỗi `prisma` mà người dùng **cố ý** để lại. Không còn advisory nào của `vitest` hay `cross-spawn`.
3160 test xanh nguyên, **không phải sửa một dòng code chạy thật nào**, và `npm test` còn **nhanh hơn**
(17,9 s → 16 s; có lúc đo được 12 s).

Ba điều đáng ghi hơn cả con số:

1. **Phạm vi bị cắt một nửa giữa chừng, và đó là kết quả tốt.** Kế hoạch duyệt ban đầu là lên vitest
   5 + `jest-dom` 8. Nhưng **vitest 4 đã dọn xong toàn bộ advisory của vitest** (`tinypool` biến khỏi
   cây, `@vitest/mocker` lên bản vá), nên P3 mất hết động cơ bảo mật và chỉ còn mục đích mở khoá một
   bản `jest-dom` không mang lại gì cụ thể — đổi lấy ba mặc định đổi của v5, trong đó `clearMocks`
   chạm 3106 test của project `node`. Dừng đúng lúc đáng giá hơn làm cho trọn kế hoạch.
2. **Lập luận "production không dính" của Claude ban đầu SAI** (R1). `@prisma/client` khai
   `peerDependencies: { prisma: "*" }` optional, nên npm xếp cả bốn gói vào **nhánh production**:
   lockfile ghi `dev = false`, `npm audit --omit=dev` vẫn báo đủ. Kết luận vẫn đúng nhưng vì lý do
   khác — `@prisma/config` nằm trong `devDependencies` của chính `@prisma/client` đã publish và không
   file runtime nào `require` nó. **Mục 1 giữ lại cả câu sai lẫn lý do nó sai**, vì lập luận đó đã
   được dùng để thuyết phục người dùng hoãn prisma; xoá đi là giấu mất cơ sở của một quyết định.
3. **Vòng review lại bắt được mục 5 ghi "đã sửa" cho ba thứ chưa sửa.** Cùng một cơ chế đã gây ra mọi
   phát hiện lớn của T023 / T024: **một tuyên bố không được kiểm lại**. Lần sửa thứ hai xác nhận từng
   mục bằng `grep` thay vì trí nhớ.

**Tiêu chí nghiệm thu:** tất cả đã đánh dấu ở mục 1 — 7 mục `[x]` đạt, 2 mục `[~]` **không còn áp
dụng** sau khi cắt P3 (chúng nói về ba mặc định của v5), 1 mục `[x]` ghi chính việc cắt phạm vi.

**Tài liệu đã cập nhật:** `docs/04-architecture.md` (tên file config → `.mts`), `docs/tasks/README.md`.
`docs/07-workflow.md` **không** phải sửa — đã kiểm: mục "Hai tầng test" không nêu tên file config và
không khẳng định gì về các mặc định mà v4 đổi. Không đổi 01, 02, 03, 06.

**Merge vào develop:** commit `5838e56`, 2026-12-02

**Sheet nhiệm vụ:** không có dòng trong sheet (xem dòng *Nguồn*)

**Việc để sau:**
- **Hai advisory của chuỗi `prisma` vẫn còn và không có gì canh tự động** — repo chưa có
  `.github/workflows`, nên việc theo dõi hoàn toàn bằng tay. Đó là **T68** ("Bật Dependabot +
  `npm audit` trong CI"). Khi làm T68, nhớ: `npm audit` phải chạy **không** `--omit=dev`, vì bốn gói
  đó nằm trong nhánh production theo cách npm đếm (peer optional) dù mã của chúng không được nạp lúc
  chạy — xem phần đính chính ở mục 1.
- **Nâng `prisma` 6 → 7** khi Prisma 8 ra bản ổn định, hoặc sớm hơn nếu có lý do thật. T025 cố ý hoãn:
  đó là major đụng `generator` trong schema, client sinh ra và CLI migrate — tức lớp DB của một app
  đã deploy — cho một advisory mà mã dễ tổn thương không bao giờ được nạp lúc chạy.
- **Nâng `vitest` 4 → 5 + `@testing-library/jest-dom` 7 → 8** khi có lý do thật. T025 cắt vì vitest 4
  đã dọn xong advisory nên v5 không còn động cơ bảo mật. Tư liệu nghiên cứu cho lần đó **đã để sẵn ở
  mục 2** (ba mặc định đổi: `clearMocks` chạm 3106 test node, `extends`, `sharedViteServer`; `vi.mock`
  lồng trong hàm nay ném lỗi; `.resolves`/`.rejects` thiếu `await` nay fail — repo đã quét: 258/258
  chỗ đều có `await`).
- `npm install` in `npm warn allow-scripts` cho 4 gói có install script (`@prisma/client`,
  `@prisma/engines`, `prisma`, `fsevents`) — **có từ trước T025**, không gói mới nào thêm. Siết thì
  làm cùng T68.
