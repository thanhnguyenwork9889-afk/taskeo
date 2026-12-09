# T037 · Làm mới danh sách file của Ctrl+K ngay sau khi tạo / gắn / bỏ gắn tài liệu

| | |
|---|---|
| Nhánh | `fix/T037-refresh-files-after-create` |
| Tạo từ | `develop` @ `7a72fb7` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T87** "Làm mới danh sách file ngay sau khi tạo / gắn tài liệu (hộp thoại Ctrl+K đang trễ tới 60 s)".

## 1. Docs – yêu cầu

**Bối cảnh:** T023 cho hộp thoại tìm kiếm Ctrl+K khoá query riêng `SEARCH_FILES_QUERY_KEY = ["search","files"]` (không chia cache với `["drive-files", …]`, xem T023 · R1). Ba chỗ ghi làm đổi danh sách file Drive chỉ invalidate tiền tố `DRIVE_FILES_QUERY_KEY`:

- `src/components/layout/use-create-doc-submit.ts` — tạo Doc / Sheet / Slide (`POST /api/files`);
- `src/components/layout/use-attach-doc.ts` — gắn file bằng Google Picker (`POST /api/files/attach`);
- `src/features/docs/use-unlink-drive-file.ts` — bỏ gắn lối tắt (`DELETE /api/files/[id]`, T035).

Vì vậy danh sách Tài liệu của Ctrl+K giữ bản cũ tới khi hết `staleTime` 60 s.

**Mục tiêu:** sau mỗi lần tạo / gắn / bỏ gắn tài liệu thành công, mọi danh sách file Drive — kể cả của hộp thoại Ctrl+K — được invalidate ngay, mà vẫn giữ khoá riêng của T023 (không chia cache).

**Phạm vi:**
- Một nguồn duy nhất liệt kê các khoá danh sách file Drive cần làm mới (`DRIVE_FILES_QUERY_KEY` + `SEARCH_FILES_QUERY_KEY`), và một hàm làm mới dùng chung cho ba chỗ ghi ở trên.
- Ba chỗ ghi chuyển sang dùng hàm đó; giữ nguyên thời điểm gọi hiện tại (tạo: sau khi thành công; gắn: sau khi tạo lối tắt; bỏ gắn: thành công hoặc lỗi thuộc `unlinkErrorRefreshesList`, vẫn `await` để nút giữ khoá tới khi refetch xong).
- Sửa comment trong `search-query.ts`, `query-keys.ts` và docs 04 / 06 đang ghi "trễ tối đa 60 s".

**Ngoài phạm vi:**
- Gộp cache / options của hộp thoại với `["drive-files"]` (T023 đã thử và hoàn nguyên).
- Đổi `SEARCH_STALE_TIME_MS` hay `staleTime` của các nguồn khác.
- Gắn / bỏ gắn file vào công việc (`/api/tasks/[id]/files`, T033): không tạo lối tắt, không đổi danh sách `/api/files`.
- Đổi tên file trên Drive (T85), phân trang (T86).

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] Tạo tài liệu thành công → query `["search","files"]` trong cache bị invalidate (cùng lượt với `["drive-files", …]`); tạo thất bại → không invalidate gì.
- [x] Gắn file bằng Picker thành công → `["search","files"]` và `["drive-files", …]` bị invalidate, kể cả khi hộp thoại đã bị gỡ.
- [x] Bỏ gắn thành công, hoặc lỗi thuộc `unlinkErrorRefreshesList` → `["search","files"]` cũng bị invalidate; mutation chỉ hết `pending` sau khi các lượt làm mới xong.
- [x] Ba thao tác trên **không** invalidate `["search","tasks" | "spaces" | "projects"]`.
- [x] Khoá riêng của T023 giữ nguyên: test chốt "bốn khoá search khác `hashKey` và không là tiền tố của khoá drive-files" vẫn xanh.
- [x] Mỗi tiêu chí trên có test đỏ được (tạm phá chỗ sửa → đúng ca đó đỏ), ghi ở mục 3.
- [x] Comment code và docs 04 / 06 không còn ghi danh sách Ctrl+K trễ tới 60 s sau tạo / gắn.
- [x] typecheck, lint, test, build xanh.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc (mục `query-keys.ts`), 06 API (đoạn hộp thoại Ctrl+K).

