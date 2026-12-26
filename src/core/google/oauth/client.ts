import "server-only";
// Không import `googleapis` ở đây: gói đó nạp hàng trăm API, chậm hơn nhiều so với riêng thư viện auth.
import { OAuth2Client, type Credentials } from "google-auth-library";
import { prisma } from "@/core/db";
import { decrypt, encrypt, isLegacyPayload, type TokenColumn, type TokenContext } from "@/core/crypto";
import { keepAliveAfterResponse } from "../after-response";
import { isInvalidGrantError } from "../drive-errors";
import { GOOGLE_ACCOUNT_ORDER } from "./granted-scopes";
import { buildDisconnectedAccountUpdate } from "./revoke";

export class GoogleNotConnectedError extends Error {
  constructor() {
    super("Tài khoản chưa kết nối Google hoặc thiếu refresh token. Hãy đăng nhập lại.");
    this.name = "GoogleNotConnectedError";
  }
}

/**
 * Timeout (ms) cho mỗi request HTTP của OAuth2 client, gồm cả request refresh token. Lưu ý:
 * google-auth-library vẫn tự retry request refresh, nên timeout áp lên từng lần thử; hạn tổng do nơi gọi đặt.
 */
export const GOOGLE_HTTP_TIMEOUT_MS = 10_000;

/** Ngữ cảnh AAD của một token Google đã lưu: gắn ciphertext với đúng người dùng, tài khoản và cột. */
function googleTokenContext(userId: string, providerAccountId: string, column: TokenColumn): TokenContext {
  return { userId, provider: "google", providerAccountId, column };
}

/**
 * Ciphertext `refresh_token` mà client này biết DB đang giữ. Chỉ ghi khi DB còn đúng giá trị đó, để không ghi
 * token / scope trở lại sau khi user đã ngắt hoặc kết nối lại.
 */
interface RefreshPin {
  refresh: string;
}

interface LegacyUpgradeInput {
  /** Giá trị đã lưu trong DB (ciphertext) ngay lúc đọc. */
  stored: { access_token: string | null; refresh_token: string | null };
  /** Bản rõ đã giải mã từ `stored`. */
  accessToken: string | undefined;
  refreshToken: string;
}

/** Có cột token nào còn ở định dạng cũ `v1` (không có AAD) không. */
function hasLegacyTokens(stored: LegacyUpgradeInput["stored"]): boolean {
  return [stored.access_token, stored.refresh_token].some((value) => Boolean(value) && isLegacyPayload(value as string));
}

/** Mã hoá lại token còn ở định dạng cũ `v1` thành `v2` ngay lần dùng đầu tiên sau khi deploy. */
async function upgradeLegacyTokens(
  userId: string,
  providerAccountId: string,
  input: LegacyUpgradeInput,
  pin: RefreshPin,
): Promise<void> {
  const { stored, accessToken, refreshToken } = input;
  if (!stored.refresh_token) return;
  const upgradeAccess = Boolean(stored.access_token && accessToken && isLegacyPayload(stored.access_token));
  const upgradeRefresh = isLegacyPayload(stored.refresh_token);
  if (!upgradeAccess && !upgradeRefresh) return;
  const newRefresh = upgradeRefresh
    ? encrypt(refreshToken, googleTokenContext(userId, providerAccountId, "refresh_token"))
    : undefined;
  const { count } = await prisma.account.updateMany({
    where: {
      provider: "google",
      providerAccountId,
      refresh_token: pin.refresh,
      ...(stored.access_token ? { access_token: stored.access_token } : {}),
    },
    data: {
      ...(newRefresh ? { refresh_token: newRefresh } : {}),
      ...(upgradeAccess && accessToken
        ? { access_token: encrypt(accessToken, googleTokenContext(userId, providerAccountId, "access_token")) }
        : {}),
    },
  });
  if (count > 0 && newRefresh) pin.refresh = newRefresh;
}

/** Lưu token mới mỗi khi thư viện tự refresh; ghim theo `pin` (xem `RefreshPin`). */
async function persistTokens(userId: string, providerAccountId: string, tokens: Credentials, pin: RefreshPin) {
  const newRefresh = tokens.refresh_token
    ? encrypt(tokens.refresh_token, googleTokenContext(userId, providerAccountId, "refresh_token"))
    : undefined;
  const { count } = await prisma.account.updateMany({
    where: { provider: "google", providerAccountId, refresh_token: pin.refresh },
    data: {
      ...(tokens.access_token
        ? { access_token: encrypt(tokens.access_token, googleTokenContext(userId, providerAccountId, "access_token")) }
        : {}),
      ...(newRefresh ? { refresh_token: newRefresh } : {}),
      ...(tokens.expiry_date ? { expires_at: Math.floor(tokens.expiry_date / 1000) } : {}),
      ...(tokens.scope ? { scope: tokens.scope } : {}),
    },
  });
  if (count > 0 && newRefresh) pin.refresh = newRefresh;
}

