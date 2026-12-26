import { LOGIN_ERROR_LABEL } from "@/shared/constants/labels";

/** Tham số Auth.js gắn vào `/login` khi một lượt đăng nhập không thành (`pages.signIn` / `pages.error`). */
export const LOGIN_ERROR_PARAM = "error";

/** Câu thông báo theo mã lỗi của Auth.js; mã khác dùng câu chung. */
const LOGIN_ERRORS: Readonly<Record<string, string>> = {
  // Người dùng bấm Huỷ ở màn hình đồng ý của Google (`error=access_denied`), hoặc Google trả lỗi.
  OAuthCallbackError: LOGIN_ERROR_LABEL.cancelled,
  AccessDenied: LOGIN_ERROR_LABEL.denied,
  OAuthAccountNotLinked: LOGIN_ERROR_LABEL.notLinked,
};

/** Câu báo cho `?error=…`. Giá trị từ URL không bao giờ được hiện lại; mã lạ hoặc lặp → câu chung. */
export function loginErrorMessage(value: string | string[] | undefined): string | null {
  if (value === undefined || value === "") return null;
  if (typeof value !== "string" || !Object.hasOwn(LOGIN_ERRORS, value)) return LOGIN_ERROR_LABEL.generic;
  return LOGIN_ERRORS[value];
}
