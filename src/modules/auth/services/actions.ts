"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { buildIncrementalAuthorizationParams } from "@/core/auth/google-tokens";
import { toSafeRedirectPath, withQueryParam } from "@/core/auth/redirect-path";
import { getApiUserId, isAuthConfigured } from "@/core/auth/session";
import { GOOGLE_ACCOUNT_ORDER } from "@/core/google/granted-scopes";
import { GOOGLE_SCOPES, type GoogleScope } from "@/core/google/scopes";
import type { TokenContext } from "@/core/crypto";
import { DRIVE_NOTICE_CODE } from "@/shared/utils/drive-notice";

/** Giá trị ô tick "Kết nối Google Drive luôn" được coi là bật; mọi giá trị khác là không tick. */
const CONNECT_DRIVE_ON = "on";

/**
 * Đăng nhập bằng Google.
 * - Demo / cấu hình thiếu → về "/"; không gọi Google.
 * - Ô tick `connectDrive` đúng bằng "on" → xin luôn drive.file trong lượt đăng nhập này
 *   (cùng offline + consent + include_granted_scopes); ngược lại chỉ xin scope đăng nhập như cũ.
 */
export async function signInWithGoogle(formData: FormData) {
  if (!isAuthConfigured()) redirect("/");
  const { signIn } = await import("@/core/auth/auth");
  if (formData.get("connectDrive") === CONNECT_DRIVE_ON) {
    await signIn("google", { redirectTo: "/" }, buildIncrementalAuthorizationParams([GOOGLE_SCOPES.drive]));
    return;
  }
  await signIn("google", { redirectTo: "/" });
}

/**
 * Khuôn chung của các action "kết nối": xin thêm `scopes` cho người dùng đang đăng nhập qua một
 * lượt đăng nhập Google (incremental authorization); events.signIn lưu scope mới vào Account.scope.
 * - Demo / cấu hình thiếu → "/"; chưa đăng nhập → "/login"; không gọi Google.
 * - login_hint = email trong phiên chỉ để Google chọn sẵn đúng tài khoản. Nếu người dùng vẫn chọn
 *   tài khoản khác, callback signIn (guardSignIn) từ chối, không ghi DB, và chuyển về
 *   "/?drive=wrong-account".
 * - redirectTo lấy từ form nên chỉ nhận đường dẫn nội bộ.
 * Không export: file "use server" biến mọi hàm export thành action gọi được từ client, còn danh
 * sách scope phải do server quyết định.
 */
async function requestGoogleScopes(formData: FormData, scopes: readonly GoogleScope[]): Promise<void> {
  const user = await getApiUserId();
  if (!user.ok) redirect(user.status === 401 ? "/login" : "/");

  const { auth, signIn } = await import("@/core/auth/auth");
  const email = (await auth())?.user?.email;
  await signIn(
    "google",
    { redirectTo: toSafeRedirectPath(formData.get("redirectTo")) },
    {
      ...buildIncrementalAuthorizationParams(scopes),
      ...(email ? { login_hint: email } : {}),
    },
  );
}

/**
 * Xin thêm quyền Google Drive (drive.file) cho người dùng đang đăng nhập (incremental authorization).
 * Đi qua một lượt đăng nhập Google; events.signIn lưu scope mới vào Account.scope.
 * - Demo / cấu hình thiếu → về "/"; chưa đăng nhập → "/login"; không gọi Google.
 * - login_hint = email trong phiên chỉ để Google chọn sẵn đúng tài khoản. Nếu người dùng vẫn
 *   chọn tài khoản khác, callback signIn (guardSignIn) từ chối, không ghi DB, và chuyển về
 *   "/?drive=wrong-account".
 * - redirectTo lấy từ form nên chỉ nhận đường dẫn nội bộ.
 */
export async function connectGoogleDrive(formData: FormData) {
  await requestGoogleScopes(formData, [GOOGLE_SCOPES.drive]);
}

/**
 * Xin thêm quyền Google Calendar (calendar.readonly) cho người dùng đang đăng nhập
 * (incremental authorization). Đi qua một lượt đăng nhập Google; events.signIn lưu scope mới
 * vào Account.scope.
 * - Demo / cấu hình thiếu → về "/"; chưa đăng nhập → "/login"; không gọi Google.
 * - login_hint = email trong phiên chỉ để Google chọn sẵn đúng tài khoản. Nếu người dùng vẫn
 *   chọn tài khoản khác, callback signIn (guardSignIn) từ chối, không ghi DB, và chuyển về
 *   "/?drive=wrong-account".
 * - redirectTo lấy từ form nên chỉ nhận đường dẫn nội bộ.
 * - Không có công tắc ngắt riêng cho Calendar (Google không thu hồi riêng một scope).
 *   `disconnectGoogleDrive` thu hồi **mọi** quyền Google của app, gồm cả Calendar. Công tắc ở
 *   sidebar (modules/auth/components/google-switch.tsx) ở dạng "ngắt" khi đã cấp drive.file **hoặc**
 *   calendar.readonly, nên người chỉ bật Calendar từ thẻ lịch vẫn rút lại được ngay trong app;
 *   nhãn và chữ hộp xác nhận theo đúng quyền đang có (google-status.ts).
 */
