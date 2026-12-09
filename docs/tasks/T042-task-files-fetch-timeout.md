# T042 · Hạn chờ phía client cho GET danh sách file của công việc

| | |
|---|---|
| Nhánh | `fix/T042-task-files-fetch-timeout` |
| Tạo từ | `develop` @ `6eba4f3` |
| Trạng thái | done |
| Ngày tạo | 2026-12-09 |

Nguồn: sheet nhiệm vụ, dòng **T110** "Hạn chờ phía client cho GET /api/tasks/[id]/files (danh sách file đã gắn vào công việc)".

## 1. Docs – yêu cầu

**Mục tiêu:** `GET /api/tasks/[id]/files` (phần "Tài liệu liên kết" trong drawer công việc ở configured) có hạn chờ
phía client. Hiện `fetchTaskFiles` chỉ truyền `signal` của TanStack Query (huỷ khi unmount / đổi khoá), không có
hạn chờ: request treo thì phần Tài liệu liên kết kẹt ở khung chờ mãi, và sau gắn / bỏ gắn chỉ có
`TASK_FILES_REFRESH_WAIT_MS` (5 s) cứu việc mở khoá nút chứ không cứu danh sách.

**Phạm vi:**
- `src/features/tasks/task-files-api.ts`: `fetchTaskFiles` gộp `signal` của query với `AbortSignal.timeout`
  (`TASK_FILES_LOAD_TIMEOUT_MS = 10_000`; route chỉ đọc DB, không gọi Google — cùng lý do `DELETE` dùng 15 s nhưng
  GET còn được thử lại 1 lần nên lấy 10 s). Quá hạn → `ApiEnvelopeError` status 0, code `CREATE_DOC_TIMEOUT_CODE`
  (cùng lớp với POST / DELETE). Query bị huỷ (signal ngoài abort) → ném lại lỗi abort gốc, **không** đổi thành lỗi
  quá hạn.
- Dùng chung helper gộp signal: `eitherSignal` + `isTimeout` hiện nằm riêng trong `attach-doc-api.ts`
  (`isTimeout` còn chép ở `create-doc-api.ts`, `task-files-api.ts`). Đưa về một chỗ trong `src/components/layout/`
  và cho cả ba file dùng, không chép thêm bản thứ tư.
