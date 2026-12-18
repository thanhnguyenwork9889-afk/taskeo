import "server-only";
import { google, type Auth } from "googleapis";
import { prisma } from "@/core/db";
import { decrypt, encrypt } from "@/core/crypto";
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

/**
 * Lưu token mới mỗi khi thư viện tự refresh (access token sống khoảng 1 giờ).
 * Chỉ ghi khi dòng Account vẫn còn refresh_token: nếu người dùng đã ngắt kết nối Drive
 * (T012 xoá token về null) trong lúc refresh đang chạy, không ghi token / scope ngược lại.
 * 0 dòng được cập nhật là hợp lệ, không phải lỗi.
 */
async function persistTokens(providerAccountId: string, tokens: Auth.Credentials) {
  await prisma.account.updateMany({
    where: { provider: "google", providerAccountId, refresh_token: { not: null } },
    data: {
      ...(tokens.access_token ? { access_token: encrypt(tokens.access_token) } : {}),
      ...(tokens.refresh_token ? { refresh_token: encrypt(tokens.refresh_token) } : {}),
      ...(tokens.expiry_date ? { expires_at: Math.floor(tokens.expiry_date / 1000) } : {}),
      ...(tokens.scope ? { scope: tokens.scope } : {}),
    },
  });
}

/** `persistTokens` không bao giờ ném: log chỉ có `userId` và tên lỗi. */
async function saveRefreshedTokens(userId: string, providerAccountId: string, tokens: Auth.Credentials): Promise<void> {
  try {
    await persistTokens(providerAccountId, tokens);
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
  client.setCredentials({
    access_token: account.access_token ? decrypt(account.access_token) : undefined,
    refresh_token: decrypt(account.refresh_token),
    expiry_date: account.expires_at ? account.expires_at * 1000 : undefined,
  });

  client.on("tokens", (tokens) => {
    // Context dạng `[a][b]` qua được bộ lọc Sentry (`sentry-event-filter.ts`) mà không cần thêm vào danh sách.
    void keepAliveAfterResponse(
      () => saveRefreshedTokens(userId, account.providerAccountId, tokens),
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