## 2. Kế hoạch từng phần

(Agent `planner` không có trong repo này; kế hoạch do Claude lập.)

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | Thêm `driveFileListKeys()` vào `query-keys.ts` (trả mảng mới `[DRIVE_FILES_QUERY_KEY, SEARCH_FILES_QUERY_KEY]`) và `invalidateDriveFileLists(queryClient)` trong file mới `components/layout/invalidate-drive-files.ts` (`Promise.all` các `invalidateQueries`, trả promise). Sửa comment `query-keys.ts`, `search-query.ts` | `src/components/layout/query-keys.ts`, `src/components/layout/invalidate-drive-files.ts` (mới), `src/components/layout/search-query.ts` | `feature-builder` | `query-keys.test.ts`: danh sách gồm đúng hai khoá, là mảng mới mỗi lần, khớp tiền tố `driveFilesQueryKey({limit:100})` và `SEARCH_FILES_QUERY_KEY` nhưng không khớp ba khoá search còn lại. `invalidate-drive-files.test.ts` (QueryClient thật): seed 5 query (`drive-files`, 4 khoá search) → chỉ `drive-files` + `search/files` có `isInvalidated`; promise chỉ resolve sau khi các invalidate xong |
| P2 | Ba chỗ ghi dùng `invalidateDriveFileLists`; bỏ import `DRIVE_FILES_QUERY_KEY` ở đó nếu không còn dùng. Cập nhật docs 04 / 06 | `use-create-doc-submit.ts`, `use-attach-doc.ts`, `features/docs/use-unlink-drive-file.ts`, `docs/04-architecture.md`, `docs/06-api.md` | `feature-builder` | `use-attach-doc.hook.test.tsx`: thêm khẳng định `["search","files"]` bị invalidate sau khi gắn. Test hook mới cho `use-create-doc-submit` (thành công → hai khoá invalidate; thất bại → không) và `use-unlink-drive-file` (thành công / lỗi làm mới → có `search/files`; `pending` giữ tới khi refetch xong), đặt tên `*.hook.test.tsx` |

Rủi ro / phụ thuộc:
- `use-unlink-drive-file` phải `await` cả hai lượt làm mới; dùng `Promise.all` để nút không mở khoá sớm.
- Hộp thoại Ctrl+K đóng → query `search/files` không có observer, invalidate chỉ đánh dấu stale, lần mở sau tải lại: đúng ý. Đang mở → refetch ngay.
- Demo: các query không tồn tại trong cache, invalidate là no-op; không thêm request.

Duyệt kế hoạch: ☐ chờ · ☑ người dùng đã duyệt (2026-12-09) · ☐ bỏ qua (`--yes`)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `a675f7f` | `query-keys.test.ts` +4 ca `driveFileListKeys` (cập nhật ca chốt export); `invalidate-drive-files.test.ts` (QueryClient thật: đúng 3 query bị invalidate, 3 khoá search khác giữ nguyên; promise chờ mọi invalidate). Đột biến: bỏ `SEARCH_FILES` khỏi danh sách → 5 ca đỏ; bỏ `Promise.all` (fire-and-forget) → đúng ca promise đỏ | ✅ | ✅ | ✅ 4274 | ✅ |
| P2 | `fb96a05` | `use-attach-doc.hook.test.tsx` (thành công + unmount: 2 khoá danh sách invalidate, 3 khoá search khác không); mới `use-create-doc-submit.hook.test.tsx` (2 ca: thành công / lỗi 401 không invalidate); mới `use-unlink-drive-file.hook.test.tsx` (5 ca: thành công, 404 làm mới, 401 không, `pendingIds` giữ tới khi invalidate `search/files` xong ×2); helper `src/test/drive-file-list-cache.ts`. Đột biến: create chỉ drive-files → 1 ca đỏ; attach chỉ drive-files → 2 đỏ; unlink chỉ drive-files → 4 đỏ (401 xanh, đúng); unlink `void` thay `await` → đúng 2 ca pending đỏ; create invalidate cả nhánh lỗi → ca 401 đỏ | ✅ | ✅ | ✅ 4281 | ✅ |

## 4. Review code

