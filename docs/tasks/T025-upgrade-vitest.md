# T025 · Nâng Vitest 3 → 4 (dọn advisory devDependency)

| | |
|---|---|
| Nhánh | `chore/T025-upgrade-vitest` |
| Tạo từ | `develop` @ `751935b` |
| Trạng thái | 3-build |
| Ngày tạo | 2026-12-02 |

Nguồn: **không có dòng trong sheet**. Việc này do review bảo mật của T024 nêu ra và người dùng yêu cầu
làm tiếp. Dòng gần nhất là **T68** "Bật Dependabot + npm audit trong CI" (`Chưa làm`) — nhưng đó là
việc **tự động hoá** việc theo dõi, còn đây là một lần dọn thủ công; T025 không sửa dòng T68.

## 1. Docs – yêu cầu

**Mục tiêu:** dọn các advisory `npm audit` đến từ `vitest`, bằng cách nâng Vitest **3.2.7 → 5.1.2**
(đi qua 4 trước), rồi nâng `@testing-library/jest-dom` **7 → 8** mà vitest 5 mở khoá, cộng một
`npm audit fix` thường cho `cross-spawn`. **3160 test phải còn xanh.**

**Bối cảnh đã xác minh — đọc trước khi đánh giá mức độ gấp:**
`npm audit` báo 8 lỗ (3 critical, 4 high, 1 moderate), nhưng **cả 8 đều chỉ ở `devDependencies`**:

| Gói | Mức | Bị kéo bởi | Chạm production? |
|---|---|---|---|
| `tinypool` | critical ×2 | `vitest` (dev) | không |
| `@vitest/mocker` | moderate | `vitest` (dev) | không |
| `cross-spawn` | critical | `eslint` (dev) | không |
| `deepmerge-ts`, `effect` | high | `@prisma/config` ← `prisma` CLI (dev) | không |

`@prisma/client` (gói runtime, nằm trong `dependencies`) **không** kéo `@prisma/config` — đã kiểm bằng
`npm ls`. Nên bundle đang chạy trên Vercel không dính gì; đây là vệ sinh máy dev và CI.

**Phạm vi người dùng đã chọn** (sau khi biết hai dữ kiện trên và việc Prisma 8 RC sẽ bỏ các lệnh của
Prisma 7): **chỉ vitest, không prisma.**
- Nâng `vitest` 3.2.7 → **4.1.12** trước, chạy đủ 4 lệnh, rồi mới → **5.1.2**. Không nhảy thẳng: v4
  đổi `poolOptions` / `exclude` / mock, còn v5 đổi **ba giá trị mặc định** (`clearMocks`, `extends`,
  `sharedViteServer`) có thể làm test sai âm thầm — tách hai bước để biết cái nào gây ra cái gì.
- Nâng `@testing-library/jest-dom` 7.0.1 → **8.x** (bản 8 đòi peer `vitest >=5 <6`, nên T024 phải pin
  7; vitest 5 mở khoá nó).
- `npm audit fix` **thường** (không `--force`) cho `cross-spawn`.
- Rà `vitest.config.ts` và toàn bộ file test theo danh sách breaking change đã tra từ tài liệu chính
  thức (chép vào mục 2), sửa chỗ nào thật sự dính.
- Cập nhật `docs/07-workflow.md` nếu quy tắc viết test đổi theo (vd. `clearMocks` nay là mặc định).

**Ngoài phạm vi:**
- **Prisma 6 → 7** — người dùng đã chọn để lại. Lý do: nó là major đụng `generator` trong schema,
  client sinh ra và CLI migrate, tức đụng lớp DB của một app đã deploy, cho một advisory chỉ ảnh
  hưởng CLI trên máy dev; và Prisma 8 RC sẽ bỏ các lệnh của Prisma 7 nên có thể phải làm lại. Hai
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
- [ ] `npm audit` **không còn** advisory nào thuộc `vitest` (`tinypool`, `@vitest/mocker`) hay
      `cross-spawn`. Còn đúng 2 advisory của chuỗi `prisma` (`deepmerge-ts`, `effect`) — ghi số thật
      trước / sau vào mục 3.
- [ ] Không dùng `--force` / `--legacy-peer-deps` ở bất kỳ bước nào; `npm ls --all` không có dòng
      `invalid`; lockfile do npm sinh (khớp `node_modules/.package-lock.json`).
- [ ] **3160 test còn xanh**, phân đúng hai project (node 3106, jsdom 54), không file nào chạy hai lần.
- [ ] 4 lệnh (`typecheck`, `lint`, `test`, `build`) xanh.
- [ ] `npm test` ≤ **30 s** (ngưỡng từ T024); ghi số trước / sau vào mục 3.
- [~] **Không còn áp dụng** sau khi cắt P3. Ba giá trị mặc định đổi ở v5 được xử lý **tường minh**, không để mặc định mới âm thầm đổi hành
      vi: `clearMocks` (v5 mặc định `true` — repo đang đặt tay cho project `jsdom`), `extends` của
      project inline (v5 mặc định `true` — repo đang đặt tay), `sharedViteServer`. Với mỗi cái, nói rõ
      ở mục 3 là giữ nguyên khai báo tay hay bỏ đi vì đã trùng mặc định, và vì sao.