export async function connectGoogleCalendar(formData: FormData) {
  await requestGoogleScopes(formData, [GOOGLE_SCOPES.calendarRead]);
}

/**
 * Xin thêm quyền Gmail (gmail.labels) để thẻ Gmail đọc **số thư chưa đọc** của hộp thư đến (T096).
 * Cùng khuôn `connectGoogleCalendar` (incremental authorization, xem `requestGoogleScopes`). `gmail.labels`
 * không cho đọc tiêu đề / nội dung thư. Thu hồi: `disconnectGoogleDrive` rút **mọi** quyền Google của app.
 */
export async function connectGoogleGmail(formData: FormData) {
  await requestGoogleScopes(formData, [GOOGLE_SCOPES.gmailLabels]);
}

/**
 * Xin thêm quyền ghi lịch (calendar.events) để đẩy hạn chót công việc lên lịch `primary`
 * (incremental authorization, cùng khuôn `connectGoogleCalendar`, xem `requestGoogleScopes`).
 * - Xin **cả** calendar.readonly: nếu người dùng chưa từng bật đọc lịch thì sau lượt này thẻ lịch
 *   cũng chạy; nếu đã bật thì include_granted_scopes giữ nguyên, không mất quyền đọc.
 * - Không xin `…/auth/calendar` (toàn quyền) — chỉ cần tạo / sửa / xoá sự kiện.
 * - `connectGoogleCalendar` vẫn chỉ xin calendar.readonly; người chỉ xem lịch không bị hỏi quyền ghi.
 * - Thu hồi: như Calendar đọc, `disconnectGoogleDrive` rút **mọi** quyền Google của app.
 */
export async function connectGoogleCalendarEvents(formData: FormData) {
  await requestGoogleScopes(formData, [GOOGLE_SCOPES.calendarRead, GOOGLE_SCOPES.calendarEvents]);
}

/**
 * Kết quả ngắt kết nối:
 * - "disconnected": đã thu hồi ở Google (hoặc token đã hết hiệu lực / không còn token) và đã xoá DB.
 * - "disconnected-local": token không giải mã được nên chỉ xoá khỏi DB; quyền ở Google có thể còn.
 * - "failed": không đổi được trạng thái (lỗi đọc / ghi DB, Google từ chối, không có Account google).
 */
type DisconnectOutcome = "disconnected" | "disconnected-local" | "failed";

const DRIVE_NOTICE_BY_OUTCOME: Readonly<Record<DisconnectOutcome, string>> = {
  disconnected: DRIVE_NOTICE_CODE.disconnected,
  "disconnected-local": DRIVE_NOTICE_CODE.disconnectedLocal,
  failed: DRIVE_NOTICE_CODE.disconnectFailed,
};

/** Chỉ lấy tên lỗi; message có thể chứa token hoặc chi tiết nội bộ nên không bao giờ log. */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

/** Giải mã token đã lưu; lỗi (đổi khoá, dữ liệu hỏng) trả null và chỉ log tên lỗi. */
function tryDecrypt(
  decrypt: (payload: string, context: TokenContext) => string,
  encrypted: string,
  context: TokenContext,
  userId: string,
): string | null {
  try {
    return decrypt(encrypted, context);
  } catch (error: unknown) {
    console.error("[auth/disconnect] Không giải mã được token Google", { userId, error: errorName(error) });
    return null;
  }
}

type DisconnectModules = [
  typeof import("@/core/db"),
  typeof import("@/core/google/revoke"),
  typeof import("@/core/crypto"),
];

/** Nạp module và đọc Account google; lỗi (nạp module, DB) trả null và chỉ log tên lỗi. */
async function loadGoogleAccount(userId: string) {
  try {
    const modules: DisconnectModules = await Promise.all([
      import("@/core/db"),
      import("@/core/google/revoke"),
      import("@/core/crypto"),
    ]);
    const account = await modules[0].prisma.account.findFirst({
      where: { userId, provider: "google" },
      orderBy: GOOGLE_ACCOUNT_ORDER,
      select: { providerAccountId: true, refresh_token: true, access_token: true },
    });
    return { modules, account };
  } catch (error: unknown) {
    console.error("[auth/disconnect] Không đọc được Account Google", { userId, error: errorName(error) });
    return null;
  }
}