- `src/features/tasks/task-files-state.ts`: `op: "load"` quá hạn có câu riêng (vd. "Tải tài liệu liên kết quá lâu.
  Thử lại sau giây lát."); sửa comment "Tải danh sách không có hạn chờ phía client".
- Khối lỗi + nút "Thử lại" hiện có của `TaskFilesSection` dùng được cho ca quá hạn (không thêm UI mới).

**Ngoài phạm vi:**
- Hạn chờ thống nhất cho mọi request (dòng sheet T80) — chỉ dùng lại helper, không đổi hạn của route khác.
- Đổi `shouldRetryApiQuery` (status 0 vẫn thử lại 1 lần như lỗi mạng).
- Hạn chờ phía server của route GET.

**Tiêu chí nghiệm thu** (mỗi dòng kiểm tra được):
- [x] `fetchTaskFiles` với `fetch` không bao giờ trả về → reject `ApiEnvelopeError` status 0, code
      `CREATE_DOC_TIMEOUT_CODE` sau đúng `timeoutMs` (test với `timeoutMs` nhỏ / fake timer).
- [x] Signal của query abort trước hạn → reject bằng lỗi abort (không phải `ApiEnvelopeError` timeout); test đỏ nếu
      bỏ nhánh `!signal?.aborted`.
- [x] `fetchTaskFiles` vẫn truyền signal cho `fetch` mà abort khi signal của query abort (huỷ request thật).
- [x] `taskFileErrorMessage(timeoutError, { op: "load" })` trả câu quá hạn riêng; `attach` / `detach` giữ câu cũ.
- [x] `TaskFilesSection` với GET quá hạn hiện khối lỗi có nút "Thử lại" thay vì khung chờ mãi (test jsdom).
- [x] Chỉ còn **một** định nghĩa `isTimeout` / `eitherSignal` trong `src/`; test hiện có của `attach-doc-api`,
      `create-doc-api`, `task-files-api` vẫn xanh.
- [x] typecheck / lint / test / build xanh.

**Tài liệu bị ảnh hưởng:** 04 kiến trúc (dòng T033 về `task-files-api.ts`, chỗ đặt helper signal) · 06 API (dòng
`GET /api/tasks/[id]/files`: ghi hạn chờ client).

## 2. Kế hoạch từng phần

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P1 | File helper mới `abort-signal.ts` export `eitherSignal(a, b)` + `isTimeoutSignal(signal)` (chuyển từ `attach-doc-api.ts`); xoá 3 bản `isTimeout` riêng, cả ba file import helper | `src/components/layout/abort-signal.ts` (mới), `attach-doc-api.ts`, `create-doc-api.ts`, `src/features/tasks/task-files-api.ts` | `feature-builder` | `abort-signal.test.ts` (node): giữ lý do của signal abort trước; signal đã abort sẵn; không có `AbortSignal.any` (`vi.stubGlobal`) vẫn abort; `isTimeoutSignal` true khi `AbortSignal.timeout` hết hạn, false khi `abort()` thường / chưa abort. Đột biến: `eitherSignal` trả `a` → đỏ. Grep còn đúng 1 định nghĩa |
| P2 | `TASK_FILES_LOAD_TIMEOUT_MS = 10_000`; `fetchTaskFiles(taskId, signal?, { timeoutMs })` gộp signal theo mẫu `fetchPickerToken`; quá hạn → `ApiEnvelopeError(…, 0, CREATE_DOC_TIMEOUT_CODE)`, signal ngoài abort → ném lại lỗi gốc | `task-files-api.ts` (+ `.test.ts`) | `feature-builder` | hạn mặc định 10 s; fetch treo tới khi signal abort + `timeoutMs: 10` → status 0, đúng code; signal ngoài abort sẵn → lỗi abort, không phải timeout (đột biến: bỏ `!signal?.aborted` → đỏ); `init.signal` abort khi controller ngoài abort (đột biến: truyền signal timeout thay signal gộp → đỏ); `TypeError` giữ nguyên |
| P3 | Câu `loadTimeout` "Tải tài liệu liên kết quá lâu. Thử lại sau giây lát." cho `op: "load"`; sửa comment "Tải danh sách không có hạn chờ phía client" | `task-files-state.ts` (+ `.test.ts`) | `feature-builder` | load quá hạn → câu riêng; attach / detach quá hạn giữ câu cũ; load status 0 không code → câu chung. Đột biến: bỏ nhánh load → đỏ |
| P4 | Test giao diện: GET quá hạn → khối lỗi + nút "Thử lại", không kẹt khung chờ | `src/features/tasks/task-drawer.hook.test.tsx` (thêm ca) | `feature-builder` | spy `AbortSignal.timeout` trả signal đã abort lý do `TimeoutError`; GET giả treo tới khi `init.signal` abort; `findByRole("button", { name: "Thử lại" })` timeout ~3 s (có 1 lượt thử lại). Đột biến: bỏ phần gộp ở P2 → đỏ |
| P5 | Docs 04 (dòng T033, chỗ đặt helper) và 06 (dòng GET: hạn chờ client 10 s) | `docs/04-architecture.md`, `docs/06-api.md` | tự làm | — |

Thứ tự: P1 ∥ P3 (khác file) → P2 → P4 → P5.

Rủi ro / phụ thuộc:
- `shouldRetryApiQuery` thử lại status 0 một lần → thực tế ~21 s mới thấy lỗi (chấp nhận, ngoài phạm vi); test P4 cần `findBy` timeout > 1 s.
- `reason instanceof DOMException` có thể lệch realm trong jsdom → `isTimeoutSignal` nên so `reason.name === "TimeoutError"` (kèm kiểm là object).
- Không dùng `vi.useFakeTimers` với user-event; hẹn giờ của `AbortSignal.timeout` không bị fake → P2 dùng `timeoutMs` nhỏ, P4 dùng spy và chỉ render GET, gỡ bằng `vi.restoreAllMocks`.
- Fetch giả (`vi.stubGlobal("fetch", …)`) phải tự reject khi `init.signal` abort, nếu không ca treo làm treo cả test.
- Nhánh dự phòng không có `AbortSignal.any`: nhớ `vi.unstubAllGlobals`.

Duyệt kế hoạch: ☑ người dùng đã duyệt (2026-12-09)

## 3. Thực hiện + kiểm thử

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P1 | `3b44e11` | `abort-signal.test.ts` 13 ca (eitherSignal có / không `AbortSignal.any`, isTimeoutSignal kể cả reason khác realm). Đột biến: `eitherSignal` trả `a` → 4 đỏ; `isTimeoutSignal` trả `signal.aborted` → 2 đỏ | ✅ | ✅ | ✅ 4440 | ✅ |
| P2 | `6baf6ea` | `task-files-api.test.ts` +5 ca (hạn mặc định 10 s; fetch treo → status 0 + mã timeout; signal ngoài đã huỷ → lỗi abort gốc; `init.signal` huỷ theo controller ngoài; `TypeError` giữ nguyên); ca cũ kiểm `init.signal` đổi từ `toBe(signal)` sang `toBeInstanceOf(AbortSignal)`. Đột biến: bỏ `!signal?.aborted` → 1 đỏ; truyền signal timeout thay signal gộp → 1 đỏ | ✅ | ✅ | ✅ 4445 | ✅ |
| P3 | `f7f6890` | `task-files-state.test.ts` +3 ca (load quá hạn → câu riêng; attach / detach giữ câu cũ; load status 0 không code → câu chung). Đột biến: bỏ nhánh load → 2 đỏ | ✅ | ✅ | ✅ 4440 | ✅ |
| P4 | `fb27781` | `task-drawer.hook.test.tsx` +1 ca: spy `AbortSignal.timeout` chỉ với `TASK_FILES_LOAD_TIMEOUT_MS`, GET file treo → khối lỗi có câu quá hạn + nút Thử lại, hết khung chờ, GET gọi 2 lần (1 lượt thử lại); ~1,4 s. Đột biến: `fetchTaskFiles` truyền thẳng signal ngoài → đỏ (không thấy Thử lại) | ✅ | ✅ | ✅ 4446 | ✅ |
| P5 | `2e1aad6` | — (docs 04 dòng T033, docs 06 dòng GET `/api/tasks/[id]/files`) | ✅ | ✅ | ✅ 4446 | ✅ |

## 4. Review code

Reviewer đã chạy: `layer-reviewer` (không có phát hiện), `typescript-reviewer`. Không chạy `security-reviewer`: diff chỉ ở client, không đụng auth, token, `src/app/api`, Prisma hay input người dùng.

| # | Mức | File:dòng | Vấn đề | Reviewer |
|---|---|---|---|---|
| R1 | MEDIUM | `src/features/tasks/task-drawer.hook.test.tsx:449,475` | `vi.restoreAllMocks()` trong `finally` gỡ mọi spy, không chỉ spy `AbortSignal.timeout` của ca này | typescript-reviewer |
| R2 | LOW | `src/features/tasks/task-drawer.hook.test.tsx:466` | `findBy` timeout 3 s dựa vào độ trễ retry ~1 s; máy CI chậm có thể chập chờn | typescript-reviewer |
| R3 | LOW | `src/components/layout/abort-signal.test.ts:15` | `stubNoAbortSignalAny` dùng `Object.create(AbortSignal)`: không gọi được như hàm, `instanceof AbortSignal` sai trong các ca dùng stub | typescript-reviewer |
| R4 | LOW | `src/features/tasks/task-files-api.test.ts:154-172` | ca "signal ngoài đã huỷ" dựa vào thứ tự hai timer thật (1 ms trước 20 ms) | typescript-reviewer |
| R5 | LOW | `src/components/layout/abort-signal.ts:11-13` | nhánh dự phòng giữ listener trên hai signal tới khi GC khi không signal nào abort (`AbortSignal.any` native dùng tham chiếu yếu) | typescript-reviewer |
| R6 | LOW | `src/features/tasks/task-files-api.test.ts:39-45` | `stubHangingFetch` không xử lý `init.signal` đã abort sẵn → treo mãi | typescript-reviewer |

## 5. Fix bug

| Phát hiện | Xử lý | Commit |
|---|---|---|
| R1 | đã sửa: giữ `timeoutSpy`, gỡ bằng `timeoutSpy.mockRestore()` | `6c12117` |
| R2 | đã sửa: `findBy` 5000 ms, ca có hạn riêng 10 s (mặc định vitest 5 s sẽ cắt trước) | `6c12117` |
| R3 | đã sửa: JSDoc cảnh báo cho `stubNoAbortSignalAny` (giữ cách stub) | `6c12117` |
| R4 | đã sửa: spy `AbortSignal.timeout` trả signal đã hết hạn, không dựa vào thứ tự timer thật. Đột biến bỏ `!signal?.aborted` → đỏ | `6c12117` |
| R5 | bỏ qua: helper chỉ dùng với signal ngắn hạn của từng request; môi trường đích có `AbortSignal.any` | — |
| R6 | đã sửa: `stubHangingFetch` reject ngay khi signal đã abort, listener `{ once: true }` | `6c12117` |

Kết quả 4 lệnh sau khi sửa: typecheck ✅ · lint ✅ · test ✅ 4446 · build ✅

## 6. Review lại

Vòng 1 (`git diff 6065494..HEAD`, chỉ 3 file test + docs/tasks): `layer-reviewer` sạch; `typescript-reviewer` sạch, xác nhận R1–R4, R6 sửa đúng, đồng ý bỏ qua R5. Một LOW ghi nhận không sửa: khi `findBy` thất bại thì `fetch` stub nằm lại tới hết ca, đã được `unstubGlobals: true` dọn. Không còn CRITICAL / HIGH → `7-final`.

## 7. Final

**Tóm tắt:** `fetchTaskFiles` (`GET /api/tasks/[id]/files`) có hạn chờ phía client `TASK_FILES_LOAD_TIMEOUT_MS = 10_000`, gộp với signal của TanStack Query. Quá hạn → `ApiEnvelopeError` status 0 + `CREATE_DOC_TIMEOUT_CODE`, query thử lại 1 lần rồi phần Tài liệu liên kết hiện khối lỗi "Tải tài liệu liên kết quá lâu. Thử lại sau giây lát." + nút Thử lại thay vì kẹt khung chờ. Query bị huỷ giữ lỗi abort gốc. Helper `eitherSignal` / `isTimeoutSignal` dồn về `src/components/layout/abort-signal.ts` (bỏ 3 bản `isTimeout` chép; so `reason.name` thay vì `instanceof DOMException`).

**Tiêu chí nghiệm thu:** đạt cả 7 (mục 1). Test: `abort-signal.test.ts` 13 ca, `task-files-api.test.ts` +5, `task-files-state.test.ts` +3, `task-drawer.hook.test.tsx` +1; mỗi phần có đột biến làm test đỏ. Lần cuối: typecheck / lint / test (4446) / build xanh.

**Tài liệu đã cập nhật:** 04 (dòng T033 về `task-files-api.ts` + `abort-signal.ts`), 06 (dòng `GET /api/tasks/[id]/files`), `docs/tasks/README.md`.

**Merge vào develop:** commit `e0cf745`, 2026-12-09

**Sheet nhiệm vụ:** dòng T110 sẽ chuyển `Xong` sau merge (bước 7, mục 8; kết quả nêu trong báo cáo)

**Việc để sau:** (đã làm ở mục 8)
- ~~Hết hạn thì query thử lại 1 lần nên khoảng 21 s mới thấy khối lỗi~~ → P6.
- ~~R5 (LOW): nhánh dự phòng của `eitherSignal` giữ listener tới khi GC~~ → P7.

## 8. Mở lại: làm nốt việc để sau

Người dùng yêu cầu (2026-12-09) làm luôn hai mục "Việc để sau" của mục 7 trong nhiệm vụ này. Lần merge đầu `e0cf745` giữ nguyên; phần này đi trên nhánh `fix/T042-task-files-fetch-timeout` tạo lại từ `develop` @ `7ff1201`, xong thì merge lần hai. Người dùng yêu cầu làm ngay nên không có cổng duyệt kế hoạch riêng.

**Mục tiêu:**
1. Quá hạn khi tải danh sách file **không** thử lại: khối lỗi hiện sau ~10 s thay vì ~21 s. Lỗi mạng và 5xx vẫn thử lại 1 lần như cũ.
2. Nhánh dự phòng (không có `AbortSignal.any`) gỡ listener trên hai signal nguồn ngay khi request xong, không đợi GC.

**Tiêu chí nghiệm thu:**
- [x] `taskFilesQueryOptions(id).retry` trả `false` cho `ApiEnvelopeError` status 0 + `CREATE_DOC_TIMEOUT_CODE`, giữ kết quả của `shouldRetryApiQuery` cho các lỗi khác (TypeError, 500, 401).
- [x] Test drawer: GET treo → GET chỉ gọi **1** lần trước khi hiện khối lỗi + Thử lại.
- [x] `withEitherSignal(a, b, run)` thay `eitherSignal`: ở nhánh dự phòng, sau khi `run` xong (thành công hoặc lỗi) hai signal nguồn không còn listener (abort chúng sau đó không chạm signal gộp); lý do abort giữ như cũ. `fetchPickerToken` và `fetchTaskFiles` dùng hàm mới, test cũ của hai hàm vẫn xanh.
- [x] Docs 04 / 06 không còn ghi "quá hạn thử lại 1 lần".
- [x] typecheck / lint / test / build xanh.

**Kế hoạch:**

| Phần | Việc | File | Agent | Test cần viết |
|---|---|---|---|---|
| P6 | `retry` riêng cho query file: không thử lại khi quá hạn phía client, còn lại theo `shouldRetryApiQuery` | `src/features/tasks/task-files-query.ts` (+ `.test.ts`), `task-drawer.hook.test.tsx` | `feature-builder` | retry false cho timeout, đúng như `shouldRetryApiQuery` cho TypeError / 500 / 401; drawer: GET gọi 1 lần. Đột biến: dùng lại `shouldRetryApiQuery` → đỏ |
| P7 | `withEitherSignal` trong `abort-signal.ts` (dự phòng: listener gắn với một controller dọn dẹp, `finally` abort controller đó); đổi hai nơi gọi | `src/components/layout/abort-signal.ts` (+ `.test.ts`), `attach-doc-api.ts`, `src/features/tasks/task-files-api.ts` | `feature-builder` | nhánh dự phòng: sau `run` xong, abort signal nguồn không làm signal gộp abort (cả khi `run` reject); các ca cũ của `eitherSignal` chuyển sang hàm mới. Đột biến: bỏ `finally` dọn dẹp → đỏ |
| P8 | Docs 04 / 06 | `docs/04-architecture.md`, `docs/06-api.md` | tự làm | — |

P6 ∥ P7 (khác file).

| Phần | Commit | Test thêm | typecheck | lint | test | build |
|---|---|---|---|---|---|---|
| P6 | `ecd1611` | `task-files-query.test.ts`: `shouldRetryTaskFilesQuery` — quá hạn → false; TypeError / status 0 không code / 500 / 401 bằng `shouldRetryApiQuery` ở lần 0 và 1; giá trị tuyệt đối 500 / 401. Drawer: GET gọi 1 lần, `findBy` 3 s, bỏ hạn riêng của ca. Đột biến: nhánh quá hạn trả `shouldRetryApiQuery` → 2 đỏ; `retry: shouldRetryApiQuery` → 2 đỏ | ✅ | ✅ | ✅ 4458 | ✅ |
| P7 | `d1d46e4` | `abort-signal.test.ts` 19 ca: 4 ca cũ chuyển sang `withEitherSignal` (hai nhánh), + trả đúng giá trị / ném lại lỗi của `run` (hai nhánh), + nhánh dự phòng: sau `run` resolve / reject, abort signal nguồn không chạm signal gộp. Đột biến: bỏ `cleanup.abort()` → 2 đỏ | ✅ | ✅ | ✅ 4458 | ✅ |
| P8 | `27ce075` | — | ✅ | ✅ | ✅ 4458 | ✅ |

**Review (`git diff 7ff1201..HEAD`):** `layer-reviewer` sạch; `typescript-reviewer` approve, không CRITICAL / HIGH / MEDIUM.

| # | Mức | File | Vấn đề | Xử lý |
|---|---|---|---|---|
| R7 | LOW | `docs/tasks/T042-task-files-fetch-timeout.md` | mục 1–7 còn nhắc `eitherSignal` | bỏ qua: mục 1–7 là ghi nhận lần làm đầu, giữ tên lúc đó; mục 8 ghi rõ đã đổi sang `withEitherSignal` |
| R8 | LOW | `src/features/tasks/task-files-api.test.ts` | chưa có ca `fetchTaskFiles` truyền signal ngoài rồi quá hạn giữa chừng (đi qua `withEitherSignal` thật) | bỏ qua: đường này đã có ca ở `attach-doc-api.test.ts:154` (`fetchPickerToken(controller.signal, { timeoutMs: 5 })`, cùng helper, cùng điều kiện catch); `withEitherSignal` có test riêng cho cả hai nhánh |

Không có phát hiện cần sửa → bỏ bước 5–6 của lần mở lại.

**Final lần mở lại:** typecheck / lint / test (4458) / build xanh sau P8 (chỉ docs đổi sau đó). Đạt 5/5 tiêu chí ở trên. Tài liệu đã cập nhật: 04, 06, `docs/tasks/README.md`. Hai mục "Việc để sau" của mục 7 đã xong; không còn việc để sau.

**Merge lần hai vào develop:** commit `<hash2>`, 2026-12-09
