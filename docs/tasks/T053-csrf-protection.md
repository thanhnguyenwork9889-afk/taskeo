# T053 · Chống CSRF cho các route POST / PUT / PATCH / DELETE

| | |
|---|---|
| Nhánh | `feat/T053-csrf-protection` |
| Tạo từ | `develop` @ `088d237` |
| Trạng thái | done |
| Ngày tạo | 2026-12-15 |

Nguồn: sheet nhiệm vụ, dòng **T79** "Chống CSRF cho các route POST / PATCH / DELETE" (từ ghi chú T32; phát hiện R10 của T004, R5 của T017).

## 1. Docs – yêu cầu

**Mục tiêu:** Một trang web khác không thể khiến trình duyệt của người dùng đã đăng nhập gửi request ghi (tạo / sửa / xoá không gian, dự án, công việc, file Drive, lịch) tới API của Taskeo. Hiện tại chỉ có cookie phiên `SameSite=Lax` chặn; `readJson` không kiểm `Content-Type`, không route nào kiểm `Origin` / `Sec-Fetch-Site`.

**Hiện trạng:**
- 12 file `src/app/api/**/route.ts` có handler ghi: `spaces`, `spaces/[id]`, `spaces/[id]/projects`, `projects/[id]`, `tasks`, `tasks/[id]`, `tasks/[id]/calendar` (PUT / DELETE), `tasks/[id]/files`, `tasks/[id]/files/[driveFileId]`, `files`, `files/attach`, `files/[id]`. Bảy route đọc body qua `readJson` (`src/server/http.ts`); các DELETE / PUT lịch không có body.
- `src/proxy.ts` có `matcher` bỏ qua `/api`.
- Client (`src/store/workspace-api.ts`, `task-files-api.ts`, `create-doc-api.ts`, `attach-doc-api.ts`, `drive-files-api.ts`) gọi cùng origin và đã gửi `Content-Type: application/json` khi có body.
- `/api/auth/*` do Auth.js xử lý (có CSRF token riêng); server action `src/server/auth/actions.ts` được Next kiểm `Origin` sẵn.

**Phạm vi:**
- Một lớp kiểm chung cho mọi request `POST` / `PUT` / `PATCH` / `DELETE` tới `/api/*` (trừ `/api/auth/*`), đặt ở một chỗ để route ghi thêm sau này tự được bảo vệ (proxy hoặc helper bắt buộc + test liệt kê route — `planner` chọn, ghi lý do).
- Luật nguồn gốc (hàm thuần, test ở project `node`):
  - `Sec-Fetch-Site` có mặt: chỉ `same-origin` được qua; `same-site`, `cross-site`, `none` → từ chối.
  - `Sec-Fetch-Site` vắng, `Origin` có mặt: phải trùng origin của chính request (scheme + host + port); `Origin: null` hoặc khác → từ chối.
  - Vắng cả hai (curl, script, trình duyệt rất cũ) → cho qua; trình duyệt hiện đại luôn gửi ít nhất một trong hai với các method này, và request vẫn cần cookie phiên như cũ.
- Từ chối → `403`, `{ data: null, error: { message, code: "cross_origin_rejected" } }`, câu tiếng Việt; handler không chạy (không chạm DB / Google).
- `readJson` bắt buộc `Content-Type` là `application/json` (cho phép tham số như `; charset=utf-8`, không phân biệt hoa thường); sai / vắng → `415` với `code: "unsupported_media_type"`. Chặn form HTML / `text/plain` (request "simple" không cần preflight).
- Cập nhật `docs/06-api.md` (quy ước chung, bỏ dòng "Chưa có … kiểm tra `Content-Type` / `Origin`"), `docs/04-architecture.md` (vị trí lớp kiểm).