/**
 * Thu hồi quyền Google của user rồi xoá token trong Account google; trả `DisconnectOutcome`.
 * - Thu hồi thành công / token đã hết hiệu lực / Account không còn token → xoá DB, "disconnected".
 * - Có token nhưng không giải mã được (đổi khoá, dữ liệu hỏng) → không thu hồi được ở Google, chỉ
 *   xoá khỏi DB, "disconnected-local"; người dùng cần tự gỡ quyền của app ở trang tài khoản Google.
 * - Còn lại → "failed", không đổi DB.
 * Không ném: mọi lỗi (nạp module, đọc / ghi DB) thành "failed" và chỉ log `{ userId, error: error.name }`.
 * Lỗi ghi DB cũng thành "failed" (không để lan ra) để người dùng thấy thông báo "thử lại" thay vì
 * trang lỗi; bấm lại thì Google trả invalid_token → already-invalid → ghi lại được.
 */
async function revokeAndClearGoogleTokens(userId: string): Promise<DisconnectOutcome> {
  const loaded = await loadGoogleAccount(userId);
  if (!loaded?.account) return "failed";
  const { account } = loaded;
  const [{ prisma }, { selectRevokeTokenColumn, revokeGoogleToken, buildDisconnectedAccountUpdate }, { decrypt }] =
    loaded.modules;

  const selected = selectRevokeTokenColumn(account);
  const encrypted = selected?.encrypted ?? null;
  const token = selected
    ? tryDecrypt(
        decrypt,
        selected.encrypted,
        { userId, provider: "google", providerAccountId: account.providerAccountId, column: selected.column },
        userId,
      )
    : null;
  if (token) {
    const result = await revokeGoogleToken(token);
    if (result === "failed") return "failed";
  }
  const outcome: DisconnectOutcome = encrypted && !token ? "disconnected-local" : "disconnected";

  try {
    await prisma.account.update({
      where: { provider_providerAccountId: { provider: "google", providerAccountId: account.providerAccountId } },
      data: buildDisconnectedAccountUpdate(),
    });
    return outcome;
  } catch (error: unknown) {
    console.error("[auth/disconnect] Không ghi được trạng thái đã ngắt kết nối", { userId, error: errorName(error) });
    return "failed";
  }
}

/**
 * Ngắt kết nối Google Drive: thu hồi quyền ở Google (`oauth2.googleapis.com/revoke`) rồi xoá token
 * trong Account. Lưu ý: Google không thu hồi riêng một scope, nên việc này xoá **mọi** quyền của app
 * trên tài khoản Google đó (Drive, Calendar khi có, ở mọi thiết bị). Phiên Taskeo giữ nguyên.
 * - Demo / cấu hình thiếu → "/"; chưa đăng nhập → "/login".
 * - Ưu tiên refresh token, không có thì access token; giải mã ngay trước khi gửi, không log token.
 * - Thu hồi thành công hoặc token đã hết hiệu lực → xoá token, `scope` còn scope đăng nhập.
 *   Account không còn token → coi như đã ngắt (không gọi Google). Token không giải mã được → không
 *   thu hồi được ở Google, chỉ xoá khỏi DB. Lỗi khác hoặc không có Account google → không đổi DB.
 * - Về trang cũ (`redirectTo`, chỉ đường dẫn nội bộ) kèm `?drive=disconnected` (đã thu hồi),
 *   `?drive=disconnected-local` (chỉ xoá DB, cần gỡ quyền ở trang tài khoản Google) hoặc
 *   `?drive=disconnect-failed`.
 */
export async function disconnectGoogleDrive(formData: FormData) {
  const user = await getApiUserId();
  if (!user.ok) redirect(user.status === 401 ? "/login" : "/");

  const outcome = await revokeAndClearGoogleTokens(user.userId);

  refresh();
  // redirect ném NEXT_REDIRECT nên phải nằm ngoài mọi try/catch.
  redirect(withQueryParam(formData.get("redirectTo"), "drive", DRIVE_NOTICE_BY_OUTCOME[outcome]));
}

export async function signOutAction() {
  if (!isAuthConfigured()) redirect("/login");
  const { signOut } = await import("@/core/auth/auth");
  await signOut({ redirectTo: "/login" });
}
