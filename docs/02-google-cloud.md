# 02 · Google Cloud (Giai đoạn 0)

1. Tạo project trên Google Cloud Console.
2. **OAuth consent screen**: loại External, trạng thái Testing.
3. **APIs & Services → Credentials → OAuth Client ID** (loại Web application). Tạo **một client cho mỗi môi trường** (`Taskeo Dev`, `Taskeo`) để lộ secret của môi trường này không ảnh hưởng môi trường khác.
4. Redirect URI theo môi trường:

   | Môi trường | Authorized redirect URI |
   |---|---|
   | development (client `Taskeo Dev`) | `http://localhost:3000/api/auth/callback/google` |
   | production (client `Taskeo`) | `https://taskeo-zeta.vercel.app/api/auth/callback/google` |

   Không thêm redirect URI cho domain nào khác: Vercel chỉ deploy nhánh `main` ([01-environment.md](01-environment.md#hai-môi-trường)).
5. Điền Client ID / Secret vào `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`: development trong `.env.local` (client `Taskeo Dev`), production trong Environment Production trên Vercel (xem [01-environment.md](01-environment.md#hai-môi-trường), [08-deploy.md](08-deploy.md)).

## Đăng nhập giai đoạn 1

Cấu hình ở `src/core/auth/auth.ts`; tham số nằm trong `GOOGLE_AUTHORIZATION_PARAMS` (`src/core/auth/google-tokens.ts`).

| Tham số | Giá trị | Vì sao |
|---|---|---|
| `scope` | `openid email profile` | Chỉ xin quyền đăng nhập; Drive / Calendar xin sau (xem dưới) |
| `access_type` | `offline` | Google trả refresh token để server gọi API khi người dùng không có mặt |
| `prompt` | `consent` | Google chỉ trả refresh token ở lần đồng ý đầu; bắt hiện màn đồng ý mỗi lần để luôn có refresh token mới |
| `include_granted_scopes` | `true` | Giữ các scope đã cấp khi xin thêm scope sau này |

- Lần đăng nhập đầu: Auth.js gọi `linkAccount`, token được mã hoá trước khi ghi bảng `Account`.
- Đăng nhập lại: Auth.js không ghi lại `Account`; `events.signIn` cập nhật token mới (đã mã hoá), chỉ ghi field Google trả về.
- `src/core/google/client.ts` dùng refresh token để lấy access token mới (sống khoảng 1 giờ) và lưu lại (đã mã hoá).
- Consent screen đang ở **Testing**: refresh token hết hạn sau 7 ngày, phải đăng nhập lại (hết khi chuyển In production, sheet T71).

Kiểm tra token đã lưu mã hoá (chỉ chạy với `.env.local` trỏ DB dev; chỉ xem tiền tố, không in giá trị token):

```bash
node --env-file=.env.local -e 'const {PrismaClient}=require("@prisma/client");const p=new PrismaClient();p.account.findMany({where:{provider:"google"},select:{refresh_token:true,access_token:true,scope:true}}).then(a=>console.log(a.map(x=>({refresh:(x.refresh_token||"").startsWith("v"),access:(x.access_token||"").startsWith("v"),scope:x.scope})))).finally(()=>p.$disconnect())'
```

Cả `refresh` và `access` phải là `true` (tiền tố `v2:`, hoặc `v1:` của token chưa được nâng; xem [08](08-deploy.md) mục đổi khoá).

## Scope theo giai đoạn

Khai báo ở `src/core/google/scopes.ts`. Đăng nhập lần đầu chỉ xin scope cơ bản; scope Drive / Calendar xin thêm khi cần (incremental authorization).

| Scope | Giai đoạn | Đã dùng |
|---|---|---|
| `drive.file` | 3 | T010 |
| `calendar.readonly` | 4 | T020 |
| `calendar.events` | 4 (tuỳ chọn) | T030 (dòng sheet T39) |

Trước giai đoạn 3–4, đối chiếu lại phân loại (non-sensitive / sensitive / restricted) trên Google Cloud Console.

### Xin thêm `drive.file` (T010)

Việc trên Google Cloud Console (làm một lần, cho từng client / môi trường):

1. **OAuth consent screen → Data Access → Add or remove scopes**, thêm `https://www.googleapis.com/auth/drive.file`, lưu.
2. Consent screen đang ở Testing: tài khoản dùng thử phải có trong **Test users**.

Luồng trong app:

- **Lúc đăng nhập (T012):** trang đăng nhập có ô tick "Kết nối Google Drive luôn" (mặc định bật). Tick → `signInWithGoogle` gửi cùng bộ tham số với `connectGoogleDrive` (đăng nhập + `drive.file`); bỏ tick → chỉ `openid email profile`.
- **Sau khi đăng nhập:** đáy sidebar có công tắc **Google Drive** (`src/modules/auth/components/google-switch.tsx`, `role="switch"`). Tắt → bật chạy `connectGoogleDrive` (dưới đây); bật → tắt mở hộp xác nhận rồi chạy `disconnectGoogleDrive` (xem "Ngắt kết nối"). Chế độ demo không hiện.
- Nút gửi form tới server action `connectGoogleDrive` (`src/modules/auth/services/actions.ts`): gọi `signIn("google", { redirectTo }, params)` với `params = buildIncrementalAuthorizationParams([drive])` (`src/core/auth/google-tokens.ts`).
  - Tham số thứ ba của `signIn` **thay hẳn** `scope` của provider, nên `scope` gửi đi là `openid email profile …/drive.file`; `access_type=offline`, `prompt=consent`, `include_granted_scopes=true` giữ như đăng nhập.
  - `login_hint` = email trong phiên, để Google chọn sẵn đúng tài khoản (chọn tài khoản khác sẽ bị chặn, xem dưới).
  - `redirectTo` lấy từ form, chỉ nhận đường dẫn nội bộ (`toSafeRedirectPath`, `src/core/auth/redirect-path.ts`), ngược lại về `/`.
- Google quay lại → `events.signIn` (người dùng đã có account) ghi token mới đã mã hoá và `Account.scope` mới.
- Server kiểm quyền bằng `hasGoogleScope` / `requireGoogleScope` (`src/core/google/granted-scopes.ts`, ném `GoogleScopeMissingError`); `getViewer()` trả `driveConnected` (chỉ boolean, chuỗi scope không ra client).
- **Granular consent:** người dùng có thể bỏ tick ô Drive ở màn đồng ý → `Account.scope` không có `drive.file`, nút vẫn hiện, không lỗi.
- **Chọn nhầm tài khoản (T011):** một user chỉ có một tài khoản Google. Nếu đang đăng nhập mà người dùng chọn một tài khoản Google khác chưa liên kết, callback `signIn` (`guardSignIn`, `src/core/auth/`) từ chối trước khi Auth.js gắn tài khoản: không ghi gì vào DB, chuyển về `/?drive=wrong-account`, app hiện thông báo "Bạn đã chọn tài khoản Google khác…" rồi bỏ tham số khỏi URL. DB có thêm ràng buộc `@@unique([userId, provider])` trên `Account` ([03-database.md](03-database.md)).
  - Callback đọc phiên từ cookie (`__Secure-authjs.session-token` / `authjs.session-token`) và bảng `Session`, không dùng `auth()`: `auth()` trả "không có phiên" khi DB lỗi, sẽ thành "cho qua". Lỗi DB trong callback → `/login?error=AccessDenied` kèm thông báo tiếng Việt (`pages.error`, T131).
  - Google vẫn ghi nhận người dùng đã đồng ý cho tài khoản bị từ chối; app không lưu token nào của tài khoản đó. Người dùng có thể gỡ quyền ở trang tài khoản Google nếu muốn.

### Ngắt kết nối Drive (T012)

- Server action `disconnectGoogleDrive` (`src/modules/auth/services/actions.ts`) gọi `POST https://oauth2.googleapis.com/revoke` (token trong body form, timeout 10 s; `src/core/google/revoke.ts`). Không dùng `OAuth2Client.revokeToken` của thư viện: hàm đó đặt token vào query string, lỗi mang URL dễ lọt token vào log.
- **Google không cho thu hồi riêng một scope.** Thu hồi refresh token (hoặc access token khi không có) huỷ **mọi** quyền Taskeo có trên tài khoản Google đó, ở mọi thiết bị — gồm Drive và Calendar khi có. Phiên Taskeo là phiên trong DB nên vẫn đăng nhập. Hộp xác nhận nói rõ điều này.
- Thu hồi thành công, hoặc Google trả `invalid_token` (đã không còn hiệu lực), hoặc Account không còn token nào → ghi `access_token`, `refresh_token`, `expires_at` = `null`, `scope` = scope đăng nhập (`GOOGLE_SIGN_IN_GRANTED_SCOPE`, dạng Google lưu: `openid …/userinfo.email …/userinfo.profile`). Từ đó `driveConnected` = false và `getGoogleAuth` ném `GoogleNotConnectedError` cho tới khi kết nối lại.
- Token không giải mã được (đổi `TOKEN_ENCRYPTION_KEY`, dữ liệu hỏng) → không gọi Google (không có token để gửi) nhưng vẫn xoá token khỏi DB và báo `disconnected-local` (thông báo: quyền ở Google vẫn còn, hướng dẫn gỡ ở trang Tài khoản Google → Bảo mật → Ứng dụng bên thứ ba).
- Cùng ca đó nhưng ở các route Drive / Calendar (T027): `decrypt()` ném `TokenDecryptError` (message cố định, không chứa token), `classifyDriveError` xếp vào kind `decrypt_failed`. Route vẫn trả lỗi (502 "Google đang bận"), **không** xoá token và không coi là chưa kết nối — đặt nhầm khoá sẽ ngắt Google của mọi người dùng. Log ghi `{ error: "TokenDecryptError", kind: "decrypt_failed", hint: "Không giải mã được token Google — kiểm tra TOKEN_ENCRYPTION_KEY" }`: thấy dòng này thì khôi phục khoá cũ: [08-deploy.md mục 8](08-deploy.md#8-cất-giữ-và-đổi-token_encryption_key), *Ca sự cố*. Đổi khoá đúng quy trình (đặt `TOKEN_ENCRYPTION_KEY_PREVIOUS`, T047) thì không gặp lỗi này.
- Lỗi khác (mạng, 5xx, timeout, đọc / ghi DB lỗi) hoặc không có Account google → không đổi DB, báo `disconnect-failed` (riêng trường hợp Google đã thu hồi mà ghi DB lỗi: bấm lại sẽ nhận `invalid_token` và ghi được).
- Xong thì quay về trang hiện tại kèm `?drive=disconnected`, `?drive=disconnected-local` hoặc `?drive=disconnect-failed` (`withQueryParam`, chỉ đường dẫn nội bộ); `DriveNotice` hiện thông báo rồi bỏ tham số.
- Bật lại: `connectGoogleDrive` với `prompt=consent` → Google hỏi đồng ý lại, cấp refresh token mới.

Mã `?drive=` mà `DriveNotice` (`src/shared/utils/drive-notice.ts`) hiểu: `wrong-account` (T011), `disconnected`, `disconnected-local`, `disconnect-failed` (T012). Mã nằm ở một nguồn (`DRIVE_NOTICE_CODE`; `driveNoticeRedirect(code)` dựng `/?drive=<mã>`; câu thông báo ở `DRIVE_NOTICE_LABEL` trong `shared/constants/labels.ts`), dùng chung cho `core/auth` (callback signIn), `modules/auth` (server action) và `DriveNotice` (T126).

### Thư mục Drive cho không gian / dự án (T013)

Việc trên Google Cloud Console (một lần cho mỗi project Cloud): **APIs & Services → Library → Google Drive API → Enable**. Thiếu bước này mọi lời gọi Drive trả 403 `accessNotConfigured`: không gian / dự án vẫn được tạo nhưng không có thư mục.

Cây thư mục trong My Drive của người dùng:

```
Taskeo/                      appProperties.taskeoRole = "root"
└── <tên không gian>/        taskeoRole = "space",   taskeoSpaceId = <Space.id>
    └── <tên dự án>/         taskeoRole = "project", taskeoProjectId = <Project.id>
```

- `POST /api/spaces` → `createSpace` ghi DB, rồi `provisionSpaceFolder` (`src/core/google/drive-provision.ts`) tạo thư mục không gian trong thư mục gốc, lưu `Space.driveFolderId`. `POST /api/spaces/[id]/projects` → `createProject` ghi DB (transaction cũ), rồi tạo thư mục con trong thư mục không gian, lưu `Project.driveFolderId`. Không gian chưa có thư mục → `provisionSpaceFolder` tạo bù, ghi có điều kiện `driveFolderId IS NULL`, **đọc lại** id đã lưu rồi mới `provisionProjectFolder` dưới id đó: hai dự án tạo đồng thời luôn nằm trong cùng một thư mục không gian (thư mục không gian của request thua thành thư mục rỗng mồ côi).
- Thư mục gốc không lưu trong DB: tìm bằng `files.list` với `q` = folder + `appProperties has { key='taskeoRole' and value='root' }` + `trashed=false` + `'me' in owners` (không nhận thư mục gốc người khác chia sẻ, khi sau này có Picker), `orderBy: createdTime`, `pageSize: 1`; không có thì tạo `APP_NAME` ở My Drive. Với `drive.file`, app chỉ thấy thư mục chính nó tạo. Người dùng chuyển "Taskeo" đi chỗ khác vẫn dùng lại được; đưa vào thùng rác thì lần sau cần thư mục gốc (tạo không gian mới) app tạo thư mục gốc mới. Thư mục không gian đã có thì không theo gốc mới: xem *Thư mục trong thùng rác* bên dưới (suy từ `ensureRootFolder` + kiểm thật ở T043, chưa kiểm riêng ca tạo không gian mới khi gốc trong thùng rác).
- Tên thư mục: `toDriveFolderName` (`src/shared/utils/drive-folder-name.ts`) — NFC, bỏ ký tự điều khiển / vô hình, gộp khoảng trắng, tối đa 200 code point, rỗng → "Không gian không tên" / "Dự án không tên".
- **Best-effort:** chưa có `drive.file` → không gọi Google và không nạp `googleapis`. Chưa kết nối (không có refresh token) → im lặng. Google lỗi / quá hạn / ghi DB lỗi → vẫn 201, `driveFolderId = null`, log một dòng chỉ có `userId`, `spaceId` / `projectId`, tên lỗi đã phân loại (`drive-errors.ts`) và mã HTTP; không log message / URL / header của lỗi gaxios.
- Timeout: Drive 5 s mỗi request, `retry: false`; refresh token 10 s mỗi lần thử (`transporterOptions` trong `client.ts`); hạn 10 s cho mỗi lần tạo, và cả request còn bị cắt ở hạn tổng của route (T066, `docs/06-api.md` mục *Hạn chờ*): `POST /api/spaces` 10 s; tạo dự án trong không gian chưa có thư mục là hai lần tạo, tổng tối đa 20 s. Hết hạn → `AbortController` huỷ request Drive phía client và không bắt đầu lời gọi Drive nào nữa; request đang bay có thể vẫn hoàn tất phía Google (thư mục mồ côi, không ghi DB). Bước refresh token không nhận signal nên có thể chạy nốt ở nền (giới hạn bởi timeout mỗi lần thử).
- **Đổi tên / xoá (T036):** `PATCH` đổi tên không gian / dự án (tên khác tên cũ, đã có `driveFolderId`) → `renameDriveFolder` (`src/core/google/drive-folder-lifecycle.ts`) đổi tên thư mục theo, chuẩn hoá bằng `toDriveFolderName`. `DELETE` → đọc `name` + `driveFolderId` ngay trong câu lệnh xoá (`delete … select`, lọc `userId`), xoá DB, rồi `detachDriveFolder`: thư mục **được giữ lại** (không vào thùng rác, nội dung không đổi), đổi tên thành `"<tên> (đã xoá khỏi Taskeo)"` (`toDetachedDriveFolderName`, tổng ≤ 200 code point) và gỡ các khoá `taskeoRole` / `taskeoSpaceId` / `taskeoProjectId` khỏi `appProperties`. Xoá không gian chỉ xử lý thư mục không gian; thư mục dự án con nằm nguyên bên trong. File trong thư mục dự án đã xoá không còn hiện trong app. Cả hai best-effort như khi tạo: chưa có `drive.file` → không gọi Google; 404 / 403 quyền → im lặng; lỗi khác / quá hạn 10 s → log một dòng (`userId`, `op`, tên lỗi, mã HTTP), không đổi kết quả PATCH / DELETE. Đổi tên và xoá chạy đua có thể để lại tên lệch trên Drive (chấp nhận).
- **Thư mục trong thùng rác (T036):** trước khi ghi vào thư mục đã lưu (tạo dự án, `createFile`, `attachFile`), `ensureSpaceFolderId` / `ensureProjectFolderId` gọi `checkDriveFolderUsable` (`src/core/google/drive-folder-trash.ts`): `files.get id,trashed`; trong thùng rác → `files.update { trashed: false }` (file bên trong về theo). Thư mục con bị trash theo cha (ví dụ "Taskeo" bị đưa vào thùng rác) vẫn khôi phục được: Drive chuyển nó ra thẳng gốc "Drive của tôi" (`parents` đổi), id giữ nguyên — app dùng tiếp id cũ, file mới nằm trong thư mục đó, nhưng thư mục nằm **ngoài** "Taskeo" (kiểm thật ở T043, 2026-12-09, với một thư mục không gian). Từ T085, sau khi khôi phục app đưa thư mục về lại đúng cha (`files.update addParents / removeParents`): thư mục không gian về gốc "Taskeo" hiện hành (tìm, chưa có thì tạo), thư mục dự án về thư mục không gian; đưa về lỗi thì giữ id cũ (thư mục dùng được, chỉ nằm sai chỗ) và log `step: "reparent"`. Trước T085 suy ra (chưa kiểm từng cái): các thư mục không gian khác vẫn trong gốc đã trash cho tới khi app cần ghi vào chúng, lúc đó lần lượt ra gốc "Drive của tôi"; cũng vậy với thư mục dự án nếu bước kiểm thư mục không gian lỗi (fail-open) trong lúc cha còn trong thùng rác. Khôi phục xong mà phản hồi vẫn `trashed` (chưa gặp thật, giữ làm phòng hờ) hoặc 404 → `"gone"`: xoá id cũ có điều kiện (`driveFolderId = <id cũ>`) rồi tạo thư mục mới như đường tạo bù. Dự án: bảo đảm thư mục không gian trước, rồi mới kiểm thư mục dự án. Chưa kết nối hoặc lỗi **khi đọc trạng thái** (`files.get`: 5xx, quá hạn, 403 kể cả rate limit) → dùng id cũ như trước T036 (fail-open: lỗi thoáng qua không làm mất thư mục dự án hay biến tạo file thành 502); chỉ `"gone"` mới tạo lại. Ngược lại, đã biết thư mục **đang trong thùng rác** mà khôi phục lỗi (5xx / quá hạn ở `files.update`, `checkDriveFolderUsable` trả `"restore_failed"`; T126) → `null` (fail-closed): dùng id cũ thì file ghi vào sẽ vô hình, tạo thư mục mới thì bỏ rơi thư mục cũ, nên request trả `drive_error` để người dùng thử lại. Xoá id cũ không được đúng một dòng (0 dòng: request khác đã đổi id trước; hoặc lỗi DB) → **không** tạo thư mục (sẽ thành thư mục mồ côi), chỉ đọc lại id đang lưu: id của request kia, hoặc `null` nếu vẫn là id cũ đã mất. Tạo lại mà đọc lại vẫn ra id cũ → `null`. Mỗi lần kiểm hạn 10 s riêng: tạo file trong dự án có tới ba chặng (kiểm + tạo thư mục không gian, kiểm + tạo thư mục dự án, tạo file), cả request bị cắt ở hạn tổng 25 s (T066). Chỉ khôi phục khi app cần ghi; `GET /api/files` không kiểm.
- Refresh xong sau khi người dùng đã ngắt kết nối không ghi lại token: listener `"tokens"` trong `client.ts` chỉ cập nhật dòng Account còn `refresh_token`.

### Liệt kê file Drive (T015)

- `GET /api/files` → `listFiles` (`src/modules/docs/services/server/drive-files.ts`) đọc không gian / dự án của user (một truy vấn Prisma, lọc `userId`), dựng chuỗi `q` bằng `buildDriveFilesQuery` (`src/shared/utils/drive-files.ts`): 3 mimeType Google (Docs / Sheets / Slides) hoặc một loại, `trashed=false`, thêm `('<id>' in parents or …)` khi lọc theo không gian / dự án. Gọi `listDriveFiles` (`src/modules/docs/services/server/google-drive-files.ts`): `files.list` với `orderBy: modifiedTime desc`, `fields` chỉ `id, name, mimeType, modifiedTime, webViewLink, parents, shortcutDetails(targetId,targetMimeType)` (lối tắt T018: xem mục Google Picker).
- **Với `drive.file`, app chỉ thấy file chính nó tạo hoặc người dùng mở bằng app.** File người dùng tự tạo trong thư mục Taskeo trên Drive **không** hiện. File tạo bằng nút "Tạo tài liệu" (T017) thì app thấy ngay. Script dev cũ (không còn cần cho kiểm thật) `ALLOW_DEV_SCRIPT=1 node --env-file=.env.local scripts/dev-create-doc.mjs <email> <spaceId> [doc|sheet|slide] [tên]` (tạo file trống trong thư mục không gian; chỉ dùng ở dev, không ghi lại token; từ chối chạy khi `NODE_ENV` / `VERCEL_ENV` = production, và với DB không phải localhost nếu thiếu `ALLOW_DEV_SCRIPT=1`).
- Gắn file với không gian / dự án qua `parents` khớp `driveFolderId` (thư mục dự án thắng thư mục không gian). File ngoài thư mục Taskeo của user bị bỏ.
- Tài liệu gần đây (không lọc): một lần `files.list` 100 file mới nhất rồi lọc trong bộ nhớ (200 × 200 thư mục không vừa một chuỗi `q`). Nếu app thấy hơn 100 file ngoài thư mục Taskeo, danh sách có thể ngắn hơn `limit` (chưa phân trang). Theo không gian: thư mục không gian + thư mục dự án, 40 thư mục mỗi `q`, gọi song song.
- Chưa có `drive.file` / chưa kết nối → 403 `code: "drive_not_connected"`, không gọi Google, không nạp `googleapis`. Google lỗi / quá hạn (10 s tổng, `runWithDeadline` trong `deadline.ts`, dùng chung với tạo thư mục) → 502, log một dòng `userId` + tên lỗi đã phân loại + mã HTTP.
- Giao diện: thẻ "Tài liệu gần đây" và trang `/docs` dùng dữ liệu thật ở chế độ `configured` (TanStack Query, `staleTime` 60 s). Từ T034, tab Tài liệu ở trang không gian và khối Tài liệu dự án ở `configured` gọi `GET /api/files?spaceId=<id>&limit=100` / `?projectId=<id>&limit=100` (id DB), có nút "Tạo tài liệu" / "Gắn file từ Drive" chọn sẵn không gian / dự án hiện tại; số đếm tài liệu trên hai trang lấy từ cùng truy vấn ("–" khi chưa có dữ liệu, "100+" khi chạm giới hạn). Chế độ demo vẫn đọc `files` của store. Các số đếm tài liệu khác vẫn đọc store (ra 0 ở `configured`): thẻ dự án trong trang không gian (`ProjectCard`), thẻ không gian ở Tổng quan (`spaces-card.tsx`) và dòng "tài liệu" trong hộp thoại xoá không gian / dự án.

### Tạo Doc / Sheet / Slide (T017)

- `POST /api/files` → `createFile` (`src/modules/docs/services/server/drive-files.ts`) → `createDriveFile` (`src/modules/docs/services/server/google-drive-files.ts`): `files.create` với `mimeType` Google (`DOC_KIND_MIME`), `parents: [thư mục dự án | thư mục không gian]`, `fields` như khi liệt kê. **Chạy được với `drive.file`**: file do app tạo nên app thấy và mở được; không thêm scope.
- Không gian / dự án lọc `userId`, dự án phải thuộc đúng `spaceId`. Tên chuẩn hoá bằng `toDriveFileName` (cùng quy tắc tên thư mục, rỗng → "Tài liệu không tên").
- Thư mục đích còn `null` (tạo khi chưa kết nối Drive hoặc Drive lỗi) → kiểm scope (chưa có → 403) rồi tạo bù qua `ensureSpaceFolderId` / `ensureProjectFolderId` (`src/core/google/drive-folder-sync.ts`: provision → ghi có điều kiện `driveFolderId: null` → đọc lại; thua đua thì dùng id đọc lại, thư mục thừa thành mồ côi). Tạo bù không được → 502, không tạo file ngoài thư mục Taskeo. Token hỏng nhưng scope còn → 502 (không phân biệt được với Google lỗi).
- Mỗi lời gọi Google hạn 10 s (mỗi lần kiểm thư mục, kể cả khôi phục, chung một hạn 10 s), và cả request có hạn tổng 25 s ở server cho tạo / gắn file (T066; còn dưới 3 s thì không gọi `files.create` nữa, cả tạo file lẫn tạo lối tắt khi gắn): kiểm + tạo bù không gian, kiểm + tạo bù dự án, tạo file dùng chung 25 s đó; client đặt hạn 40 s (`docs/06-api.md` mục *Hạn chờ*). Quá hạn sau khi Google đã tạo file → file mồ côi, thông báo lỗi nhắc xem "Tài liệu gần đây" trước khi thử lại để tránh tạo trùng.
- Giao diện: hộp thoại "Tạo tài liệu" ở chế độ `configured` lấy không gian / dự án từ `useWorkspace()` (cũng vậy với hộp thoại "Gắn file từ Drive"; `use-placement-data.ts`: mở hộp thoại thì tải lại hai danh sách nếu đã quá `staleTime` 60 s), mở tab trống đồng bộ khi bấm (rồi `opener = null`, chỉ gán `location` tới URL qua `isDriveUrl`) để không bị chặn popup; bị chặn → hiện liên kết "Mở tài liệu". Tạo xong invalidate danh sách file (`DRIVE_FILES_QUERY_KEY`).

### Dung lượng Google ở sidebar (T016)

- `GET /api/drive/storage` → `getDriveStorageQuota` (`src/modules/docs/services/server/drive-storage.ts`): `drive.about.get({ fields: "storageQuota" })`. **Dùng scope `drive.file` sẵn có, không thêm scope.** Đã kiểm thật trên tài khoản dev (chỉ có `drive.file`): trả `limit`, `usage`, `usageInDrive`, `usageInDriveTrash`.
- `usage` là dung lượng Google của cả tài khoản (Drive + Gmail + Photos), nên giao diện ghi "Dung lượng Google". `limit` vắng (Workspace không giới hạn / pool tổ chức) → chỉ hiện "Đã dùng X", không có thanh.
- Cùng khuôn với liệt kê file: kiểm scope trước (chưa có → 403 `drive_not_connected`, không nạp `googleapis`), hạn tổng 10 s, lỗi / quá hạn / `storageQuota` sai → 502, log một dòng an toàn.
- Giao diện: khối dưới công tắc Google Drive (`src/modules/docs/components/drive-storage-meter.tsx`), chỉ khi `configured` + đã kết nối; TanStack Query `staleTime` 5 phút. Mỗi lần tải lại trang (quá 5 phút hoặc QueryClient mới) là một lần `about.get`; rate limit / cache phía server để T73.

### Gắn file có sẵn bằng Google Picker (T018)

**Người dùng tự làm một lần (mỗi môi trường):**

1. Cloud Console, **cùng project với OAuth client** → APIs & Services → Library: Google Picker API đã bật (T03).
2. APIs & Services → Credentials → **Create credentials → API key**. Sửa key:
   - *API restrictions* → Restrict key → chỉ **Google Picker API**.
   - *Application restrictions* → **Websites (HTTP referrers)** → `http://localhost:3000/*` (dev) · `https://taskeo-zeta.vercel.app/*` (production). Key được gửi ra trình duyệt, không giới hạn thì ai cũng dùng được quota của project.
3. Trang tổng quan project (Dashboard / Project info) → **Project number** (dãy chữ số, không phải project ID).
4. Đặt `GOOGLE_PICKER_API_KEY` và `GOOGLE_CLOUD_PROJECT_NUMBER` vào `.env.local` (dev) / Vercel Production, khởi động lại / deploy lại. Thiếu một trong hai → `GET /api/drive/picker-token` trả 503 `code: "picker_not_configured"`, hộp thoại báo chưa cấu hình; phần còn lại của app không đổi.

**Cách chạy:**

- `GET /api/drive/picker-token` → `getPickerAccessToken` (`src/modules/docs/services/server/picker-token.ts`): kiểm `drive.file` trước (chưa có → 403 `drive_not_connected`, không đụng token), `getGoogleAuth()` rồi **bỏ `access_token` + `expiry_date` để buộc refresh** (T059: không trả access token đã chết sau khi người dùng thu hồi quyền; thu hồi → Google 400 `invalid_grant` → interceptor xoá token → 403 `drive_not_connected`), listener lưu token mới, hạn 10 s, lỗi khác → 502. Việc xoá token khi `invalid_grant` chạy qua `after()` (`src/core/google/after-response.ts`) để Vercel không cắt. Khi API trả 403 `drive_not_connected` / `calendar_not_connected` mà phiên báo đã kết nối, giao diện toast đúng một lần mỗi loại (`RevokedGrantNotice`, `src/modules/shell/`). Picker lấy token qua `fetchQuery` (key riêng, xoá khỏi cache ngay) nên 403 của Picker cũng toast qua cùng bộ đếm "đã báo" (T060). Quá 10 lần / 60 s / user → 429 `rate_limited` + `Retry-After`; bộ đếm trong bộ nhớ theo từng instance (T060). Trả `{ accessToken, expiresAt, developerKey, appId }`; mọi phản hồi `no-store`.
- Trình duyệt nạp `https://apis.google.com/js/api.js` **chỉ khi bấm** (không bao giờ ở demo), `gapi.load("picker")`, mở `DocsView` chỉ Docs / Sheets / Slides, không thư mục, một file, `setOAuthToken` + `setDeveloperKey` + **`setAppId(project number)`**. Với `drive.file`, file người dùng chọn qua Picker được cấp quyền cho app; `appId` sai thì Picker vẫn chọn được nhưng server đọc file bị 403 / 404 → 404 `invalid_target` (403 có log riêng để dễ nhận ra).
- `POST /api/files/attach` → `attachFile` (`src/modules/docs/services/server/drive-files.ts`) → `attachDriveShortcut` (`src/modules/docs/services/server/drive-shortcuts.ts`), một hạn 10 s: `files.get` file đích (`supportsAllDrives`) → phải là Docs / Sheets / Slides chưa vào thùng rác → đã nằm trong thư mục đích, hoặc đã có lối tắt cùng `targetId` trong thư mục (`files.list` với `mimeType=<shortcut> and shortcutDetails.targetId='…' and trashed=false`, `fields=files(id,parents)`, rồi lọc `parents` trong code: Drive trả 400 `Invalid Value` nếu gộp `shortcutDetails.targetId` với `'<thư mục>' in parents` trong cùng `q`, đã kiểm thật 2026-11-28) → 409 `already_attached` → `files.create` lối tắt (`mimeType` `application/vnd.google-apps.shortcut`, `shortcutDetails.targetId`, `parents: [thư mục dự án | không gian]`, tên = tên file đích, `appProperties.taskeoTargetKind = doc|sheet|slide`). Thư mục còn null thì tạo bù như T017.
- **File gốc giữ nguyên chỗ**, Taskeo không đổi quyền chia sẻ. Lối tắt nằm trong thư mục Taskeo nên cũng thấy trên Drive.
- Liệt kê: Drive `q` không lọc được theo `shortcutDetails.targetMimeType`, nên lọc loại dùng `appProperties.taskeoTargetKind` (với `drive.file`, mọi lối tắt app thấy đều do app tạo): `(mimeType='<loại>' or (mimeType='<shortcut>' and appProperties has { key='taskeoTargetKind' and value='<loại>' }))`; server lọc lại theo `targetMimeType` sau khi ánh xạ. URL mở = `docs.google.com/{document|spreadsheets|presentation}/d/<targetId>/edit`; item có `shortcut: true`, `modifiedAt` là lúc gắn. Giao diện ghi nhãn "Đã gắn".
- **Bỏ gắn (T035):** `DELETE /api/files/[id]` → `unlinkFile` (`src/modules/docs/services/server/drive-files.ts`) → `unlinkDriveShortcut` (`src/modules/docs/services/server/drive-shortcuts.ts`), hạn 10 s: `files.get` (`id,mimeType,parents,trashed`) → phải là lối tắt chưa vào thùng rác, có ít nhất một cha là thư mục không gian / dự án của user (404 / 403 quyền / sai điều kiện → 404, không sửa gì) → `files.update { trashed: true }`. Chỉ chuyển **lối tắt** vào thùng rác Drive (khôi phục được từ thùng rác, gắn lại cũng được vì tìm lối tắt có sẵn lọc `trashed=false`), file gốc không đổi; file do app tạo không có nút bỏ gắn. Cần quyền sửa lối tắt — với `drive.file` app sửa được vì chính app tạo lối tắt.
- **File gốc đã mất (T035):** `trashed=false` trong `q` chỉ áp lên lối tắt. Khi `GET /api/files` có `spaceId` / `projectId`, `checkShortcutTargets` (`src/modules/docs/services/server/drive-shortcut-targets.ts`) gọi `files.get` (`id,trashed`) cho id đích của từng lối tắt trong kết quả, tối đa 5 request cùng lúc, hạn riêng 5 s: `trashed` / 404 / 403 quyền → item có `targetMissing: true` (giao diện ghi "File gốc đã bị xoá", không mở được, vẫn bỏ gắn được); 403 rate limit / lỗi khác / quá hạn → không đặt cờ (fail-open), log một dòng tóm tắt. Danh sách không lọc (Tài liệu gần đây, `/docs`, Ctrl+K) không kiểm. Tốn thêm tối đa một `files.get` mỗi lối tắt mỗi lần tải danh sách theo phạm vi (query client có `staleTime`).
- Giới hạn đã biết: tên lối tắt không đổi theo file gốc; hai lần gắn đồng thời có thể tạo trùng; quá hạn sau khi đã tạo → gắn lại báo 409; trình chặn quảng cáo chặn `apis.google.com` → thông báo không tải được Picker. CSP cho `apis.google.com` / `docs.google.com` làm cùng T73.

### Lịch hôm nay từ Google Calendar (T020)

**Người dùng tự làm một lần (mỗi project Cloud):**

1. **APIs & Services → Library → Google Calendar API → Enable.** Thiếu bước này mọi `events.list` trả 403 `accessNotConfigured`: thẻ hiện khối lỗi và log một dòng, app không sập.
2. **OAuth consent screen → Data Access → Add or remove scopes**, thêm `https://www.googleapis.com/auth/calendar.readonly`, lưu. Thiếu scope ở consent screen → vòng OAuth của `connectGoogleCalendar` báo `invalid_scope`.

**Luồng xin quyền:**

- Thẻ "Lịch làm việc hôm nay" ở Tổng quan hiện nút **Kết nối Google Calendar** khi chưa có scope (`CalendarConnectPrompt`, `src/modules/dashboard/components/today-calendar-states.tsx`). Sidebar **không** có công tắc Calendar riêng: Google không thu hồi riêng một scope, hai công tắc sẽ cùng tắt một lúc nên dễ gây nhầm.
- Nút gửi form tới server action `connectGoogleCalendar` (`src/modules/auth/services/actions.ts`), cùng khuôn `connectGoogleDrive`: `buildIncrementalAuthorizationParams([calendarRead])` → `scope` gửi đi là `openid email profile …/calendar.readonly`, giữ `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`; `login_hint` = email trong phiên; `redirectTo` chỉ nhận đường dẫn nội bộ.
- `getViewer()` trả `calendarConnected` (chỉ boolean). Hai cờ `driveConnected` / `calendarConnected` đọc `Account.scope` **một lần** qua `getGoogleConnections` (`src/core/google/granted-scopes.ts`) — layout cần cả hai ở mỗi lần render.
- **Granular consent:** bỏ tick ô Calendar ở màn đồng ý → `Account.scope` không có scope → thẻ vẫn hiện lời mời, không lỗi.
- **Ngắt kết nối:** một công tắc duy nhất ở sidebar cho **mọi** quyền Google (`google-switch.tsx`), vì Google không thu hồi riêng từng scope — `disconnectGoogleDrive` gỡ tất cả. Công tắc ở dạng "ngắt" khi đã cấp `drive.file` **hoặc** `calendar.readonly`, nên người chỉ bật Calendar từ thẻ lịch vẫn rút lại được ngay trong app (quyết định của người dùng khi review T020; trước đó công tắc chỉ theo `driveConnected` và họ phải tự gỡ ở trang Tài khoản Google). Nhãn và chữ hộp xác nhận theo đúng quyền đang có — hàm thuần `googleStatus` / `googleSwitchRow` / `googleDisconnectCopy` ở `google-status.ts`:

  | Quyền đang có | Tên hàng | Hộp xác nhận |
  |---|---|---|
  | chưa có gì | "Google Drive" (tắt, bấm → `connectGoogleDrive`) | — |
  | chỉ Drive | "Google Drive" | "Ngắt kết nối Google Drive?" |
  | chỉ Calendar | "Google Calendar" | "Ngắt kết nối Google Calendar?" |
  | cả hai | "Google Drive · Lịch" | "Ngắt kết nối Google?" |

  Khi chưa cấp quyền nào, công tắc vẫn là nút kết nối **Drive** như cũ; lời mời Calendar nằm ở thẻ lịch, không chuyển vào sidebar. Khối "Dung lượng Google" đọc riêng `driveConnected` (nó gọi Drive API).
- Chọn nhầm tài khoản: `guardSignIn` chặn và chuyển về `/?drive=wrong-account` — thông báo chỉ nói chọn sai tài khoản Google, không nêu Drive hay Calendar (`drive-notice.ts`).

**Cách chạy:**

- `GET /api/calendar/today?tz=` → `getTodayCalendarEvents` (`src/modules/calendar/services/server/calendar-events.ts`): `events.list` với `calendarId: "primary"`, `singleEvents: true`, `orderBy: "startTime"` (**`orderBy` chỉ hợp lệ khi `singleEvents: true`**, lệch thì Google trả 400), `showDeleted: false`, `maxResults = TODAY_EVENTS_LIMIT` (20), `fields` = `CALENDAR_EVENT_FIELDS`. Cùng khuôn Drive: kiểm scope trước (chưa có → 403 `calendar_not_connected`, **không** nạp `googleapis`), hạn tổng 10 s có huỷ request, lỗi / quá hạn → 502, log đúng một dòng `{ userId, error, status }`.
- **Biên ngày "hôm nay" theo múi giờ thiết bị**, không theo đồng hồ server (Vercel chạy UTC): client gửi tên múi giờ IANA (`Intl.DateTimeFormat().resolvedOptions().timeZone`) qua `?tz=`, server dựng cửa sổ 00:00 hôm nay → 00:00 hôm sau bằng `dayRangeInTimeZone` (`src/shared/utils/time-zone.ts`) và truyền `timeZone` cho `events.list`. Ngày chuyển giờ mùa hè chỉ dài 23 h, ngày quay lại 25 h — hàm suy offset tại chính mốc nửa đêm nên không giả định 24 h. `tz` thiếu / không dùng được / gửi lặp → `Asia/Ho_Chi_Minh`, route **không bao giờ** trả 400 (một múi giờ sai không đáng làm vỡ thẻ).
- Phương án bị loại: `calendars.get("primary")` lấy múi giờ lịch trước (2 request Google mỗi lần tải thẻ) và cửa sổ ±26 h rồi lọc theo `Schema$Events.timeZone` (1 request nhưng "hôm nay" vẫn tính theo đồng hồ server).
- **Chỉ lịch `primary`**. Thẻ hôm nay chỉ đọc trang đầu (thẻ chỉ hiện 20 dòng); lưới tuần / tháng đọc theo `nextPageToken` tối đa 8 trang (2000 sự kiện, T038). Không chọn lịch phụ.
- **Màu sự kiện là xấp xỉ:** `EVENT_COLOR_BY_ID` (`src/shared/utils/calendar-events.ts`) map 11 `colorId` chuẩn của Google sang hex; `colorId` vắng (sự kiện theo màu lịch) → màu brand. Khớp tuyệt đối thì phải gọi `colors.get` — thêm một request và một điểm lỗi 502 mỗi lần tải thẻ, trong khi màu chỉ dùng làm viền trái. **Không làm** (quyết định 2026-12-17): giữ màu xấp xỉ.
- Sự kiện cả ngày (`start.date`) → cột giờ in nhãn "Cả ngày"; sự kiện đã huỷ (`status: "cancelled"`), thiếu `id` hay thiếu mốc bắt đầu bị bỏ.
- Giao diện: thẻ ở Tổng quan (`src/modules/dashboard/components/today-calendar.tsx`), TanStack Query `staleTime` 5 phút, query key mang múi giờ + ngày nên sang ngày mới là key khác. Chỉ gọi API khi `configured` + đã cấp quyền; chế độ demo giữ `SAMPLE_EVENTS`. Chưa cache phía server, chưa rate limit (T73): mỗi lần tải lại trang Tổng quan (quá 5 phút hoặc QueryClient mới) là một `events.list`.
- Trang `/calendar` vẫn dùng dữ liệu mẫu — dòng T38.

### Đẩy hạn chót công việc lên Google Calendar (T030)

**Việc trên Google Cloud Console** (một lần mỗi project): **OAuth consent screen → Data Access → Add or remove scopes**, thêm `https://www.googleapis.com/auth/calendar.events` (sensitive), lưu. Thiếu bước này nút kết nối trong drawer báo `invalid_scope`. Google Calendar API đã bật từ T020.

- **Xin quyền:** drawer công việc (configured) hiện nút **Kết nối Google Calendar** khi chưa có `calendar.events` (`src/modules/tasks/components/task-calendar-section.tsx`). Form gửi tới server action `connectGoogleCalendarEvents` (`src/modules/auth/services/actions.ts`), xin **cả** `calendar.readonly` + `calendar.events` để thẻ / trang Lịch cũng chạy; `connectGoogleCalendar` cũ vẫn chỉ xin `calendar.readonly`. Ba action kết nối dùng chung hàm nội bộ `requestGoogleScopes` (không export: file `"use server"` biến hàm export thành action client gọi được, còn danh sách scope phải do server quyết). `getViewer()` thêm cờ `calendarEventsConnected` (boolean).
- **Scope:** `calendar.events` cho đọc / ghi sự kiện trên mọi lịch của người dùng; Taskeo chỉ ghi lịch `primary`. Không xin `…/auth/calendar` (toàn quyền). Ngắt kết nối như cũ: công tắc sidebar thu hồi **mọi** quyền.
- **Sự kiện:** cả ngày, `start.date` = hạn chót (ngày UTC của cột `dueDate`), `end.date` = hạn chót + 1 (Google exclusive), `summary` = tên công việc, `transparency: "transparent"` (không chặn rảnh / bận), `extendedProperties.private.taskeoTaskId`, `sendUpdates: "none"`. Body dựng ở `src/modules/tasks/services/calendar-task-event.ts`. Id sự kiện **xác định theo công việc** (T031): SHA-256 của `taskeo-task-event:<userId>:<taskId>`, 16 byte đầu → base32hex 26 ký tự; sự kiện tạo trước T031 giữ id ngẫu nhiên đã lưu cho tới khi mất.
- **Ghi:** `src/modules/tasks/services/server/calendar-task-events.ts` (`upsertTaskCalendarEvent` / `patchTaskCalendarEvent` / `deleteTaskCalendarEvent`), cùng khuôn đọc lịch: kiểm scope trước khi nạp `googleapis`, `retry: false`, hạn tổng 10 s (patch → insert chung một hạn), không bao giờ ném, log một dòng `{ userId, op, error, status }` — không title, không id sự kiện. Patch trả 404 / 410 hoặc `status: "cancelled"` = sự kiện đã mất. **Bật** (`upsertTaskCalendarEvent`): patch id đã lưu; mất → patch-khôi phục id xác định với `status: "confirmed"` (hồi sinh sự kiện đã xoá của chính công việc này) → 404 / 410 / vẫn huỷ → `events.insert` id đó → 409 (lần gọi trước đã tạo nhưng quá hạn, hoặc request song song) → patch-khôi phục thêm một lần, vẫn không được → lỗi. Nhờ id cố định, bấm lại sau khi insert quá hạn không sinh sự kiện thứ hai. **Đồng bộ** (`patchTaskCalendarEvent`) không gửi `status`: sự kiện người dùng tự xoá trên Google không bị hồi sinh, chỉ bỏ `calendarEventId`.
- **Điều phối DB:** `src/modules/tasks/services/server/task-calendar.ts`. Ghi `calendarEventId` có điều kiện trên giá trị đã đọc (+ `dueDate IS NOT NULL` khi bật), thua đua thì xoá sự kiện vừa tạo. Đồng bộ khi sửa / xoá công việc là best-effort với hạn ngắn **4 s** (`CALENDAR_SYNC_TIMEOUT_MS`): đổi tên / hạn → `events.patch`; bỏ hạn chót → xoá sự kiện và luôn bỏ `calendarEventId` (xoá lỗi thì sự kiện có thể còn, log warn); xoá công việc → xoá sự kiện. Tắt công tắc khi token đã bị thu hồi vẫn được (DB bỏ id, sự kiện có thể còn, log warn).
- **Xoá không gian** (T031): `DELETE /api/spaces/[id]` → `deleteSpaceWithCalendarEvents` đọc trước công việc có `calendarEventId` (lọc `userId`), xoá không gian (cascade), rồi xoá sự kiện best-effort **ở việc nền sau response** (`keepAliveAfterResponse`, T126; song song với việc gỡ thư mục Drive của không gian, response 204 không chờ) theo lô 5 song song, ngân sách tổng 8 s cho phần gọi Google: hạn mỗi lời gọi = min(4 s, ngân sách còn lại), còn dưới 1 s thì dừng (phần gọi Google không vượt 8 s); lỗi / bỏ dở → một dòng log `{ userId, spaceId, op: "delete-space", failed, skipped }`, kết quả route không đổi. Xoá **dự án** không đụng sự kiện: công việc ở lại với `projectId = null`.
- **Giới hạn đã biết:** không đồng bộ ngược từ Google. Xoá không gian rất nhiều công việc bật lịch có thể bỏ dở phần quá ngân sách (sự kiện còn trên lịch, server log số lượng).

### Số thư chưa đọc từ Gmail (T096)

Thẻ Gmail ở Tổng quan hiện **số thư chưa đọc** của hộp thư đến và nút "Mở Gmail" (tab mới, `https://mail.google.com/mail/u/0/#inbox`).

- **Scope:** `https://www.googleapis.com/auth/gmail.labels`. Google xếp scope này vào nhóm *non-sensitive* (không cần xác minh OAuth; kiểm ngày 2026-12-22 ở trang Choose Gmail API scopes), khác `gmail.readonly` / `gmail.metadata` là *restricted*. Nó đủ cho `users.labels.get` (trang tham chiếu liệt kê nó trong các scope chấp nhận) nhưng **không** cho đọc tiêu đề, người gửi hay nội dung thư.
- **Gọi:** `GET /api/gmail/unread` → `users.labels.get({ userId: "me", id: "INBOX" })` lấy `messagesUnread` (`src/modules/gmail/services/server/gmail-unread.ts`, khuôn của `calendar-events.ts`: kiểm scope trước khi nạp `googleapis`, `retry: false`, hạn tổng 10 s, không ném, log một dòng không có `message`). Số thư không lưu vào DB; phía client cache 2 phút.
- **Xin quyền:** `connectGoogleGmail` (incremental authorization như `connectGoogleCalendar`), nút "Kết nối Gmail" ở thẻ. Thu hồi: công tắc Google ở sidebar vẫn thu hồi **mọi** quyền (tên hàng thêm "Gmail"); API báo 403 `gmail_not_connected` giữa phiên thì thẻ quay về lời mời và có toast.
- **Việc cần làm một lần trên Google Cloud** (không có thì lượt cấp quyền Gmail bị Google từ chối): bật **Gmail API** trong *APIs & Services → Library*, rồi *Data Access → Add or remove scopes* thêm `…/auth/gmail.labels`. Chưa bật API thì thẻ báo lỗi 502 (log có tên lỗi Google).
- Trang `/privacy` đã có mục "Quyền Gmail".

## Bảo mật token

- Token Google được mã hoá AES-256-GCM (`src/core/crypto.ts`) trước khi ghi DB, bằng cách bọc `linkAccount` của Prisma adapter.
- Client không cầm token. Ngoại lệ có chủ đích (T018): Google Picker chạy trên trình duyệt nên `GET /api/drive/picker-token` trả access token hiện tại (~1 giờ). Token này mang **mọi scope đã cấp** cho app (sau T020: `openid email profile drive.file calendar.readonly` nếu người dùng đã bật cả hai), không chỉ `drive.file`. Giảm thiểu: chỉ cấp khi đã có `drive.file`, chỉ lấy khi người dùng bấm "Chọn từ Google Drive", `Cache-Control: no-store`, không log, không lưu phía client.
- **Rủi ro T020 làm rộng thêm, đã cân nhắc và chấp nhận:** trước T020, token đó đọc được các file do app tạo (`drive.file`); sau T020, nếu người dùng đã bật Calendar thì nó đọc được **toàn bộ lịch** (`calendar.readonly`) trong ~1 giờ. Route `picker-token` chỉ gác theo `drive.file`, và **Google không cho thu hẹp scope của một token đã cấp**, nên các giảm thiểu ở trên không làm hẹp token. Sửa thật phải tách Calendar sang OAuth client / dòng `Account` riêng, hoặc bỏ việc xuất token ra trình duyệt — ngoài phạm vi T020, thuộc dòng T73 của sheet (cùng CSP).