**Ngoài phạm vi:**
- Rate limit, giới hạn kích thước body, security headers / CSP (T73).
- CSRF token kiểu double-submit (không cần khi đã kiểm nguồn gốc + JSON bắt buộc; ghi lý do ở docs 06).
- Đổi cấu hình cookie của Auth.js, đổi `/api/auth/*` hay server action.
- Route `GET` (chỉ đọc; trang khác không đọc được phản hồi vì không có CORS).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] AC1. `POST` / `PUT` / `PATCH` / `DELETE` tới một route ghi với `Sec-Fetch-Site: cross-site` (và `same-site`, `none`) → `403`, `error.code = "cross_origin_rejected"`, handler / hàm server không được gọi. Có test cho ít nhất một route mỗi method.
- [x] AC2. Không có `Sec-Fetch-Site`, `Origin` khác origin của app (khác host, khác scheme, khác port, `null`) → `403` cùng mã. Cùng origin → qua.
- [x] AC3. `Sec-Fetch-Site: same-origin` hoặc vắng cả hai header → hành vi route không đổi (toàn bộ test route hiện có vẫn xanh).
- [x] AC4. Request có body tới route dùng `readJson` với `Content-Type` `text/plain`, `application/x-www-form-urlencoded`, `multipart/form-data` hoặc vắng → `415`, `error.code = "unsupported_media_type"`, không ghi DB; `application/json; charset=utf-8` và `Application/JSON` → qua.
- [x] AC5. `GET` / `HEAD` / `OPTIONS` và `/api/auth/*` không bị kiểm (test khẳng định đi qua với `Sec-Fetch-Site: cross-site`).
- [x] AC6. Mọi route ghi hiện có đều được bảo vệ, và một route ghi mới không thể vô tình bỏ qua: hoặc kiểm ở proxy (test `matcher` / luồng proxy), hoặc test quét `src/app/api/**/route.ts` và đỏ khi một handler ghi không qua lớp kiểm.
- [x] AC7. Giao diện configured vẫn ghi được: các client gọi API ghi đều gửi `Content-Type: application/json` khi có body (test hoặc rà soát ghi ở mục 3); chế độ demo không đổi. Kiểm tay trên Preview: tạo / sửa / xoá một công việc — **chờ PR** (phần client đã rà soát ở mục 3).
- [x] AC8. Mỗi luật ở AC1, AC2, AC4, AC6 có ca đột biến: tạm phá luật → đúng test đó đỏ, ghi kết quả ở mục 3.
- [x] AC9. `docs/06-api.md` và `docs/04-architecture.md` mô tả luật, mã lỗi `403 cross_origin_rejected` / `415 unsupported_media_type`, và lý do không dùng CSRF token.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc · 06 API

## 2. Kế hoạch từng phần

Lập bởi agent `Plan` (repo không có agent `planner`).

**Vị trí lớp kiểm: `src/proxy.ts`.** Next 16 gọi proxy cho cả route handler khi `matcher` khớp, nên request bị từ chối trước khi handler được nạp (handler không chạy: AC1 bảo đảm theo cấu trúc), và route ghi mới tự được bảo vệ (AC6). Cách gọi helper trong từng route phải sửa 12 handler, test quét bằng regex dễ vỡ, và handler vẫn bị nạp. Origin của app lấy từ `request.nextUrl.origin` (trên Vercel Host là domain đang truy cập, đúng cho cả Production và Preview) — **đổi ở bước 5 (R1)**: dựng từ `X-Forwarded-Host` / `Host` bằng `appOriginFromRequest`. Luật thuần đặt ở `src/domain` (chỉ nhận chuỗi); proxy không import `@/server/http` (`server-only`) nên dựng body lỗi dạng `ApiResponse` ngay trong proxy.

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | `checkRequestOrigin({ secFetchSite, origin, appOrigin })` → `"allow" \| "reject"`, `isMutatingMethod`, `isCsrfGuardedPath` (`/api/...` trừ `/api/auth` và `/api/auth/*`), `isJsonContentType`; hằng mã lỗi + câu tiếng Việt | `src/domain/request-guard.ts`, `src/domain/request-guard.test.ts` | feature-builder | Bảng ca: `same-origin` qua; `same-site` / `cross-site` / `none` chặn; Origin khác host / scheme / port / `null` chặn; vắng cả hai qua. Content-Type: `application/json; charset=utf-8`, `Application/JSON` qua; `text/plain`, form, multipart, vắng, `application/jsonx` chặn |
| P2 | Proxy: đưa `/api` vào `matcher` (bỏ `api` khỏi lookahead, giữ phần còn lại). Nhánh `/api` **không bao giờ** redirect `/login`: method ghi + path được bảo vệ + bị chặn → `403 cross_origin_rejected`; còn lại `next()`. Áp ở mọi chế độ, kể cả demo | `src/proxy.ts`, `src/proxy.test.ts` | google-integrator | Mỗi method (POST `/api/tasks`, PATCH / DELETE `/api/tasks/x`, PUT `/api/tasks/x/calendar`) × từng giá trị `Sec-Fetch-Site` và biến thể Origin; GET / HEAD / OPTIONS và POST `/api/auth/callback/google` với `cross-site` vẫn qua; `/api` không cookie ở configured → `next()`, không 307; `unstable_doesMiddlewareMatch`: `/api/*` khớp, `_next/static` không. **Test quét**: đọc mọi `src/app/api/**/route.ts`, thay `[id]` bằng `x`, khẳng định matcher khớp và proxy trả 403 cho mọi method ghi mà file export (trừ auth) |
| P3 | `readJson` kiểm Content-Type bằng `isJsonContentType`, sai → `415 unsupported_media_type` | `src/server/http.ts`, `src/server/http.test.ts`, `src/app/api/tasks/route.test.ts`, `src/app/api/tasks/[id]/route.test.ts` | api-builder | Sửa test `readJson` cũ (body chuỗi không header tự mang `text/plain`); thêm ca 415; route POST / PATCH gửi `text/plain` → 415 và `createTask` / `updateTask` không được gọi |
| P4 | Docs 06 (quy ước, hai mã lỗi, lý do không dùng CSRF token, bỏ dòng "Chưa có…"), docs 04 (cây thư mục, vị trí lớp kiểm), mục 3 (rà soát client cho AC7, kết quả đột biến) | `docs/06-api.md`, `docs/04-architecture.md`, file nhiệm vụ | tự làm | — |

