import "server-only";
import { google, type Auth } from "googleapis";
import { prisma } from "@/core/db";
import { decrypt, encrypt, isLegacyPayload, type TokenColumn, type TokenContext } from "@/core/crypto";
import { keepAliveAfterResponse } from "./after-response";
import { isInvalidGrantError } from "./drive-errors";
import { GOOGLE_ACCOUNT_ORDER } from "./granted-scopes";
import { buildDisconnectedAccountUpdate } from "./revoke";

export class GoogleNotConnectedError extends Error {
  constructor() {
    super("Tài khoản chưa kết nối Google hoặc thiếu refresh token. Hãy đăng nhập lại.");
    this.name = "GoogleNotConnectedError";
  }
}

/**
 * Timeout (ms) cho mỗi request HTTP của OAuth2 client, gồm cả request refresh token.
 * Lưu ý: google-auth-library vẫn tự retry request refresh, nên timeout áp lên từng lần thử;
 * hạn tổng do nơi gọi đặt.
 */
export const GOOGLE_HTTP_TIMEOUT_MS = 10_000;

/** Ngữ cảnh AAD của một token Google đã lưu (T086): gắn ciphertext với đúng người dùng, tài khoản và cột. */
function googleTokenContext(userId: string, providerAccountId: string, column: TokenColumn): TokenContext {
  return { userId, provider: "google", providerAccountId, column };
}

/**
 * Ciphertext `refresh_token` mà DB đang giữ theo hiểu biết của một client (đọc lúc tạo, cập nhật sau mỗi lần
 * chính client này ghi thành công). Mọi lần ghi token ghim `where` theo giá trị này (T086): người dùng vừa kết
 * nối lại, ngắt kết nối hay một request khác vừa đổi token thì 0 dòng được ghi, không đè giá trị mới hơn.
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

/**
 * Mã hoá lại token còn ở định dạng cũ `v1` thành `v2` ngay lần dùng đầu tiên sau khi deploy (T086). Ghi có điều
 * kiện theo đúng ciphertext đã đọc (`refresh_token`, và `access_token` nếu có): nếu app vừa refresh hay người
 * dùng vừa kết nối lại song song thì không đè giá trị mới hơn; 0 dòng được cập nhật là hợp lệ. Không làm gì khi
 * cả hai cột đã là `v2`.
 */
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

/**
 * Lưu token mới mỗi khi thư viện tự refresh (access token sống khoảng 1 giờ).
 * Chỉ ghi khi dòng Account vẫn còn đúng `refresh_token` mà client này biết (`pin`): nếu người dùng đã ngắt kết
 * nối Drive (T012 xoá token về null) hay kết nối lại trong lúc refresh đang chạy, không ghi token / scope ngược
 * lại. 0 dòng được cập nhật là hợp lệ, không phải lỗi.
 */
