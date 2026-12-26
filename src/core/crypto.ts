import "server-only";
import { decryptWithKey, encryptWithKey, parseKey, payloadVersion, tokenAad, type TokenContext } from "./token-cipher.mts";

export type { TokenColumn, TokenContext } from "./token-cipher.mts";

const CURRENT_KEY_VAR = "TOKEN_ENCRYPTION_KEY";
const PREVIOUS_KEY_VAR = "TOKEN_ENCRYPTION_KEY_PREVIOUS";
/**
 * Đặt `1` khi mọi token đã là `v2` (script đổi khoá báo 0 giá trị `v1`): ngừng nhận `v1`, nên `v1` bị chép /
 * hoán đổi không còn dùng được.
 */
const REJECT_LEGACY_VAR = "TOKEN_REJECT_LEGACY_V1";

/** Khoá hiện tại, đọc env mỗi lần gọi. */
function getCurrentKey(): Buffer {
  const raw = process.env[CURRENT_KEY_VAR];
  if (!raw) throw new Error(`${CURRENT_KEY_VAR} chưa được cấu hình`);
  return parseKey(raw, CURRENT_KEY_VAR);
}

/** Khoá cũ tuỳ chọn, chỉ dùng để giải mã trong lúc đổi khoá. */
function getPreviousKey(): Buffer | null {
  const raw = process.env[PREVIOUS_KEY_VAR];
  if (!raw) return null;
  return parseKey(raw, PREVIOUS_KEY_VAR);
}

/**
 * Mã hoá chuỗi thành `v2:iv:tag:ciphertext` (base64), gắn `context` (tài khoản + cột) vào AAD: chép
 * ciphertext sang tài khoản hoặc cột khác thì không giải được.
 */
export function encrypt(plain: string, context: TokenContext): string {
  return encryptWithKey(plain, getCurrentKey(), tokenAad(context));
}

/** Payload còn ở định dạng cũ `v1` (không có AAD): nơi dùng token nên mã hoá lại thành `v2` khi tiện. */
export function isLegacyPayload(payload: string): boolean {
  return payloadVersion(payload) === "v1";
}

/**
 * Không giải mã được token đã lưu: payload sai định dạng, hoặc AES-GCM không xác thực được bằng khoá hiện tại
 * `TOKEN_ENCRYPTION_KEY` lẫn khoá cũ `TOKEN_ENCRYPTION_KEY_PREVIOUS` (nếu đặt) — khoá đã đổi mà không giữ
 * khoá cũ, hoặc tag / ciphertext bị sửa.
 */
export class TokenDecryptError extends Error {
  constructor() {
    // Message cố định: không chứa payload hay lỗi OpenSSL, không gắn `cause`.
    super("Không giải mã được token Google: sai TOKEN_ENCRYPTION_KEY hoặc dữ liệu hỏng.");
    this.name = "TokenDecryptError";
  }
}

/**
 * Giải mã payload `v2` (cần đúng `context`) hoặc `v1` cũ (bỏ qua `context`; bị từ chối nếu
 * `TOKEN_REJECT_LEGACY_V1=1`): thử khoá hiện tại, không được thì thử khoá cũ `TOKEN_ENCRYPTION_KEY_PREVIOUS`
 * (nếu đặt); vẫn không được / sai định dạng → `TokenDecryptError`.
 */
export function decrypt(payload: string, context: TokenContext): string {
  const currentKey = getCurrentKey();
  const previousKey = getPreviousKey();
  if (process.env[REJECT_LEGACY_VAR] === "1" && isLegacyPayload(payload)) throw new TokenDecryptError();
  const aad = tokenAad(context);
  const plain = decryptWithKey(payload, currentKey, aad) ?? (previousKey ? decryptWithKey(payload, previousKey, aad) : null);
  if (plain === null) throw new TokenDecryptError();
  return plain;
}

export function encryptOptional(value: string | null | undefined, context: TokenContext): string | null {
  return value ? encrypt(value, context) : null;
}
