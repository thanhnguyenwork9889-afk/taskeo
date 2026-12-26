import "server-only";

export const GOOGLE_PROVIDER = "google";

/** Dữ liệu để quyết định có chặn gắn tài khoản OAuth vừa chọn vào user hiện tại không. */
export interface AccountLinkInput {
  /** Provider của tài khoản vừa đăng nhập (vd. "google"). */
  readonly provider: string;
  /** Id tài khoản bên provider vừa được chọn ở màn chọn tài khoản. */
  readonly providerAccountId: string;
  /** User của phiên hiện tại; `null` khi chưa đăng nhập. */
  readonly sessionUserId: string | null;
  /** `providerAccountId` của các Account google đang gắn với user của phiên. */
  readonly userGoogleAccountIds: readonly string[];
  /** Tài khoản vừa chọn đã có dòng `Account` trong DB (gắn với bất kỳ user nào). */
  readonly selectedAccountExists: boolean;
}

/**
 * Đang có phiên mà chọn tài khoản chưa liên kết thì Auth.js tự `linkAccount`, không hỏi; chặn khi user đã có
 * Account google với id khác.
 * Tài khoản đã có trong DB thì Auth.js tự xử lý nên không chặn ở đây.
 */
export function shouldBlockAccountLink(input: AccountLinkInput): boolean {
  if (input.sessionUserId === null || input.sessionUserId === "") return false;
  if (input.provider !== GOOGLE_PROVIDER) return false;
  if (input.selectedAccountExists) return false;
  return input.userGoogleAccountIds.some((id) => id !== input.providerAccountId);
}
