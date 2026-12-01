# T024 · Hạ tầng test component (vitest project dùng jsdom)

| | |
|---|---|
| Nhánh | `test/T024-jsdom-component-tests` |
| Tạo từ | `develop` @ `965a0cb` |
| Trạng thái | 4-review |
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
- [ ] `npm test` chạy **cả hai** project trong một lệnh; 3106 test cũ còn xanh không sửa dòng nào.
- [ ] File `.test.tsx` chạy ở `jsdom`, file `.test.ts` vẫn chạy ở `node`; đặt nhầm đuôi thì thấy
      ngay (file `.test.tsx` không bao giờ bị bỏ qua im lặng như trước).
- [ ] `npm run typecheck` và `npm run lint` xanh với các file `.test.tsx` mới.
- [ ] Test nối dây `use-search-data.ts`: tạm đổi chỗ **`plan.projects` ↔ `plan.spaces`** thì test
      đỏ (chứng minh bằng cách thử thật, ghi vào mục 3). Phải đúng cặp này: mọi cặp khác đều bị
      `tsc` bắt ngay (kiểu dữ liệu khác nhau) nên chứng minh bằng chúng là tự lừa mình.
- [ ] Test "chế độ demo không gửi request" phải chặn **cả hai** lớp, vì khẳng định trên `fetch`
      chỉ giết được lớp thứ hai:
      - [ ] bỏ `!isDemo` trong `searchQueryGates` → test đỏ (`fetch` spy bị gọi);
      - [ ] bỏ nhánh `isDemo ?` ở `SearchDialogBranch` → test đỏ (kết quả gieo vào store không hiện).
      Chỉ khẳng định trên `fetch` là lặp lại đúng hình thái lỗi T022 ở một tầng cao hơn.
- [ ] Test `Modal` trả focus: **tạm hoàn nguyên bản sửa `7486801` thì test đỏ** (chứng minh thật).
- [ ] Test hộp thoại tìm kiếm phủ: ↑/↓ + Enter, Esc trả focus, lời mời kết nối Drive, câu 401
      không có nút Thử lại. (Phím tắt Ctrl+K nằm ở `app-shell.tsx`, không ở hộp thoại — tiêu chí
      riêng ở dưới.)
- [ ] Test `AppShell`: Ctrl+K và Cmd+K mở; Ctrl+Shift+K / Ctrl+Alt+K không mở; đã có một
      `[role="dialog"]` thì Ctrl+K **không** mở thêm cái thứ hai (ca N1 của T023, nay chưa test nào
      giữ). Nếu phần này sa lầy quá một lượt thì **cắt** và ghi vào "Việc để sau" — không viết
      harness tự dựng lại effect của `AppShell`, đó là test tautology.
- [ ] `npm test` ≤ **30 s** wall clock (baseline đo được: 14,20 s / 101 file / 3106 test); ghi số thật vào mục 3.
- [ ] 4 lệnh (`typecheck`, `lint`, `test`, `build`) xanh.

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
| P2 | Helper render dùng chung + mock `next/navigation`, và người dùng đầu tiên: test chế độ demo | mới `src/test/render.tsx`, `src/test/next-navigation.ts`, `src/components/layout/use-search-data.test.tsx` | `feature-builder` | `fetch` spy **chưa bao giờ** được gọi; task gieo bằng `updateWorkspace` hiện đúng nhóm; `docsState` demo là `ready`. **Chứng minh M2 + M3** |
| P3 | Test `Modal` trả focus về phần tử đã mở nó | mới `src/components/ui/modal.test.tsx` | `feature-builder` | Nút "Mở" → `<Modal>` chứa `<input autoFocus>` → Esc → `expect(openButton).toHaveFocus()`. Thêm `initialFocusRef`, `dismissible={false}`, `trapTab`. **Chứng minh M4** |
| P4 | Test phần nối dây bốn `useQuery` của `useApiSearchResults` | sửa `use-search-data.test.tsx`; sửa comment lỗi thời ở `use-search-data.test.ts` | `feature-builder` | `fetch` giả rẽ theo URL, mỗi nguồn một tên độc nhất → phải ra **đúng nhóm**; `driveConnected: false` → không gọi `/api/files` + ra lời mời; ngắt Drive giữa phiên → tên file cũ biến mất (ca S1 của T023); `retry()` chỉ gọi nguồn đang bật. **Chứng minh M1** |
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
