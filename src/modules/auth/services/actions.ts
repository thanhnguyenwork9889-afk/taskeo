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

/** Đăng nhập bằng Google. - Demo / cấu hình thiếu → về "/"; không gọi Google. */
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
 * Khuôn chung của các action "kết nối": xin thêm `scopes` cho người dùng đang đăng nhập qua một lượt đăng
 * nhập Google (incremental authorization); events.signIn lưu scope mới vào Account.scope.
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

/** Xin thêm quyền Google Drive (drive.file) cho người dùng đang đăng nhập (incremental authorization). */
export async function connectGoogleDrive(formData: FormData) {
  await requestGoogleScopes(formData, [GOOGLE_SCOPES.drive]);
}

/**
 * Xin thêm quyền Google Calendar (calendar.readonly) cho người dùng đang đăng nhập (incremental
 * authorization).
 */
export async function connectGoogleCalendar(formData: FormData) {
  await requestGoogleScopes(formData, [GOOGLE_SCOPES.calendarRead]);
}

/** Xin thêm quyền Gmail (gmail.labels) để thẻ Gmail đọc số thư chưa đọc của hộp thư đến. */
export async function connectGoogleGmail(formData: FormData) {
  await requestGoogleScopes(formData, [GOOGLE_SCOPES.gmailLabels]);
}

/**
 * Xin thêm quyền ghi lịch (calendar.events) để đẩy hạn chót công việc lên lịch `primary` (incremental
 * authorization, cùng khuôn `connectGoogleCalendar`, xem `requestGoogleScopes`).
 */
export async function connectGoogleCalendarEvents(formData: FormData) {
  await requestGoogleScopes(formData, [GOOGLE_SCOPES.calendarRead, GOOGLE_SCOPES.calendarEvents]);
}

/**
 * Kết quả ngắt kết nối: - "disconnected": đã thu hồi ở Google (hoặc token đã hết hiệu lực / không còn token)
 * và đã xoá DB. - "disconnected-local": token không giải mã được nên chỉ xoá khỏi DB.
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
 * Thu hồi quyền Google của user rồi xoá token trong Account google; trả `DisconnectOutcome`. - Thu hồi thành
 * công / token đã hết hiệu lực / Account không còn token → xoá DB, "disconnected".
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
 * Ngắt kết nối Google Drive: thu hồi quyền ở Google (`oauth2.googleapis.com/revoke`) rồi xoá token trong
 * Account.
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
