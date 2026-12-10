# T039 · `GET /api/activities?from=` để thẻ Hoạt động không sót cảnh báo trần 200

| | |
|---|---|
| Nhánh | `feat/T039-activities-from-param` |
| Tạo từ | `develop` @ `4e6a713` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T90** "Activities: thêm ?from= hoặc cờ hasMore để không sót khi chạm trần 200".

## 1. Docs – yêu cầu

**Bối cảnh:** thẻ "Hoạt động của tôi" (T022) gọi `GET /api/activities?limit=200` rồi đếm `task_done` theo
7 ngày. Hai lỗ hổng: (1) route trả mọi loại hoạt động, nên người dùng nhiều hoạt động khác bị cắt mất các
ngày đầu cửa sổ; (2) `server/activities.ts` loại bản ghi `type` lạ **sau** `take: limit`, nên một lượt đã
chạm trần vẫn có thể trả ít hơn `limit` và `activityWindowComplete` (dựa vào `length < limit`) bỏ sót
cảnh báo "Chỉ tính 200 hoạt động gần nhất".

**Hướng chọn:** `?from=` (sheet cho chọn `?from=` hoặc `hasMore`). Giữ nguyên hình dạng phản hồi
`{ data: Activity[] }` để không phá `workspace-api.ts` và parser của thẻ; cờ `hasMore` sẽ buộc đổi hình
dạng. Lọc `type` ngay trong truy vấn DB để "đủ `limit` phần tử" ⇔ "đã chạm trần".

**Mục tiêu:** thẻ chỉ tải hoạt động trong cửa sổ 7 ngày và cảnh báo trần chính xác (không bao giờ bỏ sót).

**Phạm vi:**
- `GET /api/activities` nhận thêm `?from=` (tuỳ chọn): mốc thời gian ISO 8601 **có** múi giờ (`Z` hoặc
  `±hh:mm`); chỉ trả bản ghi `createdAt >= from`. Sai định dạng / gửi lặp → 400. Chuỗi rỗng coi như không gửi
  (theo quy ước query hiện có).
- `listActivities` lọc `type ∈ ACTIVITY_TYPES` trong `where` của Prisma (thay vì lọc sau `take`); vẫn giữ
  `activityFromRecord` làm lưới cuối.
- Thẻ Hoạt động gửi `from` = 0 giờ (giờ máy người dùng) của ngày đầu cửa sổ (`completionWindowStart(today)`);
  query key mang `from`, nên sang ngày mới thì tải lại đúng cửa sổ mới.
- `activityWindowComplete` viết lại theo ngữ nghĩa mới: mọi phần tử đã nằm trong cửa sổ, nên
  `length >= limit` → có thể thiếu → cảnh báo; `length < limit` → đủ. Bỏ đoạn "hạn chế đã biết".
- `docs/06-api.md` cập nhật mô tả route, mục Activity và đoạn ghi chú T022 / T029.

**Ngoài phạm vi:**
- Cờ `hasMore` / con trỏ phân trang; lọc theo `?type=`.
- `src/store/workspace-api.ts` (vẫn gọi `?limit=200` không `from`, chỉ hưởng lợi từ lọc `type` trong DB).
- Route thống kê thay cho `GET /api/tasks` (T91), rate limit (T73).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] AC1 `GET /api/activities?from=2026-12-03T00:00:00%2B07:00&limit=…` chỉ trả bản ghi có `createdAt >= from`
  (test route / hàm truy vấn với Prisma mock: `where.createdAt.gte` đúng `Date` đã parse).
- [x] AC2 `from` sai (không phải ISO, thiếu múi giờ, ngày không tồn tại) → 400; `from` gửi hai lần → 400;
  `from=` rỗng hoặc không gửi → hành vi cũ (không lọc thời gian).
- [x] AC3 Truy vấn Prisma có `type: { in: ACTIVITY_TYPES }` trong `where` (test khẳng định đối số `findMany`),
  nên bản ghi `type` lạ không chiếm chỗ trong `take`.
- [x] AC4 Thẻ Hoạt động ở configured gọi `/api/activities?limit=200&from=<ISO của 0 giờ địa phương ngày đầu cửa sổ>`;
  query key chứa `from`. Chế độ demo vẫn không gửi request nào.
- [x] AC5 `activityWindowComplete`: `length >= limit` → `false` (hiện "Chỉ tính 200 hoạt động gần nhất");
  `length < limit` → `true`. Có test đột biến chứng minh test đỏ khi quay về logic cũ.
