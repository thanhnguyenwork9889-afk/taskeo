# T024 · Hạ tầng test component (vitest project dùng jsdom)

| | |
|---|---|
| Nhánh | `test/T024-jsdom-component-tests` |
| Tạo từ | `develop` @ `965a0cb` |
| Trạng thái | done |
| Ngày tạo | 2026-12-01 |

Nguồn: **không có dòng trong sheet**. Người dùng yêu cầu ngay sau T023, khi báo cáo cuối của T023 chỉ
ra đây là lần thứ ba liên tiếp lỗ này quyết định chất lượng review. Dòng gần nhất trong sheet là
**T61** "Test tích hợp cho API route + e2e luồng tạo / hoàn thành công việc" (`Chưa làm`) — nhưng T61
nói về test tích hợp API và e2e, còn nhiệm vụ này là tầng ở giữa (test component / hook). Nêu ra để
người dùng quyết có thêm một dòng mới cho sheet hay không; T024 **không** tự sửa dòng T61.

## 1. Docs – yêu cầu

**Mục tiêu:** cho repo chạy được test component và test hook, bằng cách thêm một vitest project dùng
`environment: "jsdom"` bên cạnh project `node` sẵn có. Rồi **dùng ngay** hạ tầng đó để đóng đúng
những lỗ mà ba nhiệm vụ gần nhất đã chỉ ra, thay vì để nó nằm không.

**Vì sao cần** (ba lần liên tiếp, đều ghi trong file nhiệm vụ):
- **T020 / T021**: khung chờ, khối lỗi, lời mời kết nối chỉ nghiệm thu được bằng tay.
- **T022**: review bắt `enabled: !isDemo` đã thành **code chết** — xoá điều kiện demo mà 126 test vẫn
  xanh, vì không test nào chạm được phần nối dây.
- **T023**: cùng loại lỗi còn lại ở bốn dòng `useQuery(plan.x)` trong `use-search-data.ts` (đổi chỗ
  hai nguồn thì 3106 test vẫn xanh); và lỗi `Modal` trả focus sai chỉ lộ ra khi mở thật bằng trình
  duyệt, 4 lệnh xanh không thấy.

**Phạm vi:**
- `vitest.config.ts` chuyển sang **hai project**: `node` (giữ nguyên `include: ["src/**/*.test.ts"]`,
  `environment: "node"`) và `jsdom` mới (`include: ["src/**/*.test.tsx"]`, `environment: "jsdom"`).
  Phân tách theo **đuôi file** để không file nào chạy nhầm môi trường, và để `npm test` vẫn là một
  lệnh duy nhất chạy cả hai.
- Thêm devDependency: `jsdom`, `@testing-library/react`, `@testing-library/user-event`,
  `@testing-library/jest-dom` (matcher). **Không** thêm `@vitejs/plugin-react`: `tsconfig` đã đặt `"jsx": "react-jsx"` và Vite chuyển
  thẳng vào `tsconfigRaw` của esbuild, nên JSX tự chạy automatic runtime; plugin chỉ thêm
  react-refresh, vô dụng trong test. Cần thêm `@testing-library/dom` (RTL v16 đẩy nó thành peer).
- File setup dùng chung (`src/test/setup-jsdom.ts`): `@testing-library/jest-dom`, `cleanup()` sau mỗi
  test, và các stub tối thiểu mà jsdom thiếu nhưng code đang dùng (`matchMedia`, `scrollIntoView`,
  `ResizeObserver` — chỉ thêm cái nào thật sự cần, không thêm sẵn).
- Helper render dùng chung (`src/test/render.tsx`): bọc `QueryClientProvider` với `QueryClient`
  riêng từng test (`retry: false`), và bọc `UIContext` với một viewer giả cấu hình được
  (`isDemo`, `driveConnected`, `calendarConnected`) — vì gần như mọi component của repo cần hai thứ
  này.
- **Dùng ngay để đóng lỗ**, ưu tiên đúng ba chỗ đã biết là không có gì chặn:
  1. `use-search-data.ts` — bốn `useQuery(plan.x)` nối đúng nguồn (đổi chỗ hai nguồn phải đỏ), và
     **chế độ demo không gửi request nào** (khẳng định trên `fetch` giả, không phải trên cờ).
  2. `search-dialog.tsx` — ↑/↓ + Enter chọn đúng dòng; Esc trả focus về phần tử trước đó
     (chính là lỗi `Modal` của T023, nay phải có test chặn); nhóm Tài liệu ra **lời mời kết nối** chứ
     không ra khối lỗi khi chưa cấp Drive; 401 ra câu "hết phiên" không có nút Thử lại.
  3. `components/ui/modal.tsx` — `Modal` trả focus về phần tử đã mở nó, kể cả khi bên trong có ô nhập
     `autoFocus` (ca mà `7486801` sửa mà chưa có test nào giữ).
- `eslint.config.mjs` và `tsconfig.json` nhận file `.test.tsx` mà không báo lỗi.
- `docs/04-architecture.md` + `docs/07-workflow.md`: ghi rõ repo nay có **hai** tầng test, file nào
  thuộc tầng nào, và quy tắc "logic thuần vẫn ưu tiên tách ra `.test.ts`".

**Ngoài phạm vi:**
- e2e thật (Playwright) — đó là T48 / T61.
- Test tích hợp cho API route chạy với DB thật — T61.
- Viết test component cho **toàn bộ** component sẵn có. T024 chỉ dựng hạ tầng + phủ ba chỗ đã biết là
  thủng; phần còn lại bổ sung dần khi sửa tới.
- Đổi ngưỡng / luật phủ (coverage threshold), thêm CI — T52.
- Đụng vào test `.test.ts` hiện có: 3106 test phải còn xanh **nguyên**, không sửa một dòng.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] `npm test` chạy **cả hai** project trong một lệnh; 3106 test cũ còn xanh không sửa dòng nào.
- [x] File `.test.tsx` **trong `src/`** chạy ở `jsdom`, file `.test.ts` vẫn chạy ở `node`; hai
      `include` rời nhau nên không file nào chạy hai lần hay chạy nhầm môi trường. Chỉ bảo đảm
      được chừng đó: file `.test.tsx` đặt **ngoài** `src/` vẫn bị bỏ qua **im lặng** — chống đặt
      sai chỗ là việc **chưa làm** (vào "Việc để sau"), hiện chỉ có quy ước ghi ở `docs/04` + `07`.