async function persistTokens(userId: string, providerAccountId: string, tokens: Auth.Credentials, pin: RefreshPin) {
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

/** `persistTokens` không bao giờ ném: log chỉ có `userId` và tên lỗi. */
async function saveRefreshedTokens(
  userId: string,
  providerAccountId: string,
  tokens: Auth.Credentials,
  pin: RefreshPin,
): Promise<void> {
  try {
    await persistTokens(userId, providerAccountId, tokens, pin);
  } catch (error: unknown) {
    // Chỉ log error.name: message của Prisma / gaxios có thể chứa dữ liệu nhạy cảm.
    console.error("Không lưu được token Google đã refresh", {
      userId,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

/**
 * Google trả `400 invalid_grant` (người dùng gỡ quyền, đổi mật khẩu, token hết hạn): xoá token
 * trong dòng Account để lần sau người dùng thấy lời mời kết nối thay vì lỗi lặp lại.
 *
 * `where` so `refresh_token` với **bản mã hoá đã đọc** từ DB (AES-GCM có IV ngẫu nhiên nên không
 * `encrypt()` lại để so): nếu người dùng vừa kết nối lại song song thì token mới không bị xoá
 * (0 dòng được cập nhật là hợp lệ, không log). Không bao giờ ném; log không chứa token hay message lỗi.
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
    // 0 dòng: request song song khác đã xoá trước, hoặc người dùng vừa kết nối lại. Không log để
    // một lần thu hồi chỉ ra đúng một dòng warn dù layout tạo nhiều client song song.
    if (count === 0) return;
    console.warn("[google] Refresh token bị Google thu hồi, đã ngắt kết nối", {
      userId,
      error: "invalid_grant",
    });
  } catch (error: unknown) {
    // Chỉ log error.name: message của Prisma có thể chứa giá trị trong where (token đã mã hoá).
    console.error("[google] Không xoá được token Google đã bị thu hồi", {
      userId,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
}

/**
 * Lỗi `401` từ một request **API** (không phải request tới token endpoint). Chỉ đọc `status` và
 * `config.url`; request refresh bị loại để 401 của token endpoint (`invalid_client`…) không kích
 * hoạt thêm một lần refresh.
 */
function isApiUnauthorizedError(error: unknown, tokenUrl: string): boolean {
  if (field(error, "status") !== 401) return false;
  const url = field(field(error, "config"), "url");
  if (typeof url !== "string" && !(url instanceof URL)) return false;
  return String(url).split("?")[0] !== tokenUrl;
}

/**
 * OAuth2 client của Google theo user, chỉ dùng phía server.
 *
 * - googleapis tự refresh access token khi hết hạn; sự kiện "tokens" lưu token mới vào DB. Việc ghi
 *   không chặn lời gọi API, và được đăng ký với `after()` (`keepAliveAfterResponse`) để không bị cắt
 *   khi response đã trả về.
 * - Request refresh token **không nhận** `AbortSignal` của lời gọi (google-auth-library), nên hạn
 *   tổng và `request.signal` (`deadline.ts`) không huỷ được nó: nơi gọi trả về ngay, request refresh
 *   có thể còn chạy nền, chỉ bị `GOOGLE_HTTP_TIMEOUT_MS` chặn ở từng lần thử.
 * - Response interceptor (`rejected`), luôn ném lại **lỗi gốc**:
 *   - `invalid_grant` (cả lúc refresh, vì request refresh cũng đi qua `client.transporter`): bắt
 *     đầu xoá token (một lần cho mỗi client, qua `clearRevokedGoogleTokens`) nhưng **không chờ**
 *     việc ghi DB, để DB chậm không ăn vào hạn tổng của nơi gọi; nơi gọi phân loại `revoked`. Việc
 *     xoá được đăng ký với `after()` (`keepAliveAfterResponse`) để không bị cắt khi response đã trả về;
 *     ngoài request scope thì `after()` bị bỏ qua, việc xoá vẫn chạy.
 *   - `401` từ request API (access token chết nhưng `expires_at` trong DB còn hạn): bỏ
 *     `expiry_date` khỏi credentials để thư viện refresh + gọi lại **đúng một lần**, thay vì lỗi
 *     tới khi hết hạn (~1 giờ). **Chỉ 401**: 403 (thiếu quyền file, rate limit) không refresh.
 *     Không dùng `forceRefreshOnFailure` vì cờ đó refresh cả với 403.
 *   - Lỗi khác ném lại nguyên vẹn, không chạm DB hay credentials.
 */
export async function getGoogleAuth(userId: string) {
  // Cùng thứ tự với granted-scopes.ts: token và scope luôn đọc từ cùng một dòng Account.
  const account = await prisma.account.findFirst({
    where: { userId, provider: "google" },
    orderBy: GOOGLE_ACCOUNT_ORDER,
  });
  if (!account?.refresh_token) throw new GoogleNotConnectedError();

  const client = new google.auth.OAuth2({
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
    // Context dạng `[a][b]` qua được bộ lọc Sentry (`sentry-event-filter.ts`) mà không cần thêm vào danh sách.
    void keepAliveAfterResponse(
      () => saveRefreshedTokens(userId, account.providerAccountId, tokens, pin),
      "[google][tokens]",
    );
  });

  // google-auth-library 11.3.4 / gaxios 8.3.3: không truyền `transporter` nên AuthClient tạo
  // `new Gaxios(transporterOptions)` riêng cho client này; `interceptors` là thuộc tính của từng
  // instance Gaxios, nên interceptor không rò sang client / user khác. gaxios gọi
  // `promiseChain.then(resolved, rejected)`: `rejected` phải ném lại, nếu trả về thì lỗi bị nuốt.
  //
  // Refresh khi 401 dựa vào thứ tự trong thư viện: `OAuth2Client.requestAsync` (oauth2client.js
  // ~457-515) `await this.transporter.request(opts)`, và `Gaxios.request` trả về
  // `#applyResponseInterceptors(this._request(...))` (gaxios.js ~104-108, 310-318), nên `rejected`
  // chạy xong **trước** khi khối catch của requestAsync tính
  // `mayRequireRefresh = access_token && refresh_token && (!expiry_date || forceRefreshOnFailure)`.
  // Bỏ `expiry_date` ở đây làm điều kiện đó đúng; cờ `reAuthRetried` giới hạn ở một lần refresh +
  // một lần gọi lại. Refresh thành công thì `credentials` mới có lại `expiry_date`.
  const encryptedRefreshToken = account.refresh_token;
  const tokenUrl = client.endpoints.oauth2TokenUrl.toString();
  let clearing: Promise<void> | undefined;
  client.transporter.interceptors.response.add({
    rejected: (error) => {
      if (isInvalidGrantError(error)) {
        // `keepAliveAfterResponse` không bao giờ reject (tự log lỗi của việc xoá) và đăng ký với
        // `after()` để việc ghi DB sống sau khi response trả về mà vẫn không chặn.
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