- [x] AC6 `GET /api/activities?limit=200` (không `from`, như `workspace-api.ts`) vẫn trả như trước, không lỗi.
- [x] AC7 `docs/06-api.md` mô tả `?from=` và việc lọc `type` trong DB; typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 06 API · 04 kiến trúc (nếu có nhắc thẻ Hoạt động / trần 200).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Domain (chỉ phần này sửa `validation.ts`): `listActivitiesQuerySchema` thêm `from: emptyToUndefined(z.iso.datetime({ offset: true }))` → `Date \| undefined`; thêm `"from"` vào `LIST_ACTIVITIES_QUERY_KEYS`. `dates.ts` thêm `startOfLocalDayIso(date: ISODate)` = `new Date(y, m-1, d).toISOString()` | `src/domain/validation.ts`, `src/domain/dates.ts` | `feature-builder` | `validation.test.ts`: hợp lệ với `Z`, `+07:00`, có mili giây (`2026-12-03T00:00:00+07:00` → `2026-12-02T17:00:00.000Z`); lỗi khi thiếu múi giờ, `2026-02-31T00:00:00Z`, `2026-12-03`, `abc`, thiếu giây, `+24:00`; `""` / không gửi → `undefined`; `limit` như cũ. `dates.test.ts`: `getHours() === 0`, đúng ngày; một ca đổi `process.env.TZ` (khôi phục ở `afterEach`) |
| P2 | Server: route truyền `from` xuống; `listActivities(userId, { limit, from? })`, `where` = `{ userId, type: { in: [...ACTIVITY_TYPES] }, ...(from && { createdAt: { gte: from } }) }`; giữ `activityFromRecord` làm lưới cuối; sửa JSDoc | `src/app/api/activities/route.ts`, `src/server/activities.ts` | `api-builder` | `server/activities.test.ts`: `findMany` có `type.in` (AC3), `createdAt.gte` đúng `Date` (AC1), không có `createdAt` khi thiếu `from` (AC6). `route.test.ts`: `from` sai → 400, gửi hai lần → 400, rỗng / không gửi → không `from`, `%2B07:00` → đúng `Date`. Sửa test cũ gọi `listActivities(userId, 200)`. Đột biến: bỏ `type.in`, bỏ `gte` |
| P3 | Client: `activitiesUrl` thêm `from`; `activityWindowFrom(today)` = `startOfLocalDayIso(completionWindowStart(today))` trong `activity-card-state.ts`; `activitiesQueryOptions({ isDemo, limit, from })`, key `activitiesQueryKey({ limit, from })` (tiền tố giữ nguyên nên chỗ invalidate không đổi); hook lấy `today` từ `useUI()`; `activityWindowComplete(activities, limit)` = `limit <= 0 \|\| length < limit`, bỏ `windowStart` / `oldestActivityDate` / đoạn "hạn chế đã biết"; sửa lời gọi ở `activity-card.tsx` | `src/features/dashboard/activity-card-api.ts`, `activity-card-query.ts`, `activity-card-state.ts`, `use-activity-card.ts`, `activity-card.tsx` | `feature-builder` | `activity-card-api.test.ts`: URL có `from` đã encode (`%2B`), không `from` thì như cũ. `activity-card-query.test.ts`: key chứa `from`, hai ngày → hai key, demo `enabled: false`, `queryFn` gọi đúng URL (AC4). `activity-card-state.test.ts`: viết lại ca `activityWindowComplete` — `length === limit` → `false` kể cả khi bản ghi cũ nhất trước đầu cửa sổ (ca đột biến, logic cũ phải đỏ, AC5); `length < limit` → `true`; `activityWindowFrom` rơi vào 0 giờ ngày `today - 6` |
| P4 | Docs: `06-api.md` (dòng route, mục Activity, ghi chú T022 / T029), `04-architecture.md` (thẻ Hoạt động: key mang `from`, cảnh báo theo `length >= limit`) | `docs/06-api.md`, `docs/04-architecture.md` | tự làm | — (4 lệnh xanh, AC7) |

Thứ tự: P1 trước (P2 cần schema, P3 cần `startOfLocalDayIso`); P2 và P3 song song (không chung file); P4 cuối.