- [x] `npm run typecheck` và `npm run lint` xanh với các file `.test.tsx` mới.
- [x] Test nối dây `use-search-data.ts`: tạm đổi chỗ **`plan.projects` ↔ `plan.spaces`** thì test
      đỏ (chứng minh bằng cách thử thật, ghi vào mục 3). Phải đúng cặp này: mọi cặp khác đều bị
      `tsc` bắt ngay (kiểu dữ liệu khác nhau) nên chứng minh bằng chúng là tự lừa mình.
- [x] Test "chế độ demo không gửi request" phải chặn **cả hai** lớp, vì khẳng định trên `fetch`
      chỉ giết được lớp thứ hai:
      - [ ] bỏ `!isDemo` trong `searchQueryGates` → test đỏ (`fetch` spy bị gọi);
      - [ ] bỏ nhánh `isDemo ?` ở `SearchDialogBranch` → test đỏ (kết quả gieo vào store không hiện).
      Chỉ khẳng định trên `fetch` là lặp lại đúng hình thái lỗi T022 ở một tầng cao hơn.
- [x] Test `Modal` trả focus: **tạm hoàn nguyên bản sửa `7486801` thì test đỏ** (chứng minh thật).
- [x] Test hộp thoại tìm kiếm phủ: ↑/↓ + Enter, Esc trả focus, lời mời kết nối Drive, câu 401
      không có nút Thử lại. (Phím tắt Ctrl+K nằm ở `app-shell.tsx`, không ở hộp thoại — tiêu chí
      riêng ở dưới.)
- [x] Test `AppShell`: Ctrl+K và Cmd+K mở; Ctrl+Shift+K / Ctrl+Alt+K không mở; đã có một
      `[role="dialog"]` thì Ctrl+K **không** mở thêm cái thứ hai (ca N1 của T023, nay chưa test nào
      giữ). Nếu phần này sa lầy quá một lượt thì **cắt** và ghi vào "Việc để sau" — không viết
      harness tự dựng lại effect của `AppShell`, đó là test tautology.
- [x] `npm test` ≤ **30 s** wall clock (baseline đo được: 14,20 s / 101 file / 3106 test); ghi số thật vào mục 3.
- [x] 4 lệnh (`typecheck`, `lint`, `test`, `build`) xanh.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc (hai tầng test), 07 quy trình (quy tắc viết test cho phần
nào). Không đổi 01, 02, 03, 06.

## 2. Kế hoạch từng phần

Lập bởi agent `Plan` (repo không có agent `planner`). Mọi con số dưới đây là **đo trên code thật**,
không phải trí nhớ — tôi đã kiểm lại bốn khẳng định chịu lực nhất: vitest **3.2.7** (nên dùng
`test.projects`, `workspace` đã deprecated từ 3.2); `test.projects` có thật trong typings;
`scrollIntoView` đúng **một** chỗ (`search-dialog.tsx:161`); `matchMedia` / `ResizeObserver` /
`IntersectionObserver` **0 chỗ** → setup chỉ stub một thứ.

Baseline đo được: `npm test` = **14,20 s**, 101 file, 3106 test.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Dựng hai vitest project (`node` / `jsdom`) bằng `test.projects`, thêm 5 devDependency, file setup, một test khói | `vitest.config.ts`, `package.json`; mới `src/test/setup-jsdom.ts`, `src/test/jsdom-env.test.tsx` | `feature-builder` | Test khói: chạy trong jsdom, matcher jest-dom hoạt động, `scrollIntoView` đã stub, `fetch` stub được. **Nghiệm thu bằng lệnh**: `vitest list --project=node` = 101 file / 3106 test, `--project=jsdom` = 1 file; ghi thời gian trước / sau |
| P2 | Helper render dùng chung + mock `next/navigation`, và người dùng đầu tiên: test chế độ demo | mới `src/test/render.tsx`, `src/test/next-navigation.ts`, `src/components/layout/use-search-data.hook.test.tsx` | `feature-builder` | `fetch` spy **chưa bao giờ** được gọi; task gieo bằng `updateWorkspace` hiện đúng nhóm; `docsState` demo là `ready`. **Chứng minh M2 + M3** |
| P3 | Test `Modal` trả focus về phần tử đã mở nó | mới `src/components/ui/modal.test.tsx` | `feature-builder` | Nút "Mở" → `<Modal>` chứa `<input autoFocus>` → Esc → `expect(openButton).toHaveFocus()`. Thêm `initialFocusRef`, `dismissible={false}`, `trapTab`. **Chứng minh M4** |
| P4 | Test phần nối dây bốn `useQuery` của `useApiSearchResults` | sửa `use-search-data.hook.test.tsx`; sửa comment lỗi thời ở `use-search-data.test.ts` | `feature-builder` | `fetch` giả rẽ theo URL, mỗi nguồn một tên độc nhất → phải ra **đúng nhóm**; `driveConnected: false` → không gọi `/api/files` + ra lời mời; ngắt Drive giữa phiên → tên file cũ biến mất (ca S1 của T023); `retry()` chỉ gọi nguồn đang bật. **Chứng minh M1** |
| P5 | Test hộp thoại tìm kiếm: bàn phím, Esc trả focus, lời mời Drive, câu 401 | mới `src/components/layout/search-dialog.test.tsx` | `feature-builder` | ↑/↓ đổi `aria-activedescendant`, Enter gọi `router.push` đúng href, `window.open` cho target external; Esc trả focus; `driveConnected: false` → lời mời chứ không phải khối lỗi; 401 → câu hết phiên và **không** có nút Thử lại; Enter lúc `isComposing` không điều hướng |
| P6 | Test phím tắt Ctrl+K ở `AppShell`, gồm guard không xếp lớp hai `Modal` | mới `src/components/layout/app-shell.test.tsx` | `feature-builder` | Ctrl+K → đúng **1** `[role="dialog"]`; Cmd+K mở; Ctrl+Shift+K / Ctrl+Alt+K không mở; `children` chứa sẵn `<div role="dialog">` → không mở thêm. **Chứng minh M5.** Phần rủi ro nhất |
| P7 | Quét các comment trong `src/` nay đã sai vì repo có test component | `search-dialog-parts.ts`, `search-hotkey.ts`, `ui-context.tsx`, `search-dialog.tsx` | `feature-builder` | Không test mới |
| P8 | Ghi hai tầng test vào tài liệu | `docs/04-architecture.md`, `docs/07-workflow.md` | tự làm | — |

**Thứ tự:** `P1 → (P2 ∥ P3) → (P4 ∥ P5 ∥ P6) → P7 → P8`. P4 phải sau P2 vì cùng sửa một file test.

