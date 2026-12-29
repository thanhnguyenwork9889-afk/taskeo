import { DRIVE_NOTICE_LABEL } from "@/shared/constants/labels";

/**
 * Tham số URL server gắn để báo kết quả thao tác Google Drive: callback signIn khi từ chối tài khoản Google,
 * action ngắt kết nối Drive.
 */
export const DRIVE_NOTICE_PARAM = "drive";

/**
 * Mã `?drive=` mà server gắn vào URL; nguồn duy nhất cho cả bên gắn (callback signIn ở `core/auth`, server
 * action ở `modules/auth`) lẫn bên đọc (`DRIVE_NOTICES` dưới đây).
 * - `wrongAccount`: callback signIn từ chối vì chọn tài khoản Google khác.
 * - `disconnected`: ngắt kết nối thành công, đã thu hồi quyền ở Google.
 * - `disconnectFailed`: ngắt kết nối thất bại, chưa xoá gì.
 * - `disconnectedLocal`: đã xoá kết nối ở Zest Desk nhưng không thu hồi được quyền ở Google (ví dụ token không
 *   giải mã được), người dùng phải tự gỡ quyền ở trang tài khoản Google.
 */
export const DRIVE_NOTICE_CODE = {
  wrongAccount: "wrong-account",
  disconnected: "disconnected",
  disconnectFailed: "disconnect-failed",
  disconnectedLocal: "disconnected-local",
} as const;

type DriveNoticeCode = (typeof DRIVE_NOTICE_CODE)[keyof typeof DRIVE_NOTICE_CODE];

/** Câu thông báo (`DRIVE_NOTICE_LABEL`) theo từng mã. */
const DRIVE_NOTICES: Readonly<Record<DriveNoticeCode, string>> = {
  [DRIVE_NOTICE_CODE.wrongAccount]: DRIVE_NOTICE_LABEL.wrongAccount,
  [DRIVE_NOTICE_CODE.disconnected]: DRIVE_NOTICE_LABEL.disconnected,
  [DRIVE_NOTICE_CODE.disconnectFailed]: DRIVE_NOTICE_LABEL.disconnectFailed,
  [DRIVE_NOTICE_CODE.disconnectedLocal]: DRIVE_NOTICE_LABEL.disconnectedLocal,
};

/** Đường dẫn gốc kèm `?drive=<mã>`: nơi server chuyển về để trang hiện thông báo (rồi tự bỏ tham số). */
export function driveNoticeRedirect(code: DriveNoticeCode): string {
  return `/?${DRIVE_NOTICE_PARAM}=${code}`;
}

/** Đủ cho cả URLSearchParams lẫn ReadonlyURLSearchParams của next/navigation. */
interface ReadableSearchParams {
  get(name: string): string | null;
  toString(): string;
}

/** Câu thông báo ứng với `?drive=…`, hoặc null nếu không có / giá trị lạ. */
export function driveNoticeFromParams(params: Pick<ReadableSearchParams, "get">): string | null {
  const value = params.get(DRIVE_NOTICE_PARAM);
  if (!value || !Object.hasOwn(DRIVE_NOTICES, value)) return null;
  return DRIVE_NOTICES[value as DriveNoticeCode];
}

/** Query string mới không còn `key`: "" khi rỗng, ngược lại bắt đầu bằng "?". */
export function searchWithout(params: ReadableSearchParams, key: string): string {
  const next = new URLSearchParams(params.toString());
  next.delete(key);
  const query = next.toString();
  return query ? `?${query}` : "";
}

/** Đường dẫn nội bộ để `router.replace` sau khi bỏ tham số `drive`: `pathname` + query còn lại. */
export function cleanedLocation(pathname: string, params: ReadableSearchParams): string {
  return internalLocation(pathname, searchWithout(params, DRIVE_NOTICE_PARAM));
}

/**
 * `pathname` (đã qua guard) + `search` cho sẵn ("" hoặc chuỗi bắt đầu bằng "?") → đường dẫn nội bộ an toàn để
 * đưa vào `router.replace` / `router.push`.
 */
export function internalLocation(pathname: string, search: string): string {
  return `${isSafeInternalPath(pathname) ? pathname : "/"}${search}`;
}

// Ký tự điều khiển (C0 + DEL): trình duyệt bỏ "\t", "\n", "\r" khỏi URL, nên "/\t/evil.com" thành
// "//evil.com".
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

function isSafeInternalPath(pathname: string): boolean {
  return (
    pathname.startsWith("/") && !pathname.startsWith("//") && !pathname.startsWith("/\\") && !CONTROL_CHARS.test(pathname)
  );
}
