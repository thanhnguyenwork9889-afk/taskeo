import "server-only";
import type { Account } from "next-auth";
import type { AdapterAccount } from "next-auth/adapters";
import { encrypt, encryptOptional, type TokenColumn, type TokenContext } from "@/core/crypto";
import type { GoogleScope } from "@/core/google/oauth/scopes";

/**
 * Tham số ủy quyền Google cho đăng nhập giai đoạn 1.
 * - scope: chỉ scope đăng nhập; Drive / Calendar xin thêm sau (incremental authorization), xem
 *   core/google/oauth/scopes.ts.
 * - access_type=offline: bắt buộc để Google trả refresh token.
 * - prompt=consent: Google chỉ trả refresh token khi người dùng thấy màn hình đồng ý; ép consent để lần đăng
 *   nhập lại cũng nhận refresh token mới (tránh token cũ / bị thu hồi).
 * - include_granted_scopes=true: giữ các scope đã cấp trước đó khi xin thêm.
 */
export const GOOGLE_AUTHORIZATION_PARAMS = {
  scope: "openid email profile",
  access_type: "offline",
  prompt: "consent",
  include_granted_scopes: "true",
} as const satisfies Record<string, string>;

type GoogleAuthorizationParams = {
  readonly [K in keyof typeof GOOGLE_AUTHORIZATION_PARAMS]: string;
};

/**
 * Tham số ủy quyền khi xin thêm scope (incremental authorization), dùng làm tham số thứ ba của
 * `signIn("google", options, params)`.
 */
export function buildIncrementalAuthorizationParams(
  extra: readonly GoogleScope[],
): GoogleAuthorizationParams {
  const scopes = [...GOOGLE_AUTHORIZATION_PARAMS.scope.split(" "), ...extra];
  return {
    ...GOOGLE_AUTHORIZATION_PARAMS,
    scope: [...new Set(scopes)].join(" "),
  };
}

/** Trả bản sao account với access/refresh/id token đã mã hoá (không mutate input). */
export function encryptAdapterAccountTokens(account: AdapterAccount): AdapterAccount {
  const context = (column: TokenColumn): TokenContext => ({
    userId: account.userId,
    provider: account.provider,
    providerAccountId: account.providerAccountId,
    column,
  });
  return {
    ...account,
    access_token: encryptOptional(account.access_token, context("access_token")) ?? undefined,
    refresh_token: encryptOptional(account.refresh_token, context("refresh_token")) ?? undefined,
    id_token: encryptOptional(account.id_token, context("id_token")) ?? undefined,
  };
}

interface ReSignInTokenUpdate {
  access_token: string;
  refresh_token?: string | null;
  id_token?: string | null;
  expires_at?: number;
  scope?: string;
}

/**
 * Dữ liệu cập nhật Account khi đăng nhập lại; `null` nếu không có gì để lưu. Key vắng thì không đưa vào, để
 * không ghi đè refresh token cũ trong DB.
 */
export function buildReSignInTokenUpdate(account: Account | null, userId: string): ReSignInTokenUpdate | null {
  if (!account || account.provider !== "google" || !account.access_token) return null;
  const context = (column: TokenColumn): TokenContext => ({
    userId,
    provider: account.provider,
    providerAccountId: account.providerAccountId,
    column,
  });
  return {
    access_token: encrypt(account.access_token, context("access_token")),
    ...(account.refresh_token ? { refresh_token: encryptOptional(account.refresh_token, context("refresh_token")) } : {}),
    ...(account.id_token ? { id_token: encryptOptional(account.id_token, context("id_token")) } : {}),
    ...(account.expires_at ? { expires_at: account.expires_at } : {}),
    ...(account.scope ? { scope: account.scope } : {}),
  };
}