Rủi ro / phụ thuộc:
- Chỉ P1 sửa `validation.ts`; P2 chỉ import.
- `workspace-api.ts` gọi `?limit=200` không `from`: không phải sửa; lọc `type` trong DB chỉ khiến bản ghi lạ không còn chiếm chỗ (có lợi).
- `from` tính theo nửa đêm giờ máy; `today` của `useUI()` cũng là ngày địa phương nên khớp biểu đồ; sang ngày mới key đổi, thẻ tự tải lại.
- Đúng 200 hoạt động trong cửa sổ → vẫn cảnh báo dù có thể đủ (dương tính giả, chấp nhận; không bao giờ bỏ sót).
- Đổi `process.env.TZ` trong test phải khôi phục ở `afterEach`.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-09)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `c11ef4e` | +27 (`validation.test.ts` 19, `dates.test.ts` 8); đột biến: bỏ `offset` → 4 đỏ, bỏ `from` → 17, bỏ key `"from"` → 3, bỏ transform `Date` → 6, `Date.UTC` → 7, giữa trưa → 7 | ✅ | ✅ | ✅ 4358 | ✅ |
| P2 | `22e6ca2` | +3 server (`type.in`, `createdAt.gte`, không `from` → không lọc thời gian), +9 route (5 `from` sai → 400, lặp → 400, rỗng / thiếu, `%2B07:00`); sửa 4 khẳng định cũ; đột biến: bỏ `type.in` → 3 đỏ, bỏ `gte` → 1, route không truyền `from` → 1 | ✅ | ✅ | ✅ 4376 | ✅ |
| P3 | `710ec1d` | api +4, query +3 / sửa 4, state viết lại `activityWindowComplete` + `activityWindowFrom`; đột biến: logic cũ → 2 đỏ, bỏ `from` khỏi URL → 5, khỏi key → 2, `from` = hôm nay → 4. Agent để sót đột biến M4 và một `cp -i` treo; đã dừng agent, đối chiếu bản sao, khôi phục 1 dòng trước khi chạy verifier | ✅ | ✅ | ✅ 4376 | ✅ |
| P4 | `c670939` | — (chỉ docs 06, 04) | — | — | — | — |

## 4. Review code

