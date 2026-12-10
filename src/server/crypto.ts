import "server-only";
import { decryptWithKey, encryptWithKey, parseKey } from "./token-cipher.mts";

const CURRENT_KEY_VAR = "TOKEN_ENCRYPTION_KEY";
const PREVIOUS_KEY_VAR = "TOKEN_ENCRYPTION_KEY_PREVIOUS";

/**
 * Khoá hiện tại, đọc env mỗi lần gọi. Thiếu → `Error` "chưa được cấu hình"; sai dạng → `Error` của
 * `parseKey` (message chỉ chứa tên biến, không chứa giá trị).
 */
function getCurrentKey(): Buffer {
  const raw = process.env[CURRENT_KEY_VAR];
  if (!raw) throw new Error(`${CURRENT_KEY_VAR} chưa được cấu hình`);
  return parseKey(raw, CURRENT_KEY_VAR);
}

/**
 * Khoá cũ tuỳ chọn, chỉ dùng để giải mã trong lúc đổi khoá (T047). Không đặt hoặc chuỗi rỗng →
 * `null`. Đặt mà sai dạng → `Error` cấu hình của `parseKey` (không chứa giá trị).
 */
function getPreviousKey(): Buffer | null {
  const raw = process.env[PREVIOUS_KEY_VAR];
  if (!raw) return null;
  return parseKey(raw, PREVIOUS_KEY_VAR);
}

/** Mã hoá chuỗi thành dạng `v1:iv:tag:ciphertext` (base64). Luôn dùng khoá hiện tại. */
export function encrypt(plain: string): string {
  return encryptWithKey(plain, getCurrentKey());
}

/**
 * Không giải mã được token đã lưu: payload sai định dạng, hoặc AES-GCM không xác thực được bằng
 * khoá hiện tại `TOKEN_ENCRYPTION_KEY` lẫn khoá cũ `TOKEN_ENCRYPTION_KEY_PREVIOUS` (nếu đặt) — khoá
 * đã đổi mà không giữ khoá cũ, hoặc tag / ciphertext bị sửa. Message cố định: không chứa payload,
 * phần nào của payload hay message của OpenSSL; không gắn `cause`. Nơi khác nhận diện theo `name`
 * (`drive-errors.ts` → kind `decrypt_failed`).
 */
export class TokenDecryptError extends Error {
  constructor() {
    super("Không giải mã được token Google: sai TOKEN_ENCRYPTION_KEY hoặc dữ liệu hỏng.");
    this.name = "TokenDecryptError";
  }
}

/**
 * Giải mã payload `v1:iv:tag:ciphertext`: thử khoá hiện tại, không được thì thử khoá cũ
 * `TOKEN_ENCRYPTION_KEY_PREVIOUS` (nếu đặt); vẫn không được / sai định dạng → `TokenDecryptError`.
 *
 * Lỗi cấu hình khoá (thiếu khoá hiện tại, khoá nào sai độ dài) là `Error` thường, không phải
 * `TokenDecryptError`: đó là lỗi cấu hình, không phải lỗi dữ liệu. Khoá cũ được kiểm ngay đầu hàm,
 * kể cả khi payload giải được bằng khoá hiện tại: nếu chỉ kiểm khi cần tới, một khoá cũ đặt sai sẽ
 * im lặng cho tới đúng lúc cần nó (token chưa mã hoá lại) — lúc đó mới vỡ, khó chẩn đoán. Fail loud
 * ngay lần decrypt đầu tiên sau deploy để cấu hình sai lộ ra sớm.
 */
export function decrypt(payload: string): string {
  const currentKey = getCurrentKey();
  const previousKey = getPreviousKey();
  const plain = decryptWithKey(payload, currentKey) ?? (previousKey ? decryptWithKey(payload, previousKey) : null);
  if (plain === null) throw new TokenDecryptError();
  return plain;
}

export function encryptOptional(value: string | null | undefined): string | null {
  return value ? encrypt(value) : null;
}
