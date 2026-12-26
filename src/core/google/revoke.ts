import "server-only";
import { GOOGLE_SIGN_IN_GRANTED_SCOPE } from "./scopes";

/**
 * Thu hồi quyền Google bằng `fetch` trực tiếp, không dùng `OAuth2Client.revokeToken` của thư viện: thư viện
 * gắn token vào query string và lỗi gaxios mang `config.url`, nên token dễ lọt vào log.
 */
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";

/** Thời gian chờ tối đa cho một lần gọi revoke. */
export const REVOKE_TIMEOUT_MS = 10_000;

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;

export type RevokeResult = "revoked" | "already-invalid" | "failed";

export interface StoredGoogleTokens {
  refresh_token: string | null;
  access_token: string | null;
}

export interface DisconnectedAccountUpdate {
  access_token: null;
  refresh_token: null;
  expires_at: null;
  scope: string;
}

/**
 * Refresh token trước (thu hồi nó huỷ cả access token), rồi access token; `null` nếu không có. Vào / ra là
 * ciphertext: chỉ decrypt ngay trước khi gửi.
 */
export function selectRevokeToken(account: StoredGoogleTokens): string | null {
  return selectRevokeTokenColumn(account)?.encrypted ?? null;
}

/** Như `selectRevokeToken` nhưng kèm tên cột, để giải mã đúng ngữ cảnh AAD của cột đó. */
export function selectRevokeTokenColumn(
  account: StoredGoogleTokens,
): { column: "refresh_token" | "access_token"; encrypted: string } | null {
  if (account.refresh_token) return { column: "refresh_token", encrypted: account.refresh_token };
  if (account.access_token) return { column: "access_token", encrypted: account.access_token };
  return null;
}

function isInvalidTokenBody(body: unknown): boolean {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return false;
  return (body as { error?: unknown }).error === "invalid_token";
}

/**
 * Phân loại phản hồi của endpoint revoke: 200 → `revoked`; 400 kèm `error: "invalid_token"` (token đã hết hạn
 * / đã bị thu hồi) → `already-invalid`; mọi trường hợp khác → `failed`.
 */
export function classifyRevokeResponse(status: number, body: unknown): RevokeResult {
  if (status === HTTP_OK) return "revoked";
  if (status === HTTP_BAD_REQUEST && isInvalidTokenBody(body)) return "already-invalid";
  return "failed";
}

/** Đọc body JSON; lỗi đọc hoặc parse trả `undefined` (sẽ được phân loại `failed`). */
async function readJsonBody(response: Response): Promise<unknown> {
  try {
    return JSON.parse(await response.text()) as unknown;
  } catch {
    return undefined;
  }
}

/** Huỷ body không cần đọc để giải phóng kết nối; lỗi khi huỷ bỏ qua (không ảnh hưởng kết quả). */
async function discardBody(response: Response): Promise<null> {
  try {
    await response.body?.cancel();
  } catch {
  }
  return null;
}

/** Chỉ lấy tên lỗi (TypeError, TimeoutError, AbortError…), không bao giờ lấy message. */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

/**
 * Thu hồi `token` (bản rõ); không bao giờ ném, mọi lỗi trả `failed`. Token chỉ nằm trong body form, không ở
 * URL; không log token / body / message.
 */
export async function revokeGoogleToken(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RevokeResult> {
  try {
    const response = await fetchImpl(GOOGLE_REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(REVOKE_TIMEOUT_MS),
    });
    // 200 là đủ để kết luận; body thành công không mang thông tin cần thiết nên huỷ luôn.
    const body = response.status === HTTP_OK ? await discardBody(response) : await readJsonBody(response);
    const result = classifyRevokeResponse(response.status, body);
    if (result === "failed") {
      console.error("[google/revoke] Thu hồi token thất bại", { status: response.status });
    }
    return result;
  } catch (error: unknown) {
    console.error("[google/revoke] Không gọi được Google để thu hồi token", {
      error: errorName(error),
    });
    return "failed";
  }
}

/** Dữ liệu cập nhật Account sau khi ngắt kết nối: xoá token, `scope` chỉ còn scope đăng nhập. */
export function buildDisconnectedAccountUpdate(): DisconnectedAccountUpdate {
  return {
    access_token: null,
    refresh_token: null,
    expires_at: null,
    scope: GOOGLE_SIGN_IN_GRANTED_SCOPE,
  };
}