### Năm đột biến dùng để chứng minh test thật sự chặn

Không có bảng này thì hạ tầng mới chỉ là một lớp test chạy qua — đúng thứ ba nhiệm vụ trước đã mắc.

| Mã | Tạm phá cái gì | Test nào phải đỏ | Phần |
|---|---|---|---|
| M1 | đổi chỗ `useQuery(plan.projects)` ↔ `useQuery(plan.spaces)` | nhóm Dự án / Không gian ra sai mục | P4 |
| M2 | bỏ `!isDemo` trong `searchQueryGates` | `fetch` spy bị gọi ở test demo | P2 |
| M3 | bỏ nhánh `isDemo ?` ở `SearchDialogBranch` | kết quả gieo vào store không hiện | P2 |
| M4 | hoàn nguyên `7486801` (chụp `previous` về lại trong effect) | focus không trả về nút đã mở | P3 |
| M5 | bỏ guard `document.querySelector('[role="dialog"]')` | Ctrl+K xếp lớp hộp thoại thứ hai | P6 |

**M1 phải đúng cặp `projects ↔ spaces`:** mọi cặp khác đều bị `tsc` bắt vì kiểu khác nhau, chứng minh
bằng chúng là tự lừa mình. **M4 có bẫy tautology:** nếu hộp thoại trong test không có ô nhập
`autoFocus` thì bản lỗi **vẫn** chụp đúng nút (vì `previous` đọc ở đầu effect, trước `first?.focus()`)
→ test xanh cả hai bên, vô giá trị. Test `Modal` **bắt buộc** có `<input autoFocus>`.

Rủi ro / phụ thuộc:
- **`extends: true` là bắt buộc, không phải trang trí**: project inline không tự thừa kế
  `resolve.alias`, quên là mọi `@/…` và `server-only` vỡ.
- **`include` phải viết tay**: glob mặc định của vitest khớp cả `.ts` lẫn `.tsx`, một project sẽ nuốt
  file của project kia và `.test.ts` chạy hai lần. Mặt còn lại: `.test.tsx` đặt **ngoài** `src/` vẫn
  bị bỏ qua im lặng → quy ước colocate phải ghi vào docs (P8).
- **`useRouter()` ném** nếu không có `AppRouterContext` → phải `vi.mock("next/navigation")` trong
  **từng file test**, không nhét vào `setupFiles` (mock toàn cục làm mọi test sau ngầm chạy với router
  giả mà không ai thấy). Không deep-import nội bộ Next — `AGENTS.md` cảnh báo đúng chuyện này.
- `topbar.tsx` và `drive-connect-prompt.tsx` import **tĩnh** `@/server/auth/actions` → kéo Prisma và
  `next/server` vào graph jsdom; phải mock.
- `use(viewerPromise)` + `<Suspense>`: `Promise.resolve()` vẫn suspend một tick → mọi khẳng định phải
  qua `await screen.findBy…`.
- `shouldRetryApiQuery` đặt `retry` ở **từng query** nên `retry: false` của QueryClient không thắng →
  test đường lỗi chỉ dùng 401 / 403, dùng 500 sẽ retry và làm test chập chờn.
- `user-event` v14 xung đột với `vi.useFakeTimers()` → **không** dùng fake timer ở các test này.
- `workspace-store.ts` giữ state **cấp module** → `localStorage.clear()` mỗi test, gieo dữ liệu bằng
  `updateWorkspace` chứ không dựa vào chuỗi trong `seed.ts`.
- **P6 là phần đắt nhất và là ứng viên số một để cắt**: nó phải mock `Sidebar` / `Topbar` /
  `MobileNav` / `@/server/auth/actions`. Nếu vượt một lượt agent thì dừng, ghi vào "Việc để sau", và
  **không** viết harness tự dựng lại effect của `AppShell` — đó đúng là kiểu test tautology mà T022 và
  T023 đã bị bắt.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-01) · ☐ bỏ qua (`--yes`)

Người dùng duyệt nguyên kế hoạch, gồm cả hai điều Claude tự chốt: ngưỡng `npm test` ≤ 30 s,
và cắt P6 sang "Việc để sau" nếu nó sa lầy quá một lượt.

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 hai vitest project | `25a1533` | 5 (`jsdom-env.test.tsx`) | ✅ | ✅ | ✅ | ✅ |
| P2 helper + test demo | `9fddf19` | 6 | ✅ | ✅ | ✅ | ✅ |
| P3 `Modal` trả focus | `c6c7da4` | 12 | ✅ | ✅ | ✅ | ✅ |
| P4 nối dây bốn `useQuery` | `c3b2fc6` | 4 | ✅ | ✅ | ✅ | — |
| P5 hộp thoại tìm kiếm | `79ebd1b` | 14 | ✅ | ✅ | ✅ | — |
| P6 phím tắt Ctrl+K | `3a07627` | 10 | ✅ | ✅ | ✅ | — |
| P7 sửa comment đã sai | `9b005b5` | 0 (chỉ comment) | ✅ | ✅ | ✅ | ✅ |
| P8 tài liệu | `e5de328` | 0 | ✅ | ✅ | ✅ | ✅ |

Tổng sau P6: **106 file / 3157 test** (trước T024: 101 / 3106, tức **+51**), `npm test` **16,9 s**
— ngưỡng đã chốt là ≤ 30 s, baseline 101 file chạy ~14–19 s tuỳ lúc. Thêm project `jsdom` **không**
làm chậm đáng kể: môi trường jsdom chỉ tốn ~0,85 s.

### Bảng đột biến — tất cả đã chạy thật, đỏ đúng chỗ

Đây là phần quyết định T024 có giá trị hay chỉ là thêm một lớp test chạy qua.

| Mã | Tạm phá | Kết quả | Ai chạy |
|---|---|---|---|
| M1 | đổi chỗ `useQuery(plan.projects)` ↔ `useQuery(plan.spaces)` | **đỏ 1 ca**, 9 ca xanh — và `typecheck` **vẫn xanh** (cùng kiểu `NamedOption[]`), tức chỉ test bắt được | P4 |
| M2 | bỏ `!isDemo` trong `searchQueryGates` | **đỏ 1 ca**, `fetch` bị gọi 4 lần | P2 |
| M3 | bỏ nhánh `isDemo ?` ở `SearchDialogBranch` | **đỏ 2 ca** của `SearchDialog`; ba ca `fetch` **vẫn xanh** | P2 |
| M4 | hoàn nguyên `7486801` (chụp `previous` về lại trong effect) | **đỏ đúng ca có `<input autoFocus>`**; ca đóng bằng nút X **vẫn xanh** | P3 |
| M5 | bỏ guard `document.querySelector('[role="dialog"]')` | **đỏ 2 ca**, 8 ca xanh | P6 |
| — | bỏ guard `isComposing` ở `search-dialog.tsx` | **đỏ 2 ca IME** | Claude |
| — | bỏ nhánh `!driveConnected` ở `searchDocsGroupState` | **đỏ 3 ca** ở hai file | Claude |

