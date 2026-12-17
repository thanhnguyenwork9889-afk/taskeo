# T064 · Ổn định test múi giờ: ghim TZ và đổi mốc tzdata sang mốc lịch sử

| | |
|---|---|
| Nhánh | `test/T064-stable-timezone-tests` |
| Tạo từ | `develop` @ `4b1a149` |
| Trạng thái | done |
| Ngày tạo | 2026-12-17 |

Nguồn: sheet nhiệm vụ, dòng **T98** "Ổn định test múi giờ: ghim TZ trong vitest.config.ts, đổi mốc tzdata tương lai sang mốc lịch sử" (ghi chú: từ T37, T41).

## 1. Docs – yêu cầu

**Mục tiêu:** kết quả bộ test không phụ thuộc múi giờ của máy chạy, và không đỏ chỉ vì một bản tzdata mới đổi luật giờ của các mốc chưa "đóng băng".

**Phạm vi:**
- Ghim `TZ` trong cấu hình vitest cho cả hai project `node` và `jsdom`. File thật là `vitest.config.mts` (T025 đổi đuôi), không phải `vitest.config.ts`. Giá trị: `Asia/Ho_Chi_Minh` (mặc định của app; offset +07 đủ để ca biên `activityWindowComplete` của T022 F3 phân biệt được đúng / sai, cần ≥ +6).
- Đổi các ca test phụ thuộc luật DST của mốc 2026 trở đi sang mốc 2024, chủ yếu `src/shared/utils/time-zone.test.ts` (New York, Beirut, Cairo, Havana, Azores, Santiago, Chatham, Lord_Howe) và tuần DST của `src/app/api/calendar/events/route.test.ts`. Rà thêm các file test khác.

**Ngoài phạm vi:**
- Code chạy (`src/**` ngoài file test).
- Ca nhảy 2 giờ `Antarctica/Troll` (việc để sau của T020).
- Đổi ngày 2025 / 2026 ở các ca không phụ thuộc luật DST (ví dụ Asia/Ho_Chi_Minh, UTC, Asia/Kathmandu).
- Các test tự đổi `process.env.TZ` để chứng minh độc lập múi giờ: giữ nguyên.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] `vitest.config.mts` ghim `TZ=Asia/Ho_Chi_Minh`; một test ở mỗi project (`node`, `jsdom`) khẳng định múi giờ runtime đúng giá trị đó, và đỏ khi gỡ dòng ghim trên máy chạy múi giờ khác.
- [x] `npm test` xanh khi đặt `TZ` ngoài shell là `UTC`, `America/Los_Angeles`, `Pacific/Kiritimati`.
- [x] Không còn ca test nào kỳ vọng kết quả theo luật DST của một ngày từ 2026 trở đi.
- [x] Mỗi ca được dời vẫn kiểm đúng tính chất cũ (ngày 23 h / 25 h / 23,5 h / 24,5 h, nửa đêm không tồn tại, nửa đêm lặp hai lần, lệch 45 phút); không bỏ ca nào.
- [x] `typecheck`, `lint`, `test`, `build` xanh.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc (chỉ khi mục về hai tầng test cần nhắc `TZ` ghim) · `docs/07-workflow.md` mục *Hai tầng test*.

## 2. Kế hoạch từng phần

Cách ghim: `process.env.TZ = "Asia/Ho_Chi_Minh";` ở đầu `vitest.config.mts` (chạy trong tiến trình chính trước khi tạo worker; đè cả `TZ` của shell). Không dùng `test.env`.

| Phần | Việc | File | Agent | Test cần viết / cách chứng minh đỏ |
|---|---|---|---|---|
| P1 | Test khẳng định TZ ở hai project (viết trước P2) | mới `src/test/time-zone-pin.test.ts`, `src/test/time-zone-pin.dom.test.tsx` | `feature-builder` | `process.env.TZ`, tên zone runtime = `normalizeTimeZone(...)` (ICU trả `Asia/Saigon`), offset −420; chạy với `$env:TZ="UTC"` phải đỏ |
| P2 | Ghim TZ, chạy cả bộ test | `vitest.config.mts` | tự làm | P1 xanh với `TZ=UTC`; gỡ dòng ghim → đỏ |
| P3 | Mốc 2026 → 2024 (bảng A) | `src/shared/utils/time-zone.test.ts` | `feature-builder` | thêm khẳng định canh nửa đêm không tồn tại / lặp; phá tạm `time-zone.ts` (đảo ứng viên, nhánh khoảng trống, `+ DAY`) → đỏ, rồi hoàn nguyên |
| P4 | Mốc 2024 cho ca NY theo DST (bảng B) | `src/shared/utils/calendar-events.test.ts`, `dates.test.ts` | `feature-builder` | mốc trước 10/03 (EST) → đỏ; phá tạm `startOfLocalDayIso` → đỏ |
| P5 | Tuần DST → 2024-03-04..10 | `src/app/api/calendar/events/route.test.ts` | `api-builder` | phá tạm `timeMax = timeMin + 7 ngày` → đỏ |
| P6 | Ghi quy ước TZ ghim và mốc đã qua | `docs/07-workflow.md` (04 chỉ kiểm) | tự làm | — |
| P7 | Nghiệm thu | — | tự làm | `npm test` với `TZ` = UTC, America/Los_Angeles, Pacific/Kiritimati; typecheck, lint, build; quét lại mốc ≥ 2026 |

