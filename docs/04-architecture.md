# 04 · Kiến trúc và cấu trúc thư mục

Code ứng dụng nằm trong `src/`, file cấu hình nằm ở gốc. Thư mục trong `src/` xếp theo **lớp**, từ thấp lên cao:

```
src/
├── config/            1. Tên app, môi trường, biến môi trường, chế độ chạy
│   ├── app.ts            APP_NAME ("Taskeo"), môi trường development / production
│   ├── auth-cookies.ts   Tên cookie phiên Auth.js (một nguồn cho proxy.ts và server/auth), khoá với mặc định Auth.js bằng test
│   └── env.ts            Chế độ chạy demo / configured / misconfigured (demo chỉ ở development)
├── server/            2. Chỉ chạy trên server ("server-only")
│   ├── db.ts             Prisma client
│   ├── crypto.ts         Mã hoá token Google (AES-256-GCM)
│   ├── http.ts           Phản hồi API dạng { data, error }, đọc JSON, lỗi 400/401/503/500, isValidRouteId (1–64 ký tự, không NUL), duplicateQueryKeyMessage
│   ├── spaces.ts         Truy vấn không gian, luôn lọc theo userId
│   ├── projects.ts       Truy vấn dự án: lọc userId, kiểm không gian thuộc user, trùng tên không phân biệt hoa thường; tạo dự án + activity project_created trong một transaction
│   ├── tasks.ts          Truy vấn công việc: lọc userId, kiểm dự án / không gian trong body thuộc user, spaceId theo dự án, completedAt; ghi activity task_created / task_done trong cùng transaction; `taskSelect` đọc kèm `files` (driveFileId theo thứ tự gắn) cho linkedFileIds (T028)
│   ├── activities.ts     Đọc nhật ký hoạt động của user, mới nhất trước
│   ├── task-files.ts     File Drive gắn vào công việc (T028): listTaskFiles / attachTaskFile (kiểm công việc thuộc user + trần 50 file **trước** khi gọi Google, quy id qua resolveDriveTarget, lưu id file đích, P2002 → already_attached) / detachTaskFile (deleteMany qua task.userId); import động server/google/drive-target
│   ├── drive-files.ts    listFiles: file Drive trong thư mục không gian / dự án của user (lọc userId, chia khối parents, lọc trong bộ nhớ cho Tài liệu gần đây) · createFile: tạo Doc/Sheet/Slide trong thư mục dự án / không gian, tạo bù thư mục khi còn null · attachFile: gắn file Drive có sẵn bằng lối tắt trong thư mục đó (T018)
│   ├── drive-folder-sync.ts  ensureSpaceFolderId / ensureProjectFolderId: tạo bù thư mục Drive (provision → ghi có điều kiện → đọc lại), saveDriveFolderId + log an toàn dùng chung với projects.ts
│   ├── auth/
│   │   ├── auth.ts       Cấu hình Auth.js
│   │   ├── google-tokens.ts  Tham số đăng nhập Google (offline, consent) + tham số xin thêm scope · mã hoá token trước linkAccount · dữ liệu cập nhật token khi đăng nhập lại (hàm thuần, có test)
│   │   ├── session.ts    getViewer(): người dùng hiện tại + driveConnected / calendarConnected (một truy vấn Account qua getGoogleConnections; configured: chờ connection() trước auth(), không chạy lúc prerender) · getApiUserId(): userId cho API route
│   │   ├── redirect-path.ts  toSafeRedirectPath: chỉ nhận đường dẫn nội bộ làm đích chuyển hướng · withQueryParam
│   │   ├── account-link.ts  shouldBlockAccountLink: hàm thuần, một user chỉ một tài khoản Google
│   │   ├── account-link-data.ts  guardSignIn (callback signIn): đọc phiên từ cookie + bảng Session, một truy vấn Account, chặn → /?drive=wrong-account
│   │   ├── session-callback.ts  Dựng phiên trả cho client (chỉ id, name, email, image)
│   │   └── actions.ts    Server action đăng nhập (tuỳ chọn kèm Drive) / đăng xuất / connectGoogleDrive / connectGoogleCalendar / disconnectGoogleDrive (thu hồi mọi quyền Google, chỉ hiện khi đã cấp drive.file)
│   └── google/
│       ├── client.ts     OAuth client theo user (timeout refresh; listener "tokens" không ghi lại sau khi ngắt kết nối; interceptor — T026: 400 invalid_grant → xoá token trong Account một lần (chạy nền, chỉ khi refresh_token vẫn là bản đã đọc); 401 từ request API → bỏ expiry_date để thư viện refresh + gọi lại đúng một lần; 403 không refresh, không dùng forceRefreshOnFailure vì cờ đó refresh cả 403)
│       ├── granted-scopes.ts  Scope user đã cấp (Account.scope): hasGoogleScope, requireGoogleScope, GoogleScopeMissingError · getGoogleConnections (hai cờ Drive / Calendar trong một truy vấn) · GOOGLE_ACCOUNT_ORDER (thứ tự chọn Account google, dùng chung với client.ts)
│       ├── drive-folders.ts  Drive cấp thấp: ensureRootFolder (thư mục gốc "Taskeo" tìm qua appProperties), createFolder, DriveFilesClient (chỉ import type googleapis)
│       ├── drive-provision.ts  provisionSpaceFolder / provisionProjectFolder: best-effort, hạn tổng 10 s, không bao giờ ném, chỉ import động client + googleapis khi đã có drive.file
│       ├── drive-shortcuts.ts  attachDriveShortcut: đọc file đích, kiểm đã gắn, tạo lối tắt Drive (appProperties taskeoTargetKind); hạn 10 s, không ném (T018)
│       ├── drive-target.ts  checkTarget (tách từ drive-shortcuts.ts ở T028, dùng chung): đọc file đích, 404 / 403 quyền → invalid_target, 403 rate limit → lỗi · resolveDriveTarget: kiểm drive.file trước khi nạp googleapis, id lối tắt → id file đích (hai files.get trong một hạn 10 s), log an toàn kèm step get / target, không ném (T028)
│       ├── picker-token.ts  getPickerAccessToken: access token cho Google Picker trên trình duyệt, kiểm drive.file trước, không log token (T018)
│       ├── drive-storage.ts  getDriveStorageQuota: Drive `about.get` (`fields=storageQuota`), cùng khuôn kiểm scope / hạn 10 s / log an toàn như drive-files.ts
│       ├── calendar-events.ts getTodayCalendarEvents (một ngày, maxResults 20) và getCalendarEventsInRange (một khoảng bất kỳ, maxResults 250, T021) — cùng đi qua readCalendarEvents: Calendar `events.list` lịch `primary` (singleEvents + orderBy=startTime), kiểm scope `calendar.readonly` trước khi nạp googleapis, hạn 10 s, log an toàn, không bao giờ ném; chỉ trang đầu (lịch quá dày mất các ngày cuối cửa sổ); chỉ `import type` từ googleapis
│       ├── drive-files.ts  listDriveFiles: files.list song song theo từng q · createDriveFile: files.create file Google trống trong một thư mục; cả hai kiểm scope trước, hạn tổng 10 s, log an toàn
│       ├── deadline.ts   runWithDeadline: hạn tổng + AbortController, bỏ kết quả muộn (dùng chung cho drive-provision / drive-files)
│       ├── drive-query.ts  Thoát chuỗi q của Drive, rootFolderQuery, DRIVE_FOLDER_MIME
│       ├── drive-errors.ts  classifyDriveError / driveErrorLogFields: phân loại lỗi Drive / Calendar, chỉ đọc name / code / status (với 400 thêm đúng chuỗi response.data.error); kind revoked (invalid_grant, T026) được coi như not_connected ở mọi nơi gọi isSilentDriveError; kind decrypt_failed (TokenDecryptError của crypto.ts, T027: đổi TOKEN_ENCRYPTION_KEY / dữ liệu hỏng) **không** silent, không xoá token, route vẫn trả lỗi, log thêm kind + hint
│       ├── revoke.ts     Thu hồi quyền Google (POST /revoke, token trong body, timeout) · chọn token · phân loại kết quả · dữ liệu Account sau khi ngắt
│       └── scopes.ts     Scope theo giai đoạn (hằng số + parseScopes / hasScope thuần)
├── domain/            3. Logic nghiệp vụ thuần, có test, chạy được cả client lẫn server
│   ├── types.ts labels.ts       Kiểu dữ liệu + nhãn tiếng Việt (gồm CALENDAR_VIEW_LABEL, CALENDAR_WEEKDAYS, CALENDAR_DIRECTION_LABEL của trang Lịch)
│   ├── validation.ts            Schema Zod dùng chung (storage + input API)
│   ├── space-record.ts          Bản ghi DB → Space phía client
│   ├── project-record.ts        Bản ghi DB → Project phía client, dueDate ↔ YYYY-MM-DD theo UTC
│   ├── task-record.ts           Bản ghi DB → Task phía client; linkedFileIds theo `files` (T028)
│   ├── task-files.ts            MAX_FILES_PER_TASK = 50, TOO_MANY_FILES_CODE, taskFileItemFromRecord / taskFileItemsFromRecords: dòng TaskFile → TaskFileItem, mime lạ → bỏ (T028)
│   ├── drive-folder-name.ts     toDriveFolderName: tên không gian / dự án → tên thư mục Drive
│   ├── drive-storage.ts         parseStorageQuota (int64 dạng chuỗi → byte), storagePercent, storageLevel (75 % / 90 %), formatBytes / formatStorageUsage kiểu vi-VN
│   ├── time-zone.ts             DEFAULT_TIME_ZONE, MAX_TIME_ZONE_LENGTH (trần dùng chung với ?tz= của Zod), normalizeTimeZone (tên canonical; hai cache — tên thô → canonical, và canonical → formatter — đều có trần 64 entry để chuỗi ?tz= của client không làm phình bộ nhớ), isSupportedTimeZone, rangeInTimeZone (cửa sổ 00:00 ngày from → 00:00 ngày sau to theo múi giờ IANA; cả hai đầu qua instantForWallClock nên cửa sổ 7 / 42 ngày không bị giả định n×24 h), dayRangeInTimeZone (ca một ngày của nó), startOfDayInTimeZone (mốc thật lúc một ngày bắt đầu — ba hàm này dùng chung một đường quy nửa đêm), dayInTimeZone (ngày lịch của một mốc), formatTimeInZone (HH:mm 24 h), deviceTimeZone (múi giờ thiết bị, dùng chung hai feature). Chỉ Intl, không thư viện ngoài
│   ├── calendar-window.ts       CalendarView, WEEK_START_DAY = 1 (thứ Hai), addIsoDays / isoWeekday / startOfWeek / isoDaysBetween tính bằng Date.UTC nên không phụ thuộc TZ máy chạy, calendarWindow (tuần 7 ngày, tháng đúng 42 ngày = lưới 6×7), shiftCalendarWindow (tháng kẹp ngày cuối tháng), CALENDAR_RANGE_MAX_DAYS = 42 (trần chung với route API)
│   ├── calendar-grid.ts         calendarCells (ô ngày + inCurrentMonth + isToday), eventsByDay (sự kiện nhiều ngày xuất hiện ở mọi ô nó phủ trong cửa sổ, thứ tự toàn phần allDay > start > title > id), CELL_EVENT_LIMIT = 3 + hiddenCount, EMPTY_DAY_EVENTS (Map không có key cho ngày trống)
│   ├── calendar-events.ts       toTodayCalendarEvents (sự kiện thô Google → CalendarEvent, bỏ đã huỷ / thiếu id / thiếu mốc, cả ngày lên trước, cắt TODAY_EVENTS_LIMIT), CALENDAR_EVENT_FIELDS, EVENT_COLOR_BY_ID (xấp xỉ) + isEventColor (guard client kiểm màu thuộc bảng), ALL_DAY_LABEL, CALENDAR_NOT_CONNECTED_CODE. Bỏ sự kiện có giờ mà không đọc được mốc; limit không phải số nguyên → TODAY_EVENTS_LIMIT. T021: toRangeCalendarEvents + RANGE_EVENTS_LIMIT = 250 cho lưới tuần / tháng — cùng guard / nhãn / màu / thứ tự, thêm date → endDate inclusive; đây là **chỗ duy nhất** quy end.date exclusive của Google về inclusive, và sự kiện có giờ kết thúc đúng 00:00 địa phương bị lùi một ngày
│   ├── drive-files.ts           mimeType ↔ DocKind, chuỗi q liệt kê file, ánh xạ parents → không gian / dự án, gộp Tài liệu gần đây, escapeDriveQueryValue, toDriveFileName, DRIVE_FILE_CREATE_FIELDS · lối tắt (T018): DRIVE_SHORTCUT_MIME, driveEditUrl, buildShortcutLookupQuery, isDriveFileItem dùng chung với client
│   ├── task-completion.ts       completedAtFor: quy tắc completedAt dùng chung cho server và store demo
│   ├── activity-record.ts       Bản ghi DB → Activity phía client; taskActivityTypes, activityRows (dòng activity cần ghi)
│   ├── workspace-actions.ts     Thao tác dữ liệu dạng hàm thuần
│   ├── search.ts                Lõi hộp thoại tìm kiếm Ctrl+K (T023): normalizeSearchText (cách chuẩn hoá **duy nhất** của cả app) và `matchesQuery` (lọc danh sách của trang đang mở; khai **ở đây**, `components/layout/ui-context.tsx` chỉ re-export dưới tên cũ nên 9 file feature không phải sửa), searchTier (0 khớp đầu tên · 1 khớp giữa tên · 2 chỉ khớp mô tả · null), searchEntries luôn trả đủ 4 nhóm theo SEARCH_GROUP_ORDER kèm hiddenCount, flattenSearchHits. Thứ tự toàn phần tier → localeCompare(title,"vi") → id nên không phụ thuộc thứ tự đầu vào. **Từ khoá rỗng → 0 kết quả**, ngược với matchesQuery (rỗng → true). Giữ một `WeakMap` ở phạm vi module nhớ bản đã chuẩn hoá của từng entry (khoá là chính object nên không phình, và chỉ chạy phía client vì hộp thoại mount có điều kiện) — **đừng sửa một `SearchEntry` tại chỗ**, mapper luôn tạo object mới
│   ├── search-entries.ts        Dữ liệu nghiệp vụ → SearchEntry + đích nhảy tới (T023): TASK_QUERY_PARAM (nguồn duy nhất, features/tasks/task-param.ts nhập lại), href encode id, searchEntriesFromWorkspace / searchEntriesFromApi. File chỉ mở được khi url là liên kết Drive https hợp lệ (isDriveUrl của validation.ts), ngược lại target "none" kèm lý do đọc được để hộp thoại notify. Kiểu SearchNamedRecord khai theo **cấu trúc** ở đây vì NamedOption nằm ở components/layout mà domain/ không import lên đó
│   ├── task-filters.ts stats.ts dates.ts
│   ├── seed.ts                  Dữ liệu mẫu cho chế độ demo; sampleRangeEvents(today) rải sự kiện quanh tuần chứa today cho lưới trang Lịch (T021)
│   └── *.test.ts
├── test/              Hạ tầng test dùng chung, **không phải code chạy thật** (chỉ `*.test.ts(x)` được import `@/test/*`)
│   ├── setup-jsdom.ts    (T024) setupFiles của project `jsdom`: jest-dom, cleanup(), stub `scrollIntoView` khi jsdom chưa có
│   ├── render.tsx        (T024) renderInShell: QueryClientProvider ngoài → UIContext trong → Suspense, đúng thứ tự AppShell; đặt được isDemo / driveConnected; trả spy notify / openCreate / openSearch / router
│   ├── next-navigation.ts  (T024) factory mock `next/navigation` (useRouter() thật **ném** nếu không có AppRouterContext); `vi.mock` phải khai ở **từng file test**, không ở setupFiles
│   ├── jsdom-env.test.tsx  (T024) test khói của project `jsdom`: chạy đúng môi trường, matcher jest-dom, cleanup(), stub `scrollIntoView` / `fetch`
│   └── server-only-stub.ts  Có **từ trước T024**: stub rỗng mà `vitest.config.mts` alias gói `server-only` về, để test node import được file trong `server/`
├── store/             4. State phía client (T029: một lớp đọc / ghi cho cả hai chế độ)
│   ├── workspace-context.ts     WorkspaceContext { state, actions, capabilities }, WorkspaceActions (11 thao tác có tên, mỗi cái trả Promise<{ ok, data } | { ok: false, message }>), DEMO_CAPABILITIES / API_CAPABILITIES. Không import react-query
│   ├── workspace-store.ts       Store chế độ demo (localStorage) + useWorkspace() / useWorkspaceActions() / useWorkspaceCapabilities(): đọc context, không có provider thì rơi về store toàn cục (test cũ). updateWorkspace(recipe) chỉ còn dùng trong demo + test
│   ├── demo-workspace-provider.tsx  Chạy recipe của domain/workspace-actions.ts trên store; không import react-query, không fetch
│   ├── workspace-api-provider.tsx   Chế độ configured: useQueries 4 route GET (spaces, projects, tasks, activities?limit=200) → assembleWorkspaceState; thao tác ghi gửi request dựng bởi domain/workspace-sync.ts, xong (cả khi lỗi) invalidate workspaceKeysToInvalidate(kind); lỗi → onError(message) (= notify), 401 → onUnauthorized (về /login); lạc quan chỉ cho đổi trạng thái / tick xong (cancelQueries → setQueryData). files luôn [] (file Drive đi qua hook riêng). addToCalendar / linkedFileIds chưa có API → capabilities false, drawer ẩn hai phần đó
│   └── workspace-api.ts         Fetcher 4 danh sách (schema đọc spaceReadSchema / projectReadSchema / taskReadSchema / activitySchema), workspaceQueryOptions(), sendWorkspaceRequest (DELETE 204 gọi fetch trực tiếp vì requestJson không nhận body rỗng), workspaceErrorMessage, isUnauthorized. **Ngược tầng có chủ ý:** import components/layout/api-envelope + query-keys (lint cho phép, api-envelope không import gì nên không vòng)
├── components/        5. UI dùng chung
│   ├── ui/                      Badge, modal, checkbox, SpaceIcon, SpaceStylePicker... + styles.ts
│   └── layout/                  App shell (T029: QueryProvider ngoài cùng → UIContext → <Suspense fallback={ShellSkeleton}> (shell-skeleton.tsx) → WorkspaceGate (workspace-gate.tsx: use(viewerPromise) → workspaceSourceFor → DemoWorkspaceProvider / ApiWorkspaceProvider / về /login khi chưa đăng nhập; GET lỗi → workspace-load-error.tsx có nút Thử lại) → ShellFrame; hộp thoại tạo mới dựng kế hoạch bằng hàm thuần create-plan.ts rồi gọi actions, chỉ đóng + điều hướng tới thực thể mới khi ok; components/ui/use-pending.ts chặn gửi hai lần; bọc QueryProvider: query-provider.tsx): sidebar (kèm công tắc Google: drive-switch.tsx — bật khi đã cấp Drive *hoặc* Calendar, nhãn + chữ hộp xác nhận theo quyền đang có), topbar, mobile nav, hộp thoại tạo mới, UI context, drive-status.ts (googleStatus / googleSwitchRow / googleDisconnectCopy + currentLocation), drive-notice.ts (thông báo ?drive=wrong-account | disconnected | disconnect-failed; searchWithout bỏ một tham số khỏi query + internalLocation dựng đường dẫn nội bộ qua guard isSafeInternalPath — mọi chỗ ghép usePathname() rồi đưa vào router phải đi qua đây: cleanedLocation ở đây và ?task= của features/tasks), khối dung lượng Google dưới công tắc Drive (drive-storage-meter.tsx; drive-storage-api.ts gọi /api/drive/storage, drive-storage-query.ts tuỳ chọn TanStack Query, use-drive-storage.ts, drive-storage-state.ts chọn trạng thái hidden / loading / error / ready), hộp thoại tạo tài liệu chế độ configured (create-doc-dialog.tsx; create-doc-api.ts gọi /api/spaces, /api/spaces/[id]/projects, POST /api/files với hạn 45 s; create-doc-state.ts chọn trạng thái + thông báo lỗi + requestedProjectWait; use-create-doc-data.ts, use-create-doc-submit.ts; pending-tab.ts mở tab trước để tránh chặn popup; doc-kind-field.tsx dùng chung với form demo), query-keys.ts (khoá TanStack Query dùng chung giữa layout và features: DRIVE_FILES_QUERY_KEY, API_SPACES_QUERY_KEY — khoá nào chỉ một feature dùng thì đặt trong feature đó (T029 chuyển API_TASKS_QUERY_KEY / API_ACTIVITIES_QUERY_KEY về đây vì lớp store invalidate chúng; activity-card-query.ts re-export. Thêm WORKSPACE_QUERY_KEYS ["workspace", spaces|projects|tasks|activities] — khoá riêng vì khác queryFn / lớp lỗi với API_* — và workspaceKeysToInvalidate(kind) liệt kê khoá cần làm mới sau mỗi loại ghi, kể cả SEARCH_* và drive-files khi xoá), chỉ bên nào gọi cùng một route **bằng cùng queryFn và cùng lớp lỗi** mới chuyển khoá về đây: TanStack giữ **một** bản options cho mỗi khoá, nên chia khoá mà khác fetcher / lớp lỗi là bug im lặng — vì vậy hộp thoại tìm kiếm T023 dùng khoá riêng SEARCH_* khai trong search-query.ts), api-envelope.ts (lớp gọi API dùng chung tách từ create-doc-api.ts ở T023: requestJson, ApiEnvelopeError, shouldRetryApiQuery; create-doc-api.ts re-export dưới tên cũ nên T017 / T018 không phải sửa. Tên **không** phải ApiRequestError vì features/docs/drive-files-api.ts đã có một lớp khác tên đó, trùng tên hai lớp rời nhau là bẫy instanceof bắt chéo luôn false), hộp thoại tìm kiếm Ctrl+K (T023: search-dialog.tsx + search-dialog-parts.ts phần thuần; search-api.ts gọi /api/tasks · /api/spaces · /api/projects · /api/files?limit=100 với schema đường đọc **không chặt hơn DB**; search-query.ts cổng searchQueryGates({ isDemo, open, driveConnected }) + tuỳ chọn TanStack, khoá không mang từ khoá người dùng gõ; search-state.ts năm trạng thái idle / loading / error / empty / results, lỗi một phần không giết cả hộp thoại; use-search-data.ts hai hook tách biệt để demo không có đường nào tới useQuery; search-hotkey.ts isSearchShortcut chặn ctrl+alt+k và ctrl+shift+k. AppShell mount hộp thoại **có điều kiện** trong <Suspense>), drive-connect-prompt.tsx (lời mời kết nối Drive, features/docs re-export), calendar-connect-prompt.tsx (lời mời kết nối Calendar kèm title / description tuỳ chọn; features/dashboard re-export, trang Lịch dùng câu riêng), ô chọn không gian / dự án dùng chung (drive-placement-fields.tsx, use-drive-placement.ts), hộp thoại gắn file bằng Google Picker chế độ configured (attach-doc-dialog.tsx, use-attach-doc.ts; google-picker.ts nạp script apis.google.com khi bấm, dựng / mở Picker, parse kết quả; attach-doc-api.ts gọi /api/drive/picker-token và POST /api/files/attach; attach-doc-state.ts trạng thái + thông báo lỗi), mở qua openCreate({ kind: "attach" })
├── features/          6. Màn hình theo nghiệp vụ
│   ├── dashboard/  tasks/  spaces/  projects/  docs/  calendar/
│   │   (dashboard/: activity-card.tsx thẻ Hoạt động của tôi — thẻ Tổng quan đầu tiên đọc dữ liệu nghiệp vụ thật qua API thay vì store demo (T022): activity-card-api.ts gọi GET /api/tasks + GET /api/activities (kiểm hình dạng bằng activitySchema và taskReadSchema = taskSchema nới title về z.string() — taskSchema là schema ghi, chặt hơn cột Task.title của DB nên đường đọc không dùng thẳng; data là mảng trực tiếp), activity-card-query.ts tuỳ chọn TanStack Query + khoá API_TASKS_QUERY_KEY / API_ACTIVITIES_QUERY_KEY (cả hai enabled: !isDemo nên demo không gửi request; khoá không mang ngày), activity-card-state.ts chọn trạng thái demo / loading / error / ready (hasData là AND của hai query) + pickActivityCardError ưu tiên 401 + activityWindowComplete phát hiện trần 200 hoạt động cắt mất đầu cửa sổ 7 ngày, use-activity-card.ts hook gộp hai query, activity-card-states.tsx khung chờ / khối lỗi; thân thẻ nằm trong <Suspense> riêng vì gọi useViewer())
│   │   (dashboard/: today-calendar.tsx thẻ Lịch làm việc hôm nay — today-calendar-api.ts gọi /api/calendar/today, today-calendar-query.ts tuỳ chọn TanStack Query + khoá CALENDAR_TODAY_QUERY_KEY (chỉ bật khi configured + đã cấp quyền Calendar; key mang múi giờ + ngày), today-calendar-state.ts chọn trạng thái demo / connect / loading / error / empty / list, use-today-calendar.ts hook, today-calendar-states.tsx khung chờ / khối lỗi + re-export lời mời kết nối Calendar từ components/layout (T021))
│   │   (calendar/: trang Lịch làm việc (T021) — calendar-params.ts parseCalendarViewParam / parseCalendarDateParam / calendarPageTitle / calendarHref (hàm thuần có test, dùng chung server + client như docs-params.ts; calendarPageTitle **không đọc đồng hồ** nên <title> không lệch <h1>), calendar-events-api.ts gọi /api/calendar/events, calendar-events-query.ts khoá ["calendar-range", { tz, from, to }] (không mang view), calendar-events-state.ts chọn trạng thái demo / connect / loading / error / empty / list, use-calendar-events.ts hai hook (useCalendarWindow đọc URL — ngoài Suspense; useCalendarEvents gọi useViewer — trong Suspense), calendar-toolbar.tsx Trước / Sau / Hôm nay + Tuần ⇄ Tháng toàn bằng <Link>, calendar-states.tsx khung chờ / khối lỗi / lời mời / dòng cửa sổ trống, event-chip.tsx + day-cell.tsx + week-grid.tsx + month-grid.tsx lưới thuần trình bày, calendar-view.tsx)
│   │   (docs/: drive-files-api.ts gọi /api/files, use-drive-files.ts hook TanStack Query, drive-files-state.ts chọn trạng thái demo / connect / loading / error / empty / list, drive-files-states.tsx lời mời kết nối Drive / khung chờ / khối lỗi; attach-drive-button.tsx + attach-entry.ts nút "Gắn file từ Drive": demo mở hộp thoại dán liên kết, configured mở hộp thoại Picker; docs-params.ts parseDocKindParam / docsPageTitle / DOCS_LIBRARY_TITLE — parser `?type=` và tiêu đề trang, hàm thuần có test, dùng chung cho server (generateMetadata ở app/(app)/docs/page.tsx đọc searchParams ra string | string[]) và client (docs-view.tsx đọc useSearchParams().getAll) để <title> không lệch <h1>, nên không "use client" cũng không server-only)
│   │   (tasks/: task-param.ts parser `?task=` của trang /tasks (T023) — parseTaskParam đọc mảng của useSearchParams().getAll: rỗng / chuỗi trắng / **gửi lặp** (`?task=a&task=b`) → null, cùng luật "gửi lặp là yêu cầu không rõ ràng" của các API route và parseDocKindParam; selectedTaskId trả null khi id không có trong dữ liệu trang đang hiển thị (từ T029 chế độ configured đọc công việc từ API nên id thật từ DB mở được drawer; không notFound()); TASK_QUERY_PARAM **nhập lại** từ domain/search-entries.ts (nơi dựng href /tasks?task=<id>) và re-export, một nguồn duy nhất quyết tên tham số. tasks-view.tsx đọc tham số đó để mở drawer chi tiết khi hộp thoại tìm kiếm Ctrl+K chọn một công việc, và khi đóng drawer thì **xoá ?task= khỏi URL** (searchWithout + internalLocation của components/layout/drive-notice.ts, cùng guard đường dẫn nội bộ với ?drive=) — để tham số lại thì chọn đúng công việc đó lần nữa từ hộp thoại sẽ không mở lại được; `?task=` **không** nằm trong key của TasksBoard, nếu không mỗi lần mở drawer là remount mất bộ lọc)
├── app/               7. Chỉ routing (Next.js App Router), mỏng nhất có thể
│   ├── (auth)/login/            Trang đăng nhập
│   ├── (app)/                   Layout có sidebar + các trang; layout còn render DynamicMarker (await connection() trong <Suspense fallback={null}>) để khai các route trong nhóm có dữ liệu theo từng request — cacheComponents đòi điều này vì /docs đọc ?type= trong generateMetadata, và marker không đặt được trong trang vì AppShell trả ShellSkeleton, không render children lúc prerender
│   ├── (app)/error.tsx          Error boundary trong khung app (T026): giữ sidebar / topbar, chữ từ ERROR_BOUNDARY_LABELS, nút Thử lại gọi retry() (Next 16.3+); không bao giờ hiện error.message
│   ├── global-error.tsx         Lưới cuối khi root layout lỗi: tự có <html lang="vi"><body>, tự import globals.css; cùng khối components/ui/error-fallback.tsx
│   ├── fonts.ts                 Font Inter khai một lần, dùng chung cho layout.tsx và global-error.tsx (T026)
│   ├── api/auth/[...nextauth]/  Auth.js
│   ├── api/spaces/              CRUD không gian (route chỉ parse input, gọi server/spaces)
│   ├── api/spaces/[id]/projects/ Danh sách + tạo dự án trong không gian (gọi server/projects)
│   ├── api/projects/            Mọi dự án của người dùng, không phân biệt không gian (T023; gọi server/projects)
│   ├── api/projects/[id]/       Xem / sửa / xoá một dự án
│   ├── api/tasks/               Danh sách (lọc qua query) + tạo công việc (gọi server/tasks)
│   ├── api/tasks/[id]/          Xem / sửa / xoá một công việc
│   ├── api/activities/          Nhật ký hoạt động (gọi server/activities)
│   ├── api/files/               Liệt kê (GET) + tạo (POST) file Drive; attach/ gắn file có sẵn bằng lối tắt (gọi server/drive-files)
│   ├── api/drive/storage/       Dung lượng Google Drive (gọi server/google/drive-storage)
│   ├── api/drive/picker-token/  Access token + developer key + app ID cho Google Picker (gọi server/google/picker-token)
│   ├── api/calendar/today/      Sự kiện hôm nay của lịch primary (gọi server/google/calendar-events)
│   └── api/calendar/events/     Sự kiện lịch primary trong một khoảng ngày, tối đa 42 ngày (gọi server/google/calendar-events)
└── proxy.ts           Chuyển về /login khi chưa có cookie phiên (chỉ khi bật auth)

scripts/
└── dev-create-doc.mjs  Chỉ dùng dev: tạo Doc/Sheet/Slide trống trong thư mục Drive của một không gian để kiểm T015 (sao chép logic giải mã của src/server/crypto.ts — đổi định dạng token thì sửa theo)
```

## Quy tắc import

Lớp trên được import lớp dưới, **không có chiều ngược lại**. ESLint kiểm tra các luật này (`eslint.config.mjs`), `npm run lint` sẽ báo lỗi nếu vi phạm.

| Thư mục | Không được import |
|---|---|
| `config/` | Bất cứ gì trong `@/` |
| `domain/` | `app`, `server`, `store`, `features`, `components`, `react`, `next/*` |
| `store/`, `features/`, `components/` | `server/*` (trừ `server/auth/actions`), `app/*` |
| `components/ui/` | `features`, `components/layout`, `store` |
| `test/` | `server/*`, `app/*` (hạ tầng test cũng không chạm server; `server-only` bị alias về stub rỗng lúc chạy test nên chỉ ESLint chặn được) |
| mọi file **không** phải `*.test.ts` / `*.test.tsx` | `test/*` — helper test kéo theo `vitest` + `@testing-library`, code chạy thật không được chạm |

Luật `test/*` được **nhập vào từng luật lớp** trong `eslint.config.mjs`, không đứng riêng một config:
ESLint giữ **một** cấu hình `no-restricted-imports` cho mỗi file, config khớp sau ghi đè hẳn config
trước chứ không gộp pattern. Cùng lý do đó, hàng `components/ui/` phải **nhập lại** luật `server/` +
`app/` của hàng `components/` (hằng `UI_SERVER_PATTERN`): hai hàng cùng khớp file trong `ui/`, hàng
sau thắng, nên trước khi sửa (T024, vòng review 2) `ui/` là chỗ duy nhất trong `src/` không có gì
chặn `@/server/*`. Thêm một hàng hẹp hơn vào `LAYER_RULES` thì phải kiểm lại bằng một file probe.

## Đặt file mới ở đâu

| Bạn viết… | Đặt vào |
|---|---|
| Trang / route mới | `src/app/…/page.tsx`, chỉ import một view từ `features/` — ngoại lệ: được import thêm hàm thuần của chính feature đó để dựng `generateMetadata` (vd. `docs/page.tsx` dùng `docs-params.ts`) |
| Tiêu đề tab trình duyệt theo trang | `generateMetadata` ở `page.tsx` trả phần đầu; phần đuôi (tên app kèm nhãn môi trường, vd. `Taskeo` hoặc `Taskeo · Dev`) do `title.template` ở `src/app/layout.tsx` dựng từ `appTitle(getAppEnv())`, không viết cứng — template chỉ áp cho segment con nên phải khai ở root layout, kèm `title.default` |
| Màn hình, card, bảng cho một nghiệp vụ | `src/features/<nghiệp-vụ>/` |
| Component dùng ở nhiều feature, không biết gì về nghiệp vụ | `src/components/ui/` |
| Hàm tính toán, lọc, validate | `src/domain/` (kèm `*.test.ts`) |
| Test cho logic thuần | `*.test.ts` cạnh file nó kiểm → project **`node`**. Vẫn là lựa chọn mặc định: nhanh, không cần DOM. Tách được thành hàm thuần thì vẫn nên tách |
| Test cho component / hook | `*.test.tsx` cạnh file nó kiểm → project **`jsdom`** (T024). Dành cho thứ chỉ thấy được khi render thật: phần **nối dây** (hook nào gọi query nào), bàn phím, focus, các trạng thái tải / lỗi / lời mời. **Phải nằm trong `src/`** — đặt ngoài thì cả hai `include` đều không khớp và file bị bỏ qua **im lặng**. Và **không trùng tên gốc** với một `.test.ts` cạnh nó: `tsc` loại bản `.tsx` im lặng (ưu tiên đuôi file), nên thêm một phần phân biệt như `use-search-data.hook.test.tsx` — xem `docs/07-workflow.md` |
| Code đụng DB, token, API Google | `src/server/` (đầu file có `import "server-only"`) |
| API route mới | `src/app/api/<resource>/route.ts`: `getApiUserId()` → validate bằng Zod → `import()` động hàm trong `src/server/<resource>.ts` (để chế độ demo không khởi tạo Prisma); GET gọi `await connection()` ở dòng đầu |
| Biến môi trường mới | `src/config/env.ts` + cả ba file `.env*.example` + [01-environment.md](01-environment.md) |
| Hiện tên app | `APP_NAME` từ `@/config/app`, không viết cứng "Taskeo" |
