import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { KEY_BYTES } from "./token-cipher.mts";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const PREFIX = "v1";

function getKey(): Buffer {
  const raw = process.env.TOKEN_ENCRYPTION_KEY;
  if (!raw) throw new Error("TOKEN_ENCRYPTION_KEY chưa được cấu hình");
  const key = Buffer.from(raw, "base64");
  if (key.length !== KEY_BYTES) {
    throw new Error("TOKEN_ENCRYPTION_KEY phải là 32 byte mã hoá base64");
  }
  return key;
}

/** Mã hoá chuỗi thành dạng `v1:iv:tag:ciphertext` (base64). */
export function encrypt(plain: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv, { authTagLength: TAG_BYTES });
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv, tag, data].map((part) => (typeof part === "string" ? part : part.toString("base64"))).join(":");
}

/**
 * Không giải mã được token đã lưu: payload sai định dạng, hoặc AES-GCM không xác thực được (khoá
 * `TOKEN_ENCRYPTION_KEY` đã đổi, tag / ciphertext bị sửa). Message cố định: không chứa payload,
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
 * Giải mã payload `v1:iv:tag:ciphertext`. Sai định dạng / giải mã thất bại → `TokenDecryptError`.
 * Lỗi cấu hình khoá (thiếu, sai độ dài) giữ nguyên `Error` của `getKey()`: đó là lỗi cấu hình,
 * không phải lỗi dữ liệu.
 */
export function decrypt(payload: string): string {
  const key = getKey();
  const [prefix, ivText, tagText, data] = payload.split(":");
  const iv = Buffer.from(ivText ?? "", "base64");
  const tag = Buffer.from(tagText ?? "", "base64");
  if (prefix !== PREFIX || iv.length !== IV_BYTES || tag.length !== TAG_BYTES || !data) {
    throw new TokenDecryptError();
  }
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    // Không giữ lỗi gốc: message của OpenSSL không giúp chẩn đoán và không được lọt vào log.
    throw new TokenDecryptError();
  }
}

export function encryptOptional(value: string | null | undefined): string | null {
  return value ? encrypt(value) : null;
}