**Hai dòng "vẫn xanh" ở trên mới là phần đáng giá**, vì chúng chứng minh hai trực giác sai:

1. **M3 — khẳng định trên `fetch` không chặn được việc bỏ nhánh demo.** Kế hoạch (mục 2) của tôi
   viết rằng `fetch` spy sẽ chặn M2 ở cấp hộp thoại. Sai: ở chế độ demo, `SearchDialogBranch` chọn
   `DemoSearchBody` nên hook **không hề gọi `useQuery`** — bỏ `!isDemo` vẫn 0 request và test vẫn
   xanh. P2 phải tách làm hai: lớp cổng kiểm bằng component gọi **thẳng** `useApiSearchResults`
   (chỗ M2 chết), lớp nhánh kiểm bằng `SearchDialog` thật (chỗ M3 chết). Và thêm một ca **đối
   chiếu** (configured → `fetch` **có** gọi), để "không gọi" không xanh một cách rỗng vì hook chưa
   bao giờ chạy.
2. **M4 — test `Modal` thiếu `<input autoFocus>` là test rỗng.** Ca "đóng bằng nút X" xanh ở **cả**
   bản đúng lẫn bản lỗi, vì `previous` đọc ở đầu effect, trước `first?.focus()`. Chỉ ca có ô nhập
   `autoFocus` mới tái hiện được lỗi thật.

Và chọn đột biến cũng phải cẩn thận: **M1 chỉ dùng được cặp `projects ↔ spaces`** — mọi cặp khác có
kiểu dữ liệu khác nên `tsc` bắt trước, chứng minh bằng chúng là tự lừa mình.

### Ghi chú thực hiện

- `@testing-library/jest-dom` pin **^7.0.1** chứ không phải 8.x: bản 8 khai peer `vitest ">=5 <6"`
  nên `npm i -D` đòi nâng vitest lên 5. **Không** dùng `--force` / `--legacy-peer-deps`; nâng được
  khi nào repo nâng vitest. Các gói khác: `jsdom` 31.0.1, `@testing-library/react` 16.3.3,
  `@testing-library/dom` 10.4.2, `@testing-library/user-event` 14.6.13.
- **Không** thêm `@vitejs/plugin-react` (đã kiểm: `tsconfig` có `"jsx": "react-jsx"`, Vite chuyển
  vào `tsconfigRaw` của esbuild nên JSX tự chạy automatic runtime).
- `setup-jsdom.ts` stub **đúng một** API: `scrollIntoView`. `matchMedia` / `ResizeObserver` /
  `IntersectionObserver` grep ra 0 chỗ dùng nên không thêm sẵn.
- **Cái bẫy `act` + Suspense**, gặp thật ở cả P2, P4 và P5: `render()` / `user.click` chạy trong một
  `act` **đồng bộ**; nếu lượt render đó suspend thì React xả hàng chờ của act ngoài cùng rồi **bỏ**
  phần còn lại, nên `findBy…` chờ mãi ở fallback. Với component có boundary **bên trong** (như
  `SearchDialog` trong `Modal`) thì test **vẫn xanh** nhưng đang gõ vào ô nhập của fallback. Cách
  sạch: `await act(async () => { fireEvent.click(…) })` — act đồng bộ lồng trong một act được await.
  Đã ghi vào comment của `src/test/render.tsx` và các file test liên quan.
- P5 cố ý **không** chạy đột biến lúc đang làm, vì P4/P6 chạy test song song và sửa tạm file
  production sẽ làm lượt chạy của họ đỏ oan. Hai đột biến của P5 do Claude chạy sau khi hai phần kia
  xong (hai dòng cuối bảng trên).
- P6 **không bị cắt** như dự phòng trong kế hoạch. Nó render `AppShell` thật và chỉ mock component
  con; hai ca phủ định (Ctrl+Shift+K, Ctrl+Alt+K) kết bằng một cú Ctrl+K thật rồi khẳng định mở
  được — nếu không, một lỗi ở lớp gửi phím của `user-event` cũng làm test xanh mà chẳng chặn gì.
- P3 phải **bỏ một khẳng định**: focus sau khi bấm lớp phủ. `user-event` dọn focus **sau** khi
  dispatch `mousedown`, còn `act` đã tháo `Modal` **ngay trong lúc** dispatch, nên thứ tự ngược với
  trình duyệt thật. Giới hạn môi trường test, không phải lỗi `Modal`; đường trả focus vẫn có hai ca
  Esc và nút X giữ. Để reviewer soi lại.

## 4. Review code

Ba reviewer trên `git diff develop...HEAD`: `layer-reviewer`, `typescript-reviewer`, `security-reviewer`
(hai vai sau chạy bằng `general-purpose`, như T020 / T022 / T023).

