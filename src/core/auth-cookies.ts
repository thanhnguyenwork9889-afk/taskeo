/**
 * Tên cookie phiên (database session) của Auth.js, thứ tự = ưu tiên: `__Secure-` (https) trước, không tiền tố
 * (http) sau.
 */
export const AUTH_SESSION_COOKIE_NAMES = ["__Secure-authjs.session-token", "authjs.session-token"] as const;