Thứ tự: P1 trước; P2 và P3 song song (file tách rời, cùng phụ thuộc P1); P4 cuối.

Đột biến cho AC8 (đúng test tương ứng phải đỏ): AC1 cho `cross-site` / `none` qua; AC2 so host bỏ scheme / port, bỏ chặn `Origin: null`; AC4 bỏ kiểm Content-Type trong `readJson`; AC5 bỏ ngoại lệ `/api/auth`; AC6 trả `api` về lookahead của matcher.

Rủi ro / phụ thuộc:
- Origin sau reverse proxy đổi Host → 403 nhầm. Vercel không gặp; kiểm tay trên Preview (AC7: tạo / sửa / xoá một công việc).
- `/api` trước đây không qua proxy: phải có test chắc không phát sinh redirect `/login` (API tự trả 401 / 503).
- Proxy giờ chạy cả cho GET `/api`: chi phí nhỏ, nhánh `next()` sớm.
- `matcher` phải là literal (Next đọc tĩnh); test quét dùng chính `config` được export.
- `http.test.ts` gửi body chuỗi không header sẽ đỏ → P3 sửa. Route test khác đã gửi `content-type` trong helper.
- Client: `workspace-api.ts`, `task-files-api.ts`, `create-doc-api.ts`, `attach-doc-api.ts` gửi `Content-Type: application/json` khi có body; `drive-files-api.ts` DELETE không body.
- Server action (`src/server/auth/actions.ts`) đã được Next kiểm Origin; `/api/auth` không đổi.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-15) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `051e3e3` | `src/domain/request-guard.test.ts` (82 ca) | ✅ | ✅ | ✅ 4968 | ✅ |
| P2 | `b32e88b` | `src/proxy.test.ts` +74 ca (103 tổng): 4 method × `Sec-Fetch-Site` / `Origin`, GET/HEAD/OPTIONS, `/api/auth/*`, không redirect `/api` ở cả 3 chế độ, `unstable_doesMiddlewareMatch`, test quét 12 route ghi / 16 cặp route × method | ✅ | ✅ | ✅ 5062 | ✅ |
| P3 | `eca76f2` | `src/server/http.test.ts` +5 ca 415 (kèm `bodyUsed === false`) + 2 ca charset / hoa thường; `tasks/route.test.ts` POST `text/plain` → 415; `tasks/[id]/route.test.ts` PATCH → 415 | ✅ | ✅ | ✅ 5062 | ✅ |
| P4 | `ed39584` | — (docs 04, 06) | — | — | — | — |

Test viết trước: P1 đỏ vì chưa có module; P2 74 ca mới đỏ trước khi sửa proxy; P3 7 ca mới đỏ trước khi sửa `readJson`.

Đột biến (AC8), mỗi ca hoàn nguyên và kiểm lại xanh:

| Luật | Đột biến | Kết quả |
|---|---|---|
| AC1 | proxy bỏ kiểm cho `DELETE` | 14 ca đỏ: 7 ca DELETE `/api/tasks/x` (3 `Sec-Fetch-Site`, 4 `Origin`), ca "có cookie mà cross-site", 6 ca DELETE của test quét |
| AC2 | `parseOrigin` so `hostname` thay vì `origin` (bỏ scheme / port) | 11 ca đỏ: 3 ca khác scheme / port / cổng localhost ở `request-guard.test.ts` + 8 ca `Origin` khác scheme / port ở `proxy.test.ts` |
| AC2 | bỏ dòng `if (origin.trim() === "null") return false;` | **vẫn xanh** (185/185): `new URL("null")` ném lỗi nên `parseOrigin` đã từ chối `null`; dòng đó thừa. Ca `Origin: null` vẫn được phủ — đột biến làm `parseOrigin` nhận mọi chuỗi mới làm nó đỏ. Ghi để bước 4 xét (bỏ dòng thừa hay giữ làm phòng thủ) |
| AC4 | `readJson` bỏ kiểm Content-Type (`if (false && …)`) | 7 ca đỏ: 5 ca 415 ở `http.test.ts` + POST `/api/tasks` + PATCH `/api/tasks/[id]` |
| AC5 | `isCsrfGuardedPath` không loại `/api/auth` | 2 ca đỏ: POST `/api/auth/callback/google`, `/api/auth/signout` cross-site |
| AC6 | đưa `api` về lookahead của `matcher` | 19 ca đỏ: 3 ca matcher `/api/...` + 16 ca test quét |

Rà soát client (AC7): `src/store/workspace-api.ts` (`requestInit`), `src/features/tasks/task-files-api.ts`, `src/components/layout/create-doc-api.ts`, `src/components/layout/attach-doc-api.ts` gửi `Content-Type: application/json` khi có body; `src/features/docs/drive-files-api.ts` và DELETE của `task-files-api.ts` không có body (không qua `readJson`). Mọi lời gọi là `fetch` tương đối cùng origin nên trình duyệt gửi `Sec-Fetch-Site: same-origin`. Kiểm tay trên Preview: chờ PR.

## 4. Review code