**Không có CRITICAL. Hai HIGH, cả hai do vai TypeScript tìm ra — và cả hai là đúng loại lỗi mà T024
sinh ra để diệt.** Vai TypeScript được giao thẳng câu hỏi "trong 51 test mới, ca nào là test rỗng?",
và nó trả lời bằng cách tự chạy đột biến chứ không suy đoán.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| **R1** | **HIGH** | `use-search-data.test.tsx:105`, `app-shell.test.tsx:45` | **Cổng `open` lại thành code chết, ở cả ba tầng.** Hardcode `open: true` trong `use-search-data.ts` → **3157 test vẫn xanh**. Truyền `open={false}` ở `app-shell.tsx` → cũng xanh, dù chế độ configured sẽ không tải gì và hộp thoại ra "không có kết quả" mãi. Nguyên nhân: ca "chưa mở cũng không gửi request" đặt `isDemo: true`, mà `isDemo` đã tắt cả bốn cổng nên `open` không tham gia. **Claude đã tự kiểm lại: đúng, 3157 xanh** | typescript |
| **R2** | **HIGH** | `search-dialog.tsx:361-362` | **Đường chuột của hộp thoại 0 test.** Xoá `onClick`, hoặc đổi chỗ `onPick` ↔ `onHover`, hoặc lệch chỉ số hover → 3157 test xanh. P5 chỉ gửi bàn phím, không ca nào click vào một `role="option"` | typescript |
| R3 | MEDIUM | `use-search-data.test.tsx:105` | Test rỗng: không đột biến nào làm ca này đỏ mà không làm ca `:92` đỏ trước (hệ quả của R1) | typescript |
| R4 | MEDIUM | `jsdom-env.test.tsx:32` | Test rỗng có điều kiện: ca `cleanup()` chỉ có nghĩa nếu ca trước vừa chạy. Đã tái hiện: `vitest run -t "cleanup"` → xanh trên một DOM chưa bao giờ render | typescript |
| R5 | MEDIUM | `app-shell.tsx:151-155` | **P7 bỏ sót:** comment nói `<Suspense>` bọc ngoài là bắt buộc "quên là cả shell trắng" — nay sai, vì `SearchDialog` tự bọc boundary **trong** `Modal`. Chính ca mới `search-dialog.test.tsx:488` chứng minh điều đó. Xoá lớp ngoài → 3157 xanh | typescript |
| R6 | MEDIUM | `use-search-data.ts:138` | **P7 bỏ sót:** comment nói "không còn chỗ viết tay `enabled` nên **không thể** nối lẫn hai cờ mà test vẫn xanh" — M1 chứng minh ngược lại. `searchQueryPlan` giữ cặp cờ↔options, còn cặp **dòng `useQuery`**↔nguồn thì do test mới giữ | typescript |
| R7 | MEDIUM | `docs/07-workflow.md` mục "Hai tầng test" | Tài liệu T024 vừa viết **thiếu một luật**: nó biến `vi.mock("@/server/…")` thành việc thường ngày ở tầng component (3/4 file test mới) mà không nói rằng **mock tới đâu thì phần đó không còn được test**. Lần này vô hại (các luật quyền vẫn có `.test.ts` ở project `node`), nhưng đó là hình thái lỗi T022/T023 dịch lên một tầng, và tài liệu là nơi người sau bắt chước | security |
| R8 | MEDIUM | `eslint.config.mjs`, `docs/04` bảng quy tắc import | **`src/test/` không có luật nào canh.** Không nằm trong bảng quy tắc import, không khớp `LAYER_RULES`. Nên hiện **không gì ngăn** code chạy thật import `@/test/render` (file này import `vitest` và `@testing-library/react`), và helper test import được cả `@/server/*` | **layer + security** (cả hai cùng chỉ ra) |
| R9 | MEDIUM | `docs/tasks/T024…md` mục 1 | **Tiêu chí nghiệm thu của Claude nói quá:** "đặt nhầm đuôi thì thấy ngay, `.test.tsx` không bao giờ bị bỏ qua im lặng". Sai — file đặt **ngoài** `src/` vẫn bị bỏ qua im lặng. `docs/04` và `07` ghi đúng, chỉ mục 1 nói quá | layer |
| R10 | MEDIUM | `vitest.config.ts:24` | Project `jsdom` không bật `clearMocks` / `unstubGlobals` → vệ sinh giữa các test phụ thuộc kỷ luật tay. `next-navigation.ts` giữ **một** router cấp module cho cả file, quên `resetMockRouter()` là số lần gọi rò sang test sau | typescript |
| R11 | MEDIUM | `app-shell.test.tsx:92`, `search-dialog.test.tsx:144` | `localStorage.clear()` ở hai chỗ này **không dọn gì**: `workspace-store.ts` giữ `let state` cấp module và `load()` chỉ chạy một lần. Xoá hai dòng đó đi → 51 test vẫn xanh. `use-search-data.test.tsx` làm đúng (clear **rồi** `updateWorkspace`) | typescript |
| R12 | MEDIUM | `use-search-data.test.tsx:203,222,231`, `search-dialog.test.tsx:90` | **`any` trá hình**: fixture khai `: unknown` nên TS không đối chiếu với `Task` / `NamedOption` / `DriveFileItem`. Thêm field bắt buộc vào schema → không được `tsc` nhắc, chỉ đỏ lúc chạy với thông điệp parse khó hiểu | typescript |
| R13–R26 | LOW | nhiều chỗ | `jsdom-env` ca `stubGlobal` không chặn gì trong repo (tài liệu sống, nên gắn nhãn) · ca "đóng bằng nút X" của `modal.test.tsx` **không** chặn M4 (cần comment để người sau không bỏ `autoFocus` ở ca kia) · ca "chỉ bấm K" phá luật của chính file (không kết bằng Ctrl+K thật) · khẳng định "== n" trong `waitFor` · chốt sẵn sàng nhận cả `loading` · hai `fetch` giả xử lý URL lạ ngược nhau (một `throw`, một im lặng rơi về `files`) · thu hẹp kiểu thành `never` ở `render.tsx:142` · bề mặt helper chưa ai dùng (`openCreate`, `setQuery`, `queryClient`…) · `aria-expanded`/`aria-controls` không có gì chặn · stub `scrollIntoView` gán vô điều kiện · `useSearchParams` tạo object mới mỗi lần gọi · cast `activeElement as HTMLElement` · `docs/04` thiếu `jsdom-env.test.tsx` trong cây thư mục | typescript, layer, security |

**Những chỗ đã kiểm và đúng** (ghi để vòng sau khỏi soi lại): hai `include` rời nhau thật, không file
nào chạy hai lần (101+5 = 106 file, 3106+51 = 3157 test); `extends: true` có và bắt buộc; `setupFiles`
chỉ áp cho `jsdom`, không rò sang `node`; chỉ stub một API và stub đó thật sự cần (jsdom 31 không có
`scrollIntoView`); **5 devDependency đều ở `devDependencies`**, 48 entry lockfile mới đều `dev: true`
và có `integrity`, **không** `--force` (0 ERESOLVE, `npm ls --all` 0 dòng `invalid`), lockfile khớp
tuyệt đối với `node_modules/.package-lock.json` nên do npm sinh chứ không sửa tay; **không mảnh test
nào lọt vào bundle production** (quét output build thật); không token / khoá / email thật trong test;
cách chữa bẫy `act` + Suspense đúng và không sót (7 lượt chạy liên tiếp, 0 cảnh báo `act`);
`renderInShell` khai đúng `UIContextValue` nên thiếu field là lỗi biên dịch; `app-shell.test.tsx`
**không** phải tautology dù mock nhiều — nó vẫn kiểm thật 4 điều, trong đó ca `preventDefault` chạy
trước nhánh `return` là ca khéo nhất file.