Reviewer đã chạy: `layer-reviewer`, typescript-review (agent `typescript-reviewer` không có trong repo nên dùng `general-purpose` với vai đó). Không chạy `security-reviewer`: diff không đụng auth, token, Google, API route, Prisma hay input người dùng (chỉ cache TanStack phía client). Không có CRITICAL / HIGH.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/components/layout/invalidate-drive-files.test.ts:47-60`, `src/features/docs/use-unlink-drive-file.hook.test.tsx:68-70` | Ca "chờ **mọi** lượt invalidate" trả **cùng một** deferred cho cả hai khoá; ca pending của unlink chỉ chặn lượt search. Bản chỉ chờ một khoá (`Promise.race`, hoặc `await` một lượt rồi `void` lượt kia) vẫn xanh → tiêu chí "hết pending sau khi **các** lượt làm mới xong" chưa có test đỏ được cho từng khoá | typescript |
| R2 | LOW | `invalidate-drive-files.test.ts:54` | `toHaveBeenCalledTimes(2)` đo đồng bộ nên chốt cách cài song song (bản `for…await` tuần tự sẽ đỏ) | typescript |
| R3 | LOW | `use-unlink-drive-file.hook.test.tsx:70` | So `queryKey[0] === "search"` khớp mọi khoá search, không riêng `search/files` | typescript |
| R4 | LOW | `use-unlink-drive-file.hook.test.tsx:77` | Dùng timer thật 20 ms để "chờ thêm một vòng" | typescript |
| R5 | LOW | `src/components/layout/use-create-doc-submit.hook.test.tsx:56-67` | Ca lỗi 401: `invalidateQueries` bị mock thay hẳn nên khẳng định `isInvalidated === false` luôn đúng; `vi.fn()` bọc trong `spyOn` thừa | typescript |
| R6 | LOW | `use-create-doc-submit.hook.test.tsx:34` | `vi.spyOn(window, "open")` không được restore (config jsdom không có `restoreMocks`) | typescript |
| R7 | LOW | `invalidate-drive-files.test.ts:26` | `isSettled` không có nhánh reject → reject thành unhandled rejection thay vì khẳng định rõ | typescript |
| R8 | LOW | `src/components/layout/use-create-doc-submit.ts:8-9` | Thứ tự import lệch chữ cái; tên file `invalidate-drive-files` hơi lệch tên hàm | typescript |
| R9 | LOW | `use-unlink-drive-file.hook.test.tsx:10-12` | Đường lỗi dùng 404 trong khi docs/07 chỉ cho 401/403 (có ghi lý do: mutation không retry; docs/07 chưa ghi ngoại lệ) | layer |
| R10 | LOW | `src/test/drive-file-list-cache.ts:14` | `DRIVE_LIST_KEYS` liệt kê tay thay vì gọi `driveFileListKeys()` — chủ ý để test đỏ được khi hàm nguồn sai; reviewer đề nghị giữ, thêm comment | layer |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: `invalidate-drive-files.test.ts` mỗi khoá một cổng riêng (nhận theo `hashKey`), `it.each` hai thứ tự thả — thả một cổng thì chưa settle; ca pending của unlink `it.each` 3 biến thể chặn từng khoá (thành công × drive-files / search-files, 404 × search-files). Đột biến: `Promise.race` → đỏ cả hai file; chờ drive-files + `void` search → đỏ đúng biến thể chặn search; ngược lại → đỏ đúng biến thể chặn drive-files; bản tuần tự `for…await` hợp lệ → xanh | `7b26f56` |
| R2 | đã sửa: `toHaveBeenCalledTimes(2)` đo sau khi thả hết cổng | `7b26f56` |
| R3 | đã sửa: so khoá bằng `hashKey` | `7b26f56` |
| R4 | đã sửa: bỏ timer 20 ms, chờ cờ `blockedReached` rồi xả 5 lượt `act` | `7b26f56` |
| R5 | đã sửa: spy không mock, khẳng định không được gọi + không khoá nào invalidate | `7b26f56` |
| R6 | đã sửa: `afterEach(vi.restoreAllMocks)` | `7b26f56` |
| R7 | đã sửa: `isSettled` dùng `then(mark, mark)` | `7b26f56` |
| R8 | đã sửa thứ tự import; giữ tên file (đổi tên không đáng) | `7b26f56` |
| R9 | để sau: thêm ngoại lệ "404 được cho mutation (không retry)" vào docs/07 — ngoài phạm vi | — |
| R10 | đã sửa: thêm comment giải thích liệt kê tay là chủ ý | `7b26f56` |
| R11 (vòng review lại) | đã sửa: thay 5 lượt xả microtask bằng một nhịp macrotask `setTimeout(0)` (notifyManager của TanStack báo `useMutationState` qua `setTimeout(0)`), comment nói đúng cơ chế. Đột biến `await refresh()` → `void refresh()` → đúng 3 ca pending đỏ; hoàn nguyên → 6/6 xanh | `dccf653` |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 4283 · build ✅

## 6. Review lại

Vòng 1 (`git diff 96fb030..HEAD`, cùng hai reviewer của bước 4): không có CRITICAL / HIGH. R1 được xác nhận đã có test đỏ được cho từng khoá ở cả hai file (suy luận đột biến `Promise.race` / chỉ chờ một khoá; bản tuần tự hợp lệ vẫn xanh).

| # | Mức | File | Vấn đề | Xử lý |
|---|---|---|---|---|
| R11 | MEDIUM | `use-unlink-drive-file.hook.test.tsx:84-86` | Vòng xả `act` chỉ chạy microtask, còn TanStack báo thay đổi qua `setTimeout(0)`; ca bắt được đột biến là nhờ nhịp 50 ms ngầm của `waitFor`, không như comment tả | đã sửa `dccf653` |
| R12 | LOW | `use-unlink-drive-file.hook.test.tsx:64-68` | Nhánh 404 chỉ chặn search/files (onSuccess / onError dùng chung `refresh()` nên không có rủi ro thật) | để sau |
| R13 | LOW | `invalidate-drive-files.test.ts:51` | `releases.get(hash)?.()` bỏ qua im lặng khi truyền nhầm hash | để sau |
| R14 | LOW | `docs/07-workflow.md` | R9 cần một mục để sau để khỏi quên | ghi ở mục 7 · Việc để sau |

Kết luận: sạch (không CRITICAL / HIGH) sau 1 vòng.

## 7. Final

**Tóm tắt:** Nguyên nhân: hộp thoại Ctrl+K có khoá riêng `["search","files"]` (T023 · R1) nằm ngoài tiền tố `["drive-files"]`, mà tạo / gắn / bỏ gắn tài liệu chỉ invalidate tiền tố đó → danh sách Ctrl+K chờ hết `staleTime` 60 s. Sửa: `driveFileListKeys()` (`query-keys.ts`) là nguồn duy nhất liệt kê hai khoá, `invalidateDriveFileLists(queryClient)` (`invalidate-drive-files.ts`, `Promise.all`) dùng ở cả ba chỗ ghi (`use-create-doc-submit.ts`, `use-attach-doc.ts`, `features/docs/use-unlink-drive-file.ts`); giữ nguyên thời điểm gọi, bỏ gắn vẫn giữ khoá nút tới khi **cả hai** lượt làm mới xong. Không chia cache, không đổi `staleTime`. Demo không thêm request (invalidate query không có trong cache là no-op).

**Tiêu chí nghiệm thu:** 8/8 đạt (đánh dấu ở mục 1). Mọi tiêu chí có test tự động, mỗi chỗ sửa có đột biến làm đúng ca đó đỏ (mục 3, 5). Chưa kiểm tay ở configured với tài khoản thật.

**Tài liệu đã cập nhật:** 04 (mục `query-keys.ts` + `use-unlink-drive-file.ts`), 06 (đoạn hộp thoại Ctrl+K), `docs/tasks/README.md`. Không đổi route, biến môi trường, scope Google hay DB.

**Merge vào develop:** commit `2132088`, 2026-12-09

**Sheet nhiệm vụ:** dòng T87 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:**
- Kiểm tay ở configured: tạo / gắn / bỏ gắn rồi mở Ctrl+K thấy ngay thay đổi.
- R9 / R14: ghi ngoại lệ "404 được dùng cho đường lỗi của mutation (không retry)" vào docs/07.
- R12: thêm biến thể 404 chặn `drive-files` trong test pending của unlink.
- R13: `release` trong `invalidate-drive-files.test.ts` ném lỗi khi hash lạ.