Reviewer đã chạy trên `git diff develop...HEAD` @ `ed39584`: `layer-reviewer`; `typescript` và `security` chạy bằng agent `general-purpose` (repo không có định nghĩa agent `typescript-reviewer` / `security-reviewer`). Không có CRITICAL / HIGH. Security không tìm được đường lách: method (không route nào tự export HEAD / OPTIONS, Next bỏ qua header override method), đường dẫn (`..`, `%2e`, `//`, gạch chéo cuối, chữ hoa đều chỉ có thể chặn nhầm chứ không lách được), GET không đổi dữ liệu người dùng, server action do Next kiểm, `/api/auth` có token riêng.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/proxy.ts:37` | `appOrigin = request.nextUrl.origin`: Next 16.4.6 dựng URL này từ địa chỉ lắng nghe (`http://localhost:<port>`), không từ Host, khi không bật `experimental.trustHostHeader` (`node_modules/next/dist/server/lib/router-utils/resolve-routes.js:118`, đã đọc lại: đúng). Nhánh dự phòng (không có `Sec-Fetch-Site`, chỉ có `Origin`) vì thế chặn nhầm mọi request ghi khi mở dev qua IP LAN / HTTP thường (trình duyệt chỉ gửi `Sec-Fetch-*` ở ngữ cảnh an toàn) hoặc trình duyệt cũ sau reverse proxy. Vercel không bị (kiểm trên Preview theo AC7) | security |
| R2 | MEDIUM | `src/proxy.test.ts:229` | Test quét chỉ đọc file tên đúng `route.ts` (bỏ sót `route.tsx` / `.js` / `.mjs`) và regex export có thể sót dạng lạ; `>= 12` chỉ chặn trường hợp quét ra rỗng, không chặn sót một route mới. Đề xuất: khớp mọi đuôi route và bắt mỗi file route phải được xếp loại (có handler ghi, hoặc nằm trong danh sách chỉ đọc khai rõ) | typescript |
| R3 | MEDIUM | `src/proxy.test.ts` ~240–275 | Comment test quét nói quá: proxy chặn theo đường dẫn nên `403` đúng với mọi `/api/*`; bằng chứng riêng từng route chỉ là `matches(urlPath)` + ngoại lệ `/api/auth` | typescript |
| R4 | LOW | `src/domain/request-guard.ts:39,41` | Kiểm `"null"` thừa (`new URL("null")` ném lỗi); khớp đột biến AC2 vẫn xanh ở mục 3 | layer, typescript |
| R5 | LOW | `src/proxy.ts:27` | `isApiPath` lặp logic `isUnder(pathname, "/api")` của domain; nên export một hàm từ `request-guard.ts` | layer, typescript |
| R6 | LOW | `docs/tasks/T053-csrf-protection.md` mục 3 | Dòng P4 ghi "(commit này)" thay vì hash `ed39584` | layer |
| R7 | LOW | `src/proxy.test.ts` | Tham số `path` che module `node:path` đã import | typescript |
| R8 | LOW | `src/proxy.test.ts` | File ~280 dòng gồm ba việc (redirect trang, chặn CSRF, quét route); đề xuất tách phần quét ra `src/proxy.routes.test.ts` | typescript |
| R9 | LOW | `src/proxy.ts` `matcher` | Có từ trước T053: lookahead `(?!login…)` bỏ qua cả `/login-x`, `/loginfoo` | typescript |
| R10 | LOW | `src/server/http.test.ts` | Ca "415 khi vắng Content-Type" không khẳng định `bodyUsed === false` (request đó không có body nên vô hại) | typescript |
| R11 | LOW | route ghi không body (`tasks/[id]/calendar`, các DELETE) | Không qua `readJson` nên chỉ dựa vào lớp nguồn gốc (+ preflight CORS, `SameSite=Lax`). Hiện không khai thác được; nên ghi vào docs 06 | security |
| R12 | LOW (thông tin) | `src/domain/request-guard.ts` | `Sec-Fetch-Site: same-origin` thắng cả khi `Origin` lạ (đúng spec, trình duyệt không giả được); `same-site` bị chặn — đừng tách app / api ra subdomain | typescript, security |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: `appOriginFromRequest` (domain) dựng origin của app từ `nextUrl.protocol` + `X-Forwarded-Host` (giá trị đầu) / `Host`, chỉ nhận tên máy trần (có đường dẫn / userinfo / `?` / `#` → dùng `nextUrl.origin`); proxy dùng nó. Test: 21 ca domain + 7 ca proxy với URL `http://localhost:3000` (giả địa chỉ lắng nghe) và `host` LAN / `x-forwarded-host`. Đột biến: proxy dùng lại `nextUrl.origin` → 3 ca đỏ; bỏ kiểm tên máy trần → 6 ca đỏ | (commit này) |
| R2 | đã sửa: quét `route.(ts\|tsx\|js\|mjs\|jsx\|cjs)`; mỗi file route phải có handler ghi hoặc nằm trong `READ_ONLY_ROUTES` (6 route GET), file chỉ đọc không chứa chữ POST / PUT / PATCH / DELETE, danh sách không có mục cũ. Đột biến: thêm `/api/tasks` vào danh sách → 1 ca đỏ; route tạm `__t053tmp/route.js` có POST: bộ lọc mới bắt được (403), bộ lọc cũ bỏ sót; đã xoá file tạm | (commit này) |
| R3 | đã sửa: comment nói rõ test quét chứng minh matcher phủ mọi đường dẫn route ghi và ngoại lệ `/api/auth`; 403 chỉ phụ thuộc đường dẫn | (commit này) |
| R4 | đã sửa: bỏ kiểm chuỗi `"null"`; giữ `actual !== "null"` cho origin opaque (`data:`), thêm 3 ca. Đột biến bỏ `actual !== "null"` → 1 ca đỏ | (commit này) |
| R5 | đã sửa: `isApiPath` export từ `request-guard.ts`, `isCsrfGuardedPath` và proxy dùng chung | (commit này) |
| R6 | đã sửa ở commit `0270ba9` (hash P4) | `0270ba9` |
| R7 | đã sửa: tham số `path` → `urlPath` | (commit này) |
| R8 | để sau: tách test quét ra file riêng — không đổi hành vi, file test vẫn đọc được | — |
| R9 | để sau: có từ trước T053, ngoài phạm vi (lookahead `login` của matcher) | — |
| R10 | để sau: vô hại (request không có body) | — |
| R11 | đã sửa (docs): `docs/06-api.md` ghi route ghi không body chỉ dựa vào lớp nguồn gốc, `POST` mới phải đọc body bằng `readJson` | (commit này) |
| R12 | bỏ qua: đúng thiết kế, ghi vào docs 06 sẵn (chặn `same-site`) | — |

Ghi chú: agent sửa domain viết code trước test (đột biến ở trên bù lại); docs 04 thêm `isApiPath`, `appOriginFromRequest`.

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 5103 / 5103 (179 file) · build ✅

## 6. Review lại