Reviewer đã chạy trên `git diff develop...HEAD` (`45e2cfc`): `layer-reviewer`; vai typescript và security chạy bằng `general-purpose` (repo không có agent chuyên trách, như các nhiệm vụ trước).

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/features/dashboard/use-activity-card.ts:33-36` | Không có test cho chỗ nối `useUI().today` → `activityWindowFrom` → `activitiesQueryOptions({ from })` (không có `.test.tsx` cho hook / thẻ). Xoá `from` khỏi lời gọi trong hook thì mọi test vẫn xanh, thẻ lặng lẽ quay về tải mọi hoạt động (AC4 chỉ được phủ ở tầng `activitiesQueryOptions` / `activitiesUrl`). Đã kiểm lại: đúng, thư mục chỉ có `my-tasks-card.hook.test.tsx` | typescript |
| R2 | LOW | `src/features/dashboard/use-activity-card.ts:36`, `activity-card-state.ts:36` | Qua nửa đêm `today` đổi → key đổi → query mới `pending` → cả thẻ (kể cả phần công việc đã có) hiện khung chờ tới khi request mới xong. Không phải vòng lặp (đổi một lần mỗi ngày). Gợi ý `placeholderData: keepPreviousData` | typescript |
| R3 | LOW | `src/domain/validation.ts:222-226` | `from` nhận năm `0000`–`9999`; reviewer không kiểm được Postgres có nhận năm 0 không (nếu không → 500 chung thay vì 400, không lộ gì). Đã đối chiếu: `timestamp` của PostgreSQL nhận từ 4713 TCN, nên năm 0 (= 1 TCN) hợp lệ | security |

Không có CRITICAL / HIGH. `layer-reviewer` và security: không có phát hiện nào khác (auth và lọc `userId` giữ nguyên, 400 không phản chiếu input, `from` vào Prisma dưới dạng `Date`, index `[userId, createdAt]` phục vụ truy vấn).

## 5. Fix bug

Diff trước bước 5: `bccbcbb`.

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: thêm `use-activity-card.hook.test.tsx` (3 test: URL `?limit=200&from=<activityWindowFrom(today)>` ở configured; demo không gọi `fetch`; đổi sang ngày sau → request mới với `from` mới). Đột biến: bỏ `from` trong hook → 2 test đỏ | `e0b114d` |
| R2 | đã sửa: `placeholderData: keepPreviousData` cho `activitiesQueryOptions` (tasks không đổi); test query khẳng định `keepPreviousData`, test hook: trong lúc chờ cửa sổ mới vẫn `ready` với dữ liệu cũ, `/api/tasks` không gọi lại. Đột biến: bỏ dòng → test query + test hook đỏ | `e0b114d` |
| R3 | bỏ qua: không tái hiện được — `timestamp` PostgreSQL nhận năm 0 (= 1 TCN), không ra 500 | — |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 4380 (164 file) · build ✅. `tsc --listFilesOnly` có in `use-activity-card.hook.test.tsx` (file được kiểm kiểu).

## 6. Review lại

Vòng 1 (diff `bccbcbb..HEAD`, cùng ba reviewer của bước 4): không còn CRITICAL / HIGH / MEDIUM.

- `layer-reviewer`: không có.
- security: không có — `keepPreviousData` chỉ giữ dữ liệu trong observer đang mount; đăng xuất `queryClient.clear()` + tải lại toàn trang nên không lộ sang phiên khác.
- typescript: đã đối chiếu `queryObserver.ts` của TanStack — key mới lỗi (kể cả 401) → bỏ placeholder → thẻ hiện lỗi; "Thử lại" không đưa placeholder về; test hook đỏ khi bỏ `from`, khi dùng sai `today` / sai hàm cửa sổ, khi bỏ `placeholderData`; không có cảnh báo `act`.

| # | Mức | File:dòng | Vấn đề | Xử lý |
|---|---|---|---|---|
| R4 | LOW | `src/features/dashboard/activity-card-query.ts:71-73`, `use-activity-card.hook.test.tsx` | Chưa có test cho "key mới trả 401 trong lúc hiện placeholder → thẻ hiện lỗi" (hành vi hiện tại đúng) | để sau |

## 7. Final

**Tóm tắt:** `GET /api/activities` nhận `?from=` (ISO 8601 có múi giờ và giây; sai / lặp → 400; rỗng = không gửi) và lọc `type ∈ ACTIVITY_TYPES` + `createdAt >= from` ngay trong truy vấn Prisma, nên "trả đủ `limit`" ⇔ "đã chạm trần". Thẻ "Hoạt động của tôi" gửi `from` = 0 giờ địa phương của ngày đầu cửa sổ 7 ngày (`activityWindowFrom`), key mang `from`, `keepPreviousData` để qua nửa đêm không nháy khung chờ; cảnh báo "Chỉ tính 200 hoạt động gần nhất" khi `length >= limit` (đúng 200 vẫn cảnh báo — dương tính giả chấp nhận, không bao giờ sót). Lớp workspace vẫn gọi `?limit=200` không `from`. Không migration, không route mới, không scope Google.

**Tiêu chí nghiệm thu:** 7/7 đạt (đánh dấu ở mục 1), tất cả bằng test tự động có đột biến: AC1/AC3/AC6 `server/activities.test.ts` + `route.test.ts`; AC2 `validation.test.ts` + `route.test.ts`; AC4 `activity-card-query.test.ts` + `use-activity-card.hook.test.tsx`; AC5 `activity-card-state.test.ts`; AC7 docs + 4 lệnh xanh (typecheck, lint, test 4380 / 164 file, build) ở `verifier` cuối.

**Tài liệu đã cập nhật:** `docs/06-api.md` (dòng route, mục Activity, ghi chú T022 / T029), `docs/04-architecture.md` (`server/activities.ts`, thẻ Hoạt động), `docs/tasks/README.md`.

**Merge vào develop:** commit `19ecc36`, 2026-12-09

**Sheet nhiệm vụ:** dòng T90 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- Kiểm tay ở configured với tài khoản thật (thẻ gọi `?limit=200&from=…`, cảnh báo khi > 200 hoạt động trong 7 ngày).
- R4 (LOW): test "key mới trả 401 trong lúc hiện placeholder → thẻ hiện lỗi".
- Lớp workspace (`workspace-api.ts`) vẫn tải 200 hoạt động mới nhất không theo cửa sổ; route thống kê thay `GET /api/tasks` (T91); rate limit (T73).
- Sự cố trong lúc làm: agent kiểm đột biến bằng `cp` (alias `cp -i`) để sót một đột biến và tiến trình treo — lần sau dặn `/bin/cp -f` và kiểm `ps` trước khi chạy verifier.