**Ngoài phạm vi T024, cần nhiệm vụ riêng:** `npm audit` có 3 critical / 4 high, **toàn bộ có sẵn từ
trước** trong chuỗi `vitest` 3.2.7 + `prisma` 6.19.3 (`tinypool`, `@vitest/mocker`, `cross-spawn`,
`effect`). **Không gói nào trong 48 gói T024 thêm vào có advisory.** Nâng `vitest` sẽ mở luôn đường
nâng `jest-dom` lên 8.

## 5. Fix bug

Tất cả trong một commit `18a120c` (hai agent, hai vùng file rời nhau).

| Phát hiện | Xử lý |
|---|---|
| **R1** HIGH | **Đã sửa, nhưng chỉ ở hai trong ba tầng** (vòng review 2 bắt tiếp, phát hiện N2). Ca "chưa mở cũng không gửi request" đổi từ `isDemo: true` sang `isDemo: false, driveConnected: true, open: false`, nên cặp ca giờ chỉ khác nhau **đúng một cờ `open`**. Mock `SearchDialog` ở `app-shell.test.tsx` phơi prop ra DOM (`data-open`) + helper `expectSearchDialogOpen()` dùng ở 3 chỗ. **Đã thử:** hardcode `open: true` → **đỏ 1 ca** (`fetch` bị gọi 4 lần); `open={false}` ở `AppShell` → **đỏ 3 ca**. Tầng **giữa** (`search-dialog.tsx`) vẫn tự do sau vòng 1: không ca nào render `SearchDialog` với `open={false}`, nên hardcode `open={true}` ở `SearchDialogBranch` hoặc `{ open: true }` ở `ApiSearchBody` thì 3159 test vẫn xanh → **N2** đóng nốt |
| **R2** HIGH | **Đã sửa**, thêm 2 ca chuột. **Đáng ghi:** bản sửa đầu dùng `user.click` **không bắt được** đột biến — `user-event` gửi `mouseenter` **trước** click nên `onHover` kéo dòng đang chọn về đúng dòng vừa bấm, che mất việc đổi chỗ handler. Đổi sang `fireEvent.click` (có comment giải thích) mới đỏ. **Đã thử:** đổi chỗ `onPick` ↔ `onHover` → **đỏ cả 2 ca**; xoá riêng `onClick` → đỏ đúng 1 ca (đúng phân vai) |
| R3 | Đã sửa cùng R1 — ca `:105` nay đỏ dưới đột biến `open` mà ca demo vẫn xanh, không còn trùng lặp |
| R4 | Đã sửa: biến cấp module `renderedInPreviousTest`, ca `cleanup()` mở đầu bằng khẳng định ca trước đã render, kèm comment nói rõ nó **cố ý** phụ thuộc thứ tự. **Đã thử:** chạy riêng `-t "cleanup"` nay **đỏ**, trước là xanh rỗng |
| R5 · R6 | Đã sửa (chỉ comment). `app-shell.tsx`: `<Suspense>` ngoài là **phòng xa**, boundary thật nằm trong `Modal` — giữ nguyên code, chỉ sửa lý do. `use-search-data.ts`: `searchQueryPlan` giữ cặp **cờ ↔ options**, còn cặp **dòng `useQuery` ↔ nguồn** thì `tsc` không giữ, chỉ test mới giữ |
| R7 | Đã sửa: `docs/07-workflow.md` thêm luật — mock `@/server/**` chỉ để chặn Prisma lọt vào graph jsdom; **mock tới đâu thì phần đó không còn được test**, nên luật quyền phải có `.test.ts` riêng ở project `node` |
| **R8** | **Đã sửa, và lộ ra một điều về ESLint:** `no-restricted-imports` bị config khớp sau **ghi đè hẳn**, không gộp `patterns`. **Vòng 1 chưa dùng hết phát hiện đó** (N3): cùng cơ chế này làm hàng `components/ui/**` xoá mất luật `server/` + `app/` của hàng `components/**` — lỗi **có sẵn từ trước T024**, chưa file nào vi phạm, nhưng bảng quy tắc import ở `docs/04` thì đang hứa sai → N3 nhập `UI_SERVER_PATTERN` vào hàng `ui/`. Nên cách làm hiển nhiên (một config `files: ["src/**"]` chặn `@/test/*`) sẽ **âm thầm xoá mọi luật lớp** nếu đặt sau, hoặc bị xoá nếu đặt trước. Builder đổi sang `flatMap`, sinh hai config cho mỗi lớp. **Kiểm bằng 4 file probe tạm** (đã xoá): import `@/server/db` từ `src/test/` → đỏ; import `@/test/render` từ `components/layout/` và từ `app/` → đỏ; file `.test.ts` import `@/test/render` → **không** đỏ nhưng vẫn giữ luật lớp (đỏ ở dòng `react`) |
| R9 | Đã sửa **tiêu chí nghiệm thu của chính mục 1** cho khỏi nói quá: chỉ hứa hai `include` rời nhau, và nói rõ chống đặt `.test.tsx` ngoài `src/` là việc **chưa làm** → "Việc để sau" |
| R10 · R11 · R12 | Đã sửa: bật `clearMocks` + `unstubGlobals` cho project `jsdom` (biến vệ sinh tay thành bảo đảm — vòng 1 còn để lại `resetMockRouter()` thành thứ không gì giữ, N4 xoá hẳn helper + ba lời gọi và dồn lời giải thích về `vitest.config.ts`); bỏ hai dòng `localStorage.clear()` **không dọn gì** và thay bằng comment nói đúng sự thật; fixture khai kiểu thật (`Task`, `NamedOption`, `DriveFileItem`) nên schema đổi là **lỗi biên dịch** chứ không phải lỗi runtime khó đọc — nhưng câu đó **chỉ đúng với `search-dialog.test.tsx`** cho tới khi N1 được sửa: file test kia trùng basename với `use-search-data.test.ts` nên `tsc` loại nó **im lặng** và fixture mới khai kiểu ở đó không được kiểm gì cả. Sau khi đổi tên thành `use-search-data.hook.test.tsx` (N1) thì probe `probeRequired: string` thêm vào `Task` làm **cả hai** file đỏ |
| LOW đã làm | Comment ⚠️ ở ca "đóng bằng nút X" nói rõ nó **không** chặn M4 (để người sau không bỏ `autoFocus` ở ca kia) · ca "chỉ bấm K" kết bằng Ctrl+K thật cho nhất quán · `let result!: T` thay cho chỗ TS thu hẹp thành `never` · bỏ cast `as HTMLElement` · gắn nhãn ca `stubGlobal` là tự kiểm hạ tầng, không tính vùng phủ · stub `scrollIntoView` bọc điều kiện · `docs/04` thêm `jsdom-env.test.tsx` và ghi rõ `server-only-stub.ts` có từ trước T024 |
| LOW chưa làm | Khẳng định `== n` trong `waitFor`; chốt sẵn sàng nhận cả `loading`; hai `fetch` giả xử lý URL lạ ngược nhau; bề mặt `RenderInShellResult` chưa ai dùng; `aria-expanded` / `aria-controls` không có gì chặn; `useSearchParams` tạo object mới mỗi lần gọi → **"Việc để sau"** |
| R13–R26 còn lại, và `npm audit` | Ghi lại, không sửa trong T024 (xem mục 4 và "Việc để sau") |

