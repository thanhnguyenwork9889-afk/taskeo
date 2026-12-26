/**
 * Tên cookie phiên (database session) của Auth.js, thứ tự = ưu tiên: `__Secure-` (https) trước, không tiền tố
 * (http) sau. Phải khớp mặc định Auth.js (khoá bằng auth-cookies.test.ts): cấu hình `cookies` hay
 * `useSecureCookies` ở core/auth/auth.ts mà không sửa ở đây thì proxy và bộ chặn gắn tài khoản không thấy phiên.
 */
export const AUTH_SESSION_COOKIE_NAMES = ["__Secure-authjs.session-token", "authjs.session-token"] as const;