Vòng 1 (`git diff 0270ba9..HEAD`, `layer-reviewer` + agent `general-purpose` đóng vai typescript và security): **không có CRITICAL / HIGH / MEDIUM**. R1–R5, R7, R11 xác nhận đã sửa thật; security xác nhận trang khác không điều khiển được `Host` / `X-Forwarded-Host` (form không đặt được, `no-cors` bỏ header, `cors` cần preflight, redirect chéo gửi `Origin: null`), Vercel không bị chặn nhầm (`x-forwarded-proto`, `Host`, `X-Forwarded-Host` luôn có).

| # | Mức | Vấn đề | Xử lý |
|---|---|---|---|
| RR1 | LOW | docs 06 còn ghi test quét `route.ts` | đã sửa (docs 06: mọi file `route.*`) |
| RR2 | LOW | Tự host sau reverse proxy không chuyển `X-Forwarded-Proto` / bỏ cổng khỏi host → chặn nhầm trình duyệt không gửi `Sec-Fetch-Site` | đã ghi vào docs 06 |
| RR3 | LOW | Comment `checkRequestOrigin` chưa nhắc `appOriginFromRequest` / origin opaque | để sau |
| RR4 | LOW | Test quét: route chỉ đọc dùng `export * from …` có thể giấu POST | để sau (chặn thêm `/export\s*\*/` cho route chỉ đọc) |
| RR5 | LOW (thông tin) | DNS rebinding ở demo: nhánh `Origin` dự phòng giờ cũng cho qua như nhánh `Sec-Fetch-Site` vốn đã cho qua — không đổi mức phơi nhiễm | không làm |
| RR6 | LOW | Chưa có test `Host` IPv6 (`[::1]:3000`); code xử lý đúng | để sau |

## 7. Final

**Tóm tắt:** Chống CSRF cho mọi route ghi của API bằng hai lớp, không dùng CSRF token.
- **Nguồn gốc** (`src/proxy.ts`, `matcher` giờ gồm `/api`): mọi `POST` / `PUT` / `PATCH` / `DELETE` tới `/api/*` trừ `/api/auth/*` phải có `Sec-Fetch-Site: same-origin`; thiếu header đó thì `Origin` phải trùng origin của app, dựng từ `X-Forwarded-Host` / `Host` (`appOriginFromRequest`, vì Next 16 dựng `nextUrl.origin` từ địa chỉ lắng nghe); vắng cả hai thì cho qua. Bị chặn → `403 cross_origin_rejected`, route không được nạp. Áp ở mọi chế độ; proxy không bao giờ chuyển `/api` về `/login`.
- **JSON bắt buộc** (`readJson`): `Content-Type` khác `application/json` → `415 unsupported_media_type`, không đọc body.
- Luật thuần ở `src/domain/request-guard.ts`. Test quét mọi file `route.*` dưới `src/app/api` bắt mỗi route được xếp loại (có handler ghi → phải bị chặn; hoặc nằm trong danh sách chỉ đọc).
- Test: 5103 (tăng từ 4886 trước nhánh); mỗi luật có ca đột biến ghi ở mục 3 và 5. Review: 3 MEDIUM + 9 LOW ở vòng đầu, sửa 3 MEDIUM + 5 LOW; vòng lại không còn CRITICAL / HIGH / MEDIUM.

**Tiêu chí nghiệm thu:** AC1–AC6, AC8, AC9 đạt (test tự động + đột biến). AC7: client đã rà soát, demo không đổi; kiểm tay trên Preview (tạo / sửa / xoá một công việc) **chờ PR**.

**Tài liệu đã cập nhật:** `docs/06-api.md` (mục chống CSRF, mã lỗi 403 / 415, lý do không dùng token, route không body, reverse proxy), `docs/04-architecture.md` (`domain/request-guard.ts`, `proxy.ts`). Không đổi 01 / 02 / 03 (không biến môi trường, scope, migration mới).

**Pull Request:** điền khi mở PR · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** dòng T79 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo)

**Việc để sau:**
- Kiểm tay trên Preview (AC7).
- LOW còn lại: R8 tách test quét ra file riêng; R9 lookahead `login` của `matcher` khớp cả `/login-x` (có từ trước); R10 khẳng định `bodyUsed` ở ca 415 vắng header; RR3 comment `checkRequestOrigin`; RR4 route chỉ đọc dùng `export *` có thể giấu POST; RR6 test `Host` IPv6.
- Rate limit, giới hạn kích thước body, security headers: T73.

> Các mục LOW để sau ở trên (R8, R9, R10, RR3, RR4, RR6) đã được xử lý ở T081.