Thứ tự: P1 → P2; P3, P4, P5 độc lập (khác file); P6, P7 cuối.

Mốc đề xuất (**mọi kỳ vọng 2024 phải đo khi làm, chưa kiểm**):

- **A. `time-zone.test.ts`:** NY ngày thường 2024-01-20, 23 h 2024-03-10, 25 h 2024-11-03 · Beirut nửa đêm không tồn tại 2024-03-31, lùi giờ 2024-10-26 · Cairo 2024-04-26 · Havana 2024-11-03 · Azores 2024-10-27 · Santiago 2024-04-06 · Chatham 2024-09-28 / 2024-04-06 · Lord_Howe 2024-10-06 / 2024-04-07 · các ca `formatTimeInZone` NY / `us/pacific` / Beirut sang 2024. Giữ nguyên Asia/Ho_Chi_Minh, UTC, Kathmandu, Eucla, test cache và các ca 2025.
- **B. `calendar-events.test.ts`:** hai ca (khoảng dòng 85 và 500) đổi `start` / `end` sang 2024-03-12, không đổi fixture chung. `dates.test.ts` ca NY đổi giờ sang 2024-03-10 / 11.
- Đã rà, giữ nguyên: `calendar/today/route.test.ts`, `calendar-window.test.ts`, `task-record.test.ts`, `project-record.test.ts`, các test query key.

Rủi ro / phụ thuộc:
- Ghim TZ có thể làm đỏ test đang ngầm dựa vào UTC → chạy cả bộ ngay ở P2.
- Sau khi ghim, `it.each` ngày 2026-03-08 / 11-01 ở `dates.test.ts` không còn đi qua ngày DST (kỳ vọng tự tính nên vẫn xanh); chỉ ghi nhận.
- Phá tạm `src/**` để chứng minh đỏ phải hoàn nguyên, `git diff` của file chạy rỗng trước khi commit.
- Dữ liệu ICU theo bản Node: ghi `process.versions.tz` (máy này: `2025b`).

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-17) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `bf76ab7` | `src/test/time-zone-pin.test.ts`, `time-zone-pin.dom.test.tsx` | ✅ | — | đỏ trước P2: 2/2 với `TZ=UTC` và khi không đặt `TZ` | — |
| P2 | `bf76ab7` | (dùng test của P1; xanh với `TZ=UTC`, gỡ dòng ghim thì đỏ lại) | ✅ | ✅ \* | ✅ 212 file / 5613 test (chạy thêm với `TZ` = UTC, America/Los_Angeles) | ✅ |
| P3 | `1af238d` | `time-zone.test.ts`: mốc DST sang 2024, thêm khẳng định canh; phá tạm nguồn đỏ 5 / 7 / 22 ca | ✅ | ✅ \* | ✅ 212 / 5613 | ✅ |
| P4 | `8ce09f5` | `calendar-events.test.ts`, `dates.test.ts`: ca NY sang 2024; mốc trước 10/03 đỏ 3 ca, phá `startOfLocalDayIso` đỏ 7 ca | ✅ | ✅ \* | ✅ 212 / 5613 | ✅ |
| P5 | `312cdb1` | `calendar/events/route.test.ts`: tuần DST 2024-03-04..10; phá tạm `rangeInTimeZone` (cộng độ dài cố định) → đỏ `05:00Z` thay vì `04:00Z` | ✅ | ✅ \* | ✅ 212 / 5613 | ✅ |
| P6 | `4c31944` | — (`docs/07`, `docs/04`) | — | — | — | — |
| P7 | — | `npm test` 212 / 5613 xanh với `TZ` ngoài shell = UTC, America/Los_Angeles, Pacific/Kiritimati; quét mốc từ 2026 | ✅ | ✅ \* | ✅ | ✅ |

Ghi chú cho P2 / P7: theo agent làm P1, Git Bash không truyền `TZ=Asia/Ho_Chi_Minh` sang node (`process.env.TZ` thành `undefined`); đặt `$env:TZ` bằng PowerShell khi nghiệm thu.

