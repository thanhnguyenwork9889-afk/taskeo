// Lõi AES-256-GCM thuần. Không đọc bí mật (khoá do nơi gọi truyền) nên không cần `server-only`; nơi đọc env
// là crypto.ts.
// Đuôi `.mts` là bắt buộc: repo không đặt `"type": "module"` mà Node phải chạy thẳng được file này.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** Định dạng cũ, không gắn ngữ cảnh. */
const PREFIX_V1 = "v1";
/** Định dạng có AAD: ciphertext chỉ giải được khi cùng ngữ cảnh (tài khoản + cột). */
const PREFIX_V2 = "v2";

/** Độ dài khoá AES-256 (byte). */
export const KEY_BYTES = 32;

/** Cột token của bảng Account được mã hoá. */
export type TokenColumn = "access_token" | "refresh_token" | "id_token";

/** Ngữ cảnh gắn vào ciphertext `v2`: token này thuộc người dùng nào, tài khoản nào, nằm ở cột nào. */
export type TokenContext = {
  /** `Account.userId`: đổi chủ sở hữu dòng Account (kẻ có quyền ghi DB) thì ciphertext không giải được nữa. */
  userId: string;
  provider: string;
  providerAccountId: string;
  column: TokenColumn;
};

/**
 * Chuỗi AAD (additional authenticated data) của một ngữ cảnh. Đổi định dạng này (thứ tự, thêm bớt trường)
 * hoặc tên cột làm mọi ciphertext `v2` đã lưu không giải được (người dùng phải kết nối Google lại).
 */
export function tokenAad(context: TokenContext): string {
  return JSON.stringify(["taskeo", "token", context.userId, context.provider, context.providerAccountId, context.column]);
}

/** Phiên bản định dạng của payload (`null` nếu tiền tố lạ). */
export function payloadVersion(payload: string): "v1" | "v2" | null {
  const prefix = payload.split(":", 1)[0];
  return prefix === PREFIX_V1 || prefix === PREFIX_V2 ? prefix : null;
}

/**
 * Giải mã base64 chuẩn thành khoá 32 byte. Sai → `Error` mà message chỉ chứa `name` (tên biến môi trường),
 * không bao giờ chứa giá trị `raw`.
 */
export function parseKey(raw: string, name: string): Buffer {
  const key = Buffer.from(raw, "base64");
  if (key.length !== KEY_BYTES || key.toString("base64") !== raw) {
    throw new Error(`${name} phải là ${KEY_BYTES} byte mã hoá base64 chuẩn (ví dụ: openssl rand -base64 32)`);
  }
  return key;
}

/** Giải base64 chuẩn tắc: mã hoá lại phải ra đúng chuỗi cũ (từ chối base64url, thiếu `=`, ký tự lạ). */
function decodeCanonical(text: string): Buffer | null {
  const bytes = Buffer.from(text, "base64");
  return bytes.toString("base64") === text ? bytes : null;
}

/** Mã hoá chuỗi. */
export function encryptWithKey(plain: string, key: Buffer, aad?: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  if (aad !== undefined) cipher.setAAD(Buffer.from(aad, "utf8"));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const prefix = aad === undefined ? PREFIX_V1 : PREFIX_V2;
  return [prefix, iv.toString("base64"), tag.toString("base64"), data.toString("base64")].join(":");
}

/**
 * Giải mã payload `v1` hoặc `v2`. `v1` không có AAD nên bỏ qua `aad`; `v2` bắt buộc `aad` và chỉ giải được
 * khi trùng AAD lúc mã hoá (chép ciphertext sang tài khoản / cột khác thì không giải được).
 */
export function decryptWithKey(payload: string, key: Buffer, aad?: string): string | null {
  const [prefix, ivText, tagText, data, ...extra] = payload.split(":");
  const iv = decodeCanonical(ivText ?? "");
  const tag = decodeCanonical(tagText ?? "");
  const ciphertext = decodeCanonical(data ?? "");
  const knownPrefix = prefix === PREFIX_V1 || prefix === PREFIX_V2;
  if (!knownPrefix || extra.length > 0 || !iv || !tag || !ciphertext) return null;
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES || ciphertext.length === 0) return null;
  if (prefix === PREFIX_V2 && aad === undefined) return null;
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    if (prefix === PREFIX_V2 && aad !== undefined) decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    // Không giữ lỗi gốc: message của OpenSSL không giúp chẩn đoán và không được lọt vào log.
    return null;
  }
}