- [~] **Không còn áp dụng** sau khi cắt P3. Nếu bỏ một khai báo vì trùng mặc định mới: **chứng minh bằng đột biến** rằng hành vi không đổi
      (vd. bỏ `clearMocks` khỏi config thì test vẫn xanh, và xoá nó **cùng với** việc hạ vitest về 4
      thì đỏ) — theo đúng quy tắc "một test chỉ có giá trị khi nó đỏ được" ở `docs/07`.
- [x] Mỗi bước một commit riêng, mỗi commit 4 lệnh xanh, để bisect được (`9527240` audit fix, `395e053` vitest 4).

**Tài liệu bị ảnh hưởng:** 07 quy trình (mục "Hai tầng test" — quy tắc viết test có thể đổi theo mặc
định mới của v5). 04 kiến trúc chỉ nhắc `vitest.config.ts` chung chung, nhiều khả năng không phải sửa.
Không đổi 01, 02, 03, 06.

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

**v4 → v5, ba mặc định đổi (nguy hiểm nhất vì âm thầm):**
1. `clearMocks` mặc định **`true`** — repo đang đặt tay cho project `jsdom`; project `node` thì
   **chưa**, nên v5 sẽ đổi hành vi của 3106 test node.
2. `extends` của project inline mặc định **`true`**, và mảng như `setupFiles` nay **nối thêm** chứ
   không ghi đè — repo đang đặt `extends: true` tay ở cả hai project.
3. `sharedViteServer` mặc định bật.

**v5, mục khác:** `vi.mock` / `vi.unmock` / `vi.hoisted` gọi **lồng trong hàm** nay **ném lỗi**
(trước chỉ cảnh báo) · `.resolves` / `.rejects` thiếu `await` nay **fail** (đã quét: **258/258 chỗ
đều có `await`** ✅) · `test.sequential` bị xoá · `-t` khớp tên có ` > ` giữa các cấp · `toThrow('')`
đổi nghĩa · bỏ nhiều entry point (`vitest/reporters`, `vitest/snapshot`…) · reporter `json`/`junit`
ghi ra file thay vì stdout · không còn tìm config ở thư mục cha.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | `npm audit fix` **thường** (không `--force`) cho `cross-spawn`, commit riêng để tách khỏi phần nâng major | `package-lock.json` | `feature-builder` | — (chạy lại 3160 test) |
| P2 | Nâng `vitest` 3.2.7 → **4.1.12**, rà theo danh sách v3→v4 ở trên, sửa chỗ thật sự dính. Đặc biệt soi `sequence.hooks` (đổi thứ tự hook) và `exclude` mặc định | `package.json`, `package-lock.json`, `vitest.config.ts` nếu cần, file test nếu cần | `feature-builder` | — (3160 test phải xanh; nếu phải sửa test thì nói rõ vì sao) |
| ~~P3~~ | **ĐÃ CẮT** (người dùng quyết sau P2, xem mục 1). Nâng `vitest` 4 → **5.1.2** + `@testing-library/jest-dom` 7 → **8.x**. Xử lý **tường minh** ba mặc định đổi: với mỗi cái, quyết giữ khai báo tay hay bỏ, và **chứng minh bằng đột biến** nếu bỏ. Rà `vi.mock` lồng trong hàm | như trên | `feature-builder` | — |
| P4 | Chạy `npm audit` và ghi số thật trước / sau; cập nhật `docs/07-workflow.md` nếu quy tắc viết test đổi theo mặc định mới của v5 | `docs/07-workflow.md`, file nhiệm vụ | tự làm | — |

**Thứ tự: P1 → P2 → P3 → P4, tuần tự.** Không phần nào chạy song song được — cả ba phần đầu đều sửa
`package.json` + lockfile, và cả mục đích của việc tách P2/P3 là **biết bước nào gây ra lỗi gì**.

Rủi ro / phụ thuộc:
- **`clearMocks` mặc định `true` ở v5 sẽ chạm 3106 test của project `node`**, vốn chưa bao giờ chạy
  với cờ đó. Đây là rủi ro lớn nhất của cả nhiệm vụ: nó có thể làm **đỏ** một loạt test (dễ thấy, dễ
  sửa) hoặc tệ hơn là làm **xanh** một test vốn đang dựa vào mock giữ lịch sử qua các ca (âm thầm).
  Nếu P3 làm đỏ nhiều test node, **đừng** vội đặt `clearMocks: false` cho xong — phải xem từng ca là
  nó đang dựa vào cái gì.
- **`beforeEach`/`afterEach` đổi thứ tự ở v4**: repo có nhiều file dùng hook lồng nhau
  (`describe` trong `describe`). Nếu đỏ thì cân nhắc `sequence.hooks: 'list'` nhưng phải nói rõ lý do.
- `jest-dom` 8 có thể đổi thông điệp matcher; test nào khẳng định trên **chuỗi thông điệp lỗi** sẽ đỏ.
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
| P4 dọn cảnh báo + sổ sách | chưa commit | — (chạy lại 3160) | ✅ | ✅ | ✅ 3160 / 12,1 s | ✅ |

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

Reviewer đã chạy:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | | | | |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa / bỏ qua: lý do | |

Kết quả 4 lệnh sau khi sửa:

## 6. Review lại

Vòng 1:

## 7. Final

**Tóm tắt:**

**Tiêu chí nghiệm thu:** (đánh dấu ở mục 1)

**Tài liệu đã cập nhật:**

**Merge vào develop:** commit `<hash>`, ngày

**Sheet nhiệm vụ:** không có dòng trong sheet (xem dòng *Nguồn*)

**Việc để sau:**
-