/**
 * `persistTokens` không bao giờ ném. Chỉ log `error.name`: message của Prisma / gaxios có thể chứa token hoặc
 * ciphertext.
 */
async function saveRefreshedTokens(
  userId: string,
  providerAccountId: string,
  tokens: Credentials,
  pin: RefreshPin,
): Promise<void> {
  try {
    await persistTokens(userId, providerAccountId, tokens, pin);
  } catch (error: unknown) {
    console.error("Không lưu được token Google đã refresh", {
      userId,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

/**
 * `400 invalid_grant` (gỡ quyền, đổi mật khẩu, hết hạn) → xoá token để user thấy lại lời mời kết nối.
 * So `where` với ciphertext đã đọc (không encrypt lại: IV ngẫu nhiên) để không xoá token user vừa kết nối
 * lại. Chỉ log `error.name`.
 */
async function clearRevokedGoogleTokens(
  userId: string,
  providerAccountId: string,
  encryptedRefreshToken: string,
): Promise<void> {
  try {
    const { count } = await prisma.account.updateMany({
      where: { provider: "google", providerAccountId, refresh_token: encryptedRefreshToken },
      data: buildDisconnectedAccountUpdate(),
    });
    if (count === 0) return;
    console.warn("[google] Refresh token bị Google thu hồi, đã ngắt kết nối", {
      userId,
      error: "invalid_grant",
    });
  } catch (error: unknown) {
    console.error("[google] Không xoá được token Google đã bị thu hồi", {
      userId,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
}

/** Lỗi `401` từ một request API (không phải request tới token endpoint). */
function isApiUnauthorizedError(error: unknown, tokenUrl: string): boolean {
  if (field(error, "status") !== 401) return false;
  const url = field(field(error, "config"), "url");
  if (typeof url !== "string" && !(url instanceof URL)) return false;
  return String(url).split("?")[0] !== tokenUrl;
}

/**
 * OAuth2 client của Google theo user, chỉ dùng phía server. Thư viện tự refresh access token khi hết hạn;
 * sự kiện "tokens" lưu token mới vào DB.
 */
export async function getGoogleAuth(userId: string) {
  const account = await prisma.account.findFirst({
    where: { userId, provider: "google" },
    orderBy: GOOGLE_ACCOUNT_ORDER,
  });
  if (!account?.refresh_token) throw new GoogleNotConnectedError();

  const client = new OAuth2Client({
    clientId: process.env.AUTH_GOOGLE_ID,
    clientSecret: process.env.AUTH_GOOGLE_SECRET,
    transporterOptions: { timeout: GOOGLE_HTTP_TIMEOUT_MS },
  });
  const accessToken = account.access_token
    ? decrypt(account.access_token, googleTokenContext(userId, account.providerAccountId, "access_token"))
    : undefined;
  const refreshToken = decrypt(account.refresh_token, googleTokenContext(userId, account.providerAccountId, "refresh_token"));
  const pin: RefreshPin = { refresh: account.refresh_token };
  if (hasLegacyTokens(account)) {
    void keepAliveAfterResponse(
      () => upgradeLegacyTokens(userId, account.providerAccountId, { stored: account, accessToken, refreshToken }, pin),
      "[google][upgrade]",
    );
  }
  client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
    expiry_date: account.expires_at ? account.expires_at * 1000 : undefined,
  });

  client.on("tokens", (tokens) => {
    void keepAliveAfterResponse(
      () => saveRefreshedTokens(userId, account.providerAccountId, tokens, pin),
      "[google][tokens]",
    );
  });

  // Interceptor luôn ném lại lỗi gốc; chỉ 401 mới refresh (403 thì không, nên không dùng
  // `forceRefreshOnFailure`).
  // Nâng google-auth-library / gaxios phải kiểm lại thứ tự interceptor so với retry.
  const encryptedRefreshToken = account.refresh_token;
  const tokenUrl = client.endpoints.oauth2TokenUrl.toString();
  let clearing: Promise<void> | undefined;
  client.transporter.interceptors.response.add({
    rejected: (error) => {
      if (isInvalidGrantError(error)) {
        // `keepAliveAfterResponse` không bao giờ reject (tự log lỗi của việc xoá) và đăng ký với `after()` để
        // việc ghi DB sống sau khi response trả về mà vẫn không chặn.
        clearing ??= keepAliveAfterResponse(
          () => clearRevokedGoogleTokens(userId, account.providerAccountId, encryptedRefreshToken),
          "Không xoá được token Google đã bị thu hồi",
        );
      } else if (isApiUnauthorizedError(error, tokenUrl)) {
        client.setCredentials({ ...client.credentials, expiry_date: undefined });
      }
      throw error;
    },
  });

  return client;
}