\* `npm run lint` nguyên bản đỏ / hết bộ nhớ vì eslint quét worktree sót `.claude/worktrees/vigilant-gagarin-44ba95` (ngoài nhánh này); `npx eslint . --ignore-pattern ".claude/worktrees/**"` thoát 0. `process.versions.tz` = 2025b.

Quét mốc từ 2026 (P7): các ngày còn lại cạnh zone có DST chỉ là sự kiện cả ngày / ngày lịch (`calendar-events.test.ts`), kỳ vọng tính lúc chạy (`calendar/today/route.test.ts`, `it.each` ở `dates.test.ts`), query key, hoặc đổi ngày với offset âm bất kỳ (`task-record`, `project-record`); không còn kỳ vọng theo luật DST 2026+.

## 4. Review code

Reviewer đã chạy (trên `git diff origin/develop...HEAD`): `layer-reviewer`, `typescript-reviewer`. `security-reviewer` không chạy: thay đổi dưới `src/app/api` chỉ là đổi ngày trong một file test.

Kết quả: không có CRITICAL / HIGH / MEDIUM. Ba LOW sau khi gộp trùng:

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | LOW | `src/shared/utils/dates.test.ts:97` | Sau khi ghim +07, `it.each` ngày 2026-03-08 / 11-01 không còn đi qua ngày DST; ca New York (dòng 123) chỉ phủ chiều nhảy tới nên chiều lùi giờ của `startOfLocalDayIso` không còn test nào | layer, typescript |
| R2 | LOW | `vitest.config.mts:11` | Giá trị ghim trùng `DEFAULT_TIME_ZONE`: code dùng nhầm giờ máy thay cho múi giờ mặc định / client vẫn xanh | typescript |
| R3 | LOW | `src/shared/utils/calendar-window.test.ts` (`dstProbes`) | Mốc 2026: không đỏ khi tzdata đổi luật, nhưng có thể âm thầm mất độ phủ DST (ngoài tiêu chí T064) | typescript |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: thêm ca New York ngày lùi giờ (2024-11-03 / 11-04); phá tạm `startOfLocalDayIso` (offset cố định −04) → đỏ, đã hoàn nguyên | `399ecea` |
| R2 | bỏ qua: đánh đổi của việc ghim TZ, đã ghi trong kế hoạch được duyệt và `docs/07` | — |
| R3 | bỏ qua: ngoài tiêu chí của T064, test không đỏ khi tzdata đổi | — |

Sau khi sửa: `dates.test.ts` 23/23, `typecheck` và eslint file này thoát 0; đủ 4 lệnh chạy lại ở bước 7.

## 6. Review lại

Vòng 1 (`git diff 6d5256c..HEAD`): `layer-reviewer` và `typescript-reviewer` đều sạch, không còn phát hiện.

## 7. Final

**Tóm tắt:** `vitest.config.mts` ghim `TZ=Asia/Ho_Chi_Minh` cho cả hai project, có test canh ở `src/test/`. Các kỳ vọng theo luật DST của mốc 2026 trở đi chuyển sang mốc 2024 đã qua; thêm khẳng định canh cho nửa đêm không tồn tại / lặp và ca New York ngày lùi giờ. Code chạy không đổi.

**Tiêu chí nghiệm thu:** 5/5 đạt (mục 1). Riêng `lint`: `npm run lint` nguyên bản ở máy này đỏ / hết bộ nhớ vì quét worktree sót `.claude/worktrees/`; bỏ qua thư mục đó thì thoát 0.

Kiểm lần cuối: typecheck, eslint (bỏ worktree), build xanh; `npm test` 212 file / 5614 test, chạy thêm với `TZ` = UTC, America/Los_Angeles, Pacific/Kiritimati đều xanh.

**Tài liệu đã cập nhật:** `docs/07-workflow.md` (mục Hai tầng test), `docs/04-architecture.md` (mục test).

**Pull Request:** điền khi mở PR · merge commit: ghi vào sheet ở bước 7 lượt B (người dùng bấm Merge trên GitHub)

**Sheet nhiệm vụ:** dòng T98 sẽ chuyển `Xong` sau khi PR merge (bước 7 lượt B; kết quả nêu trong báo cáo)

**Việc để sau:**
- R3: mốc 2026 ở `dstProbes` (`calendar-window.test.ts`) có thể mất độ phủ DST nếu tzdata đổi luật.
- Ca nhảy 2 giờ `Antarctica/Troll` (từ T020).
- `eslint.config.mjs` chưa bỏ qua `.claude/worktrees/`.