Kết quả 4 lệnh sau **vòng 1**: xanh cả 4 — 106 file / 3159 test (jsdom 5/53), 19 s.
Sau **vòng 2** (xem mục 6): xanh cả 4 — 106 file / **3160 test** (node 101/3106, jsdom 5/**54**), 18,7 s. `git status` không còn file probe nào; `app-shell.tsx` và `use-search-data.ts` chỉ
thay **comment** (đã đọc từng dòng diff để xác nhận), `search-dialog.tsx` và `modal.tsx` không đổi.

## 6. Review lại

### Vòng 1 — `git diff 42570ea..HEAD`

Hai vai (`layer`, `typescript`). Không gọi vai security: bước 5 không đụng gói, lockfile, auth hay
token; phần bảo mật của nó là luật ESLint, vốn là địa hạt của vai layer.

`layer`: **không CRITICAL / HIGH.** Nó dựng **26 file probe** khắp các lớp và xác nhận **không luật
lớp nào bị mất hay nới ra** sau khi builder đổi sang `flatMap` — `config/`, `domain/`, `store/`,
`features/`, `components/ui/` đều đỏ đúng như cũ, ngoại lệ `server/auth/actions` còn nguyên.

`typescript`: **còn 1 HIGH mới (N1)** cùng 4 phát hiện khác.

| # | Mức | Vấn đề | Xử lý (vòng 2, commit `4cd82c1`) |
|---|---|---|---|
| **N1** | **HIGH** | **`use-search-data.test.tsx` không hề được `tsc` kiểm.** `tsconfig` dùng `include: ["**/*.ts","**/*.tsx"]`, mà TypeScript áp **thứ tự ưu tiên đuôi file**: đã có `use-search-data.test.ts` cùng tên thì bản `.tsx` bị loại **im lặng**. Hệ quả: file 10 test đó — nơi đặt bản sửa R1 và R12 — không được kiểm kiểu gì cả; lời hứa R12 "schema đổi là lỗi biên dịch" chỉ đúng với file kia; và tiêu chí nghiệm thu "`typecheck` xanh với các `.test.tsx` mới" xanh **vì một file không được xét**. **Claude đã tự kiểm lại bằng `tsc --listFilesOnly`: đúng** | Đổi tên thành `use-search-data.hook.test.tsx` (`git mv`). Nay `tsc` đọc cả ba file, và probe thêm field bắt buộc vào `Task` làm **cả hai** file test đỏ. Thêm **luật** vào `docs/07`: đừng để `.test.ts` trùng tên gốc `.test.tsx` — bẫy này do chính quy ước tách theo đuôi file của T024 sinh ra |
| N2 | MEDIUM | **R1 vòng 1 mới đóng 2 trong 3 tầng.** Tầng giữa (`search-dialog.tsx`) không ai giữ: hardcode `open` ở một trong hai hop thì 3159 test vẫn xanh. ESLint chỉ ra *warning* `no-unused-vars`, mà `npm run lint` không có `--max-warnings` nên vẫn exit 0 | Thêm ca `<SearchDialog open={false}>`. Vòng 2 xác nhận **cả 5 hop** của chuỗi `open` nay đều có người giữ |
| N3 | MEDIUM | `components/ui/**` **không** bị chặn import `server/` — cùng cơ chế ghi đè, lỗi **có sẵn từ trước T024**. Nhưng `docs/04` vừa ghi cơ chế đó nên bảng đang **hứa sai** | Nhập `UI_SERVER_PATTERN` vào hàng `ui/`, giữ ngoại lệ `server/auth/actions` |
| N4 | LOW | Bật `clearMocks` làm `resetMockRouter()` thành thứ không gì giữ — xoá cả ba lời gọi vẫn xanh | **Xoá hẳn** helper: giữ một hàm mà xoá đi vẫn xanh chính là thứ T024 sinh ra để diệt |
| N5 | LOW | jsdom có thói quen **định nghĩa** API chưa làm xong rồi gọi `notImplemented()` (đúng cách `window.open` đang chạy), nên `if (!Element.prototype.scrollIntoView)` có ngày thành truthy và bỏ mất stub | Thêm comment cảnh báo ở `setup-jsdom.ts` |

### Vòng 2 — `git diff 8ebd8ab..HEAD`

**Không CRITICAL, không HIGH** → đủ điều kiện sang bước 7, không phải dừng hỏi người dùng.

Reviewer tự chạy lại từng đột biến thay vì suy luận:
- **N1 đóng thật**: `tsc --listFilesOnly` in cả ba file; probe field bắt buộc làm đỏ cả hai file test.
  Quét lại toàn repo: **không còn cặp `.ts`/`.tsx` trùng tên gốc cùng thư mục** nào. Luật mới trong
  `docs/07` được tái hiện bằng một cặp file probe và đúng từng chữ.
- **N2 đóng kín cả chuỗi**: 5 hop của cổng `open`, mỗi hop phá riêng đều có ca đỏ (1, 1, 1, 2, 10 ca).
- **N3 không làm mất luật nào**: 20 file probe × 12 specifier, chạy ESLint hai lần (config HEAD và
  config trước đó) rồi so hai bảng — **đúng 2 dòng đổi**, là hai dòng N3 nhắm vào; 18 dòng y nguyên.
- **N4**: xoá `clearMocks` khỏi config → **đỏ 5 ca**, chứng minh nó thật sự gánh việc chứ không phải
  bật cho đẹp.

Năm phát hiện mới, **tất cả LOW**, đều là tài liệu / sổ sách: comment ở `vitest.config.ts` còn gọi tên
hàm vừa xoá (N6); mục 2 còn tên file cũ (N7); mục 5 thiếu hàng cho N5 và số liệu lệch sau vòng 2 (N8);
luật trùng tên gốc chỉ có văn xuôi canh chứ chưa có chốt máy (N9 → "Việc để sau"); một tên ca hứa hơn
những gì nó khẳng định (N10). **N6, N7, N8 đã sửa**; N9, N10 vào "Việc để sau".

## 7. Final

**Tóm tắt:**

Repo nay chạy **hai** vitest project trong một lệnh: `node` cho `src/**/*.test.ts` (logic thuần, như
cũ) và `jsdom` cho `src/**/*.test.tsx` (component / hook). **+54 test** ở tầng mới, 3106 test cũ xanh
nguyên không sửa một dòng. `npm test` 19 s, ngưỡng đã chốt 30 s.

Nhưng giá trị của T024 không nằm ở con số đó, mà ở chỗ hạ tầng mới **được dùng ngay để đóng những lỗ
đã biết**, và mỗi lần đóng đều phải chứng minh bằng cách **tạm phá lại chỗ vừa sửa**:

- **12 đột biến** đã chạy thật trong cả ba bước (7 ở bước 3, 2 + 3 ở bước 5 hai vòng). Mỗi cái đều đỏ
  đúng ca cần đỏ, không đỏ lan man.
- Chính việc đó **bắt được 5 trường hợp "xanh mà không chặn gì"** mà trực giác nói là đã phủ:
  khẳng định trên `fetch` không chặn được việc bỏ nhánh demo · test `Modal` thiếu `<input autoFocus>`
  xanh ở cả bản đúng lẫn bản lỗi · ca click dùng `user.click` bị `mouseenter` che mất đột biến ·
  ca cổng `open` đặt `isDemo: true` nên canh nhầm cổng · và ca `cleanup()` xanh khi chạy riêng.

**Ba thứ T024 làm lộ ra mà không nhiệm vụ nào trước thấy:**

1. **`tsc` loại file `.tsx` trùng tên gốc với một file `.ts`, hoàn toàn im lặng** (N1). File 10 test
   quan trọng nhất của nhiệm vụ không được kiểm kiểu một dòng nào, và `npm run typecheck` vẫn xanh.
   Bẫy này do **chính quy ước tách theo đuôi file của T024** sinh ra nên đã thành một luật trong 07.
2. **`no-restricted-imports` bị config khớp sau ghi đè hẳn, không gộp `patterns`.** Cách làm hiển
   nhiên khi thêm luật mới sẽ **âm thầm xoá** mọi luật lớp. Và chính cơ chế đó đã giấu một lỗ trong
   hàng rào kiến trúc từ trước T024: `components/ui/**` import được `server/` — nay đã bịt.
3. **Một cổng có thể chết ở từng hop riêng lẻ.** Cổng `open` đi qua 5 hop; vòng 1 đóng 2, vòng 2 mới
   đóng hết. ESLint có báo `no-unused-vars` ở hop giữa, nhưng `npm run lint` không đặt
   `--max-warnings` nên vẫn exit 0.

**Tiêu chí nghiệm thu:** 10/10 đạt (đánh dấu ở mục 1). Đáng nói là tiêu chí "`typecheck` xanh với các
file `.test.tsx` mới" **từng xanh một cách sai** — vì một file không được xét; nay có chốt thật: số
file `.test.tsx` trong `src/` = số file `tsc` đọc = **5**.

**Tài liệu đã cập nhật:** `docs/04-architecture.md` (thư mục `src/test/`, hai dòng "Đặt file mới ở
đâu", hai dòng bảng quy tắc import cho `test/`, và giải thích cơ chế ghi đè của ESLint),
`docs/07-workflow.md` (mục "Hai tầng test": bảng hai project, 5 quy tắc viết test, luật **không để
`.test.ts` trùng tên gốc `.test.tsx`**, luật **mock tới đâu thì phần đó không còn được test**, và quy
tắc **một test chỉ có giá trị khi nó đỏ được**), `docs/tasks/README.md`.
Không đổi 01, 02, 03, 06.

**Merge vào develop:** commit `d1abb40`, 2026-12-02

**Sheet nhiệm vụ:** không có dòng trong sheet (xem dòng *Nguồn*). Dòng gần nhất là **T61** "Test tích
hợp cho API route + e2e" — tầng khác, không sửa. Người dùng có thể muốn thêm một dòng mới cho hạ tầng
test component.

**Việc để sau:**
- **Chốt máy cho hai cái bẫy im lặng** (hiện chỉ có văn xuôi trong docs canh): `.test.tsx` đặt **ngoài**
  `src/` bị bỏ qua không báo gì, và `.test.ts` trùng tên gốc `.test.tsx` bị `tsc` loại. Một
  `.test.ts` ba dòng ở project `node` quét `src/` là đủ cho cả hai.
- **Nâng `vitest` (hiện 3.2.7) và `prisma`**: `npm audit` có 3 critical / 4 high, **toàn bộ có sẵn từ
  trước T024** trong chuỗi `tinypool`, `@vitest/mocker`, `cross-spawn`, `effect`. Không gói nào trong
  48 gói T024 thêm vào có advisory. Nâng vitest mở luôn đường nâng `@testing-library/jest-dom` lên 8
  (bản 8 đòi peer `vitest >=5 <6`, nên T024 phải pin `^7.0.1`). Đây là **một nhiệm vụ riêng**.
- **Cân `--max-warnings 0` cho `npm run lint`**: hop giữa của cổng `open` có sinh warning
  `no-unused-vars` nhưng lint vẫn exit 0, nên warning đó không chặn được gì.
- LOW chưa làm, mỗi cái kèm đột biến đã biết để lần sau khỏi tìm lại: `SessionGuard → /login` 0 test ·
  toàn bộ UI "Thử lại" không bao giờ render trong test (hệ quả của luật chỉ dùng 401/403; chữa bằng
  `retryDelay: 0` rồi dùng lỗi 2xx sai hình dạng) · `ShellSkeleton` và `DriveNotice` 0 test ·
  `openSearch` của context 0 test (hai nút mở hộp thoại ở topbar / mobile) · `aria-expanded` /
  `aria-controls` không có gì chặn · khẳng định `== n` trong `waitFor` · chốt sẵn sàng nhận cả
  `loading` · hai `fetch` giả xử lý URL lạ ngược nhau · bề mặt `RenderInShellResult` chưa ai dùng ·
  `useSearchParams` tạo object mới mỗi lần gọi · một tên ca hứa hơn những gì nó khẳng định (N10).
- Dùng tầng `jsdom` mới để đóng nốt phần T020 / T021 từng phải nghiệm thu bằng tay (khung chờ, khối
  lỗi, lời mời kết nối của thẻ Lịch và trang Lịch).
