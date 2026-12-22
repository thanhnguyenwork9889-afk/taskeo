// Lõi AES-256-GCM thuần cho token Google (T047). Dùng chung bởi `crypto.ts` (app) và các script
// Node trong `scripts/` (mã hoá lại token khi đổi khoá), để logic mã hoá chỉ có một bản.
//
// Vì sao KHÔNG có `import "server-only"`: file này không đọc bí mật nào (không đọc process.env,
// khoá do nơi gọi truyền vào) và được script Node chạy trực tiếp import; gói `server-only` ném lỗi
// ngoài React Server Components nên sẽ làm script hỏng. Lớp đọc khoá từ env (`crypto.ts`) vẫn
// mang `server-only`.
//
// Vì sao đuôi `.mts`: repo không đặt `"type": "module"`, nên Node 24 chỉ chạy thẳng file TypeScript
// này dưới dạng ESM (type stripping) khi đuôi là `.mts`. Hệ quả: chỉ dùng cú pháp TS xoá được
// (không enum, namespace, parameter property; kiểu nhập bằng `import type`), chỉ import `node:*`,
// không alias `@/`.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** Định dạng cũ, không gắn ngữ cảnh. Vẫn đọc được; mọi lần mã hoá mới (có ngữ cảnh) dùng `v2`. */
const PREFIX_V1 = "v1";
/** Định dạng có AAD (T086): ciphertext chỉ giải được khi cùng ngữ cảnh (tài khoản + cột). */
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
 * Chuỗi AAD (additional authenticated data) của một ngữ cảnh. Mảng JSON để các trường không thể lẫn vào nhau
 * qua dấu phân cách (`provider = "a:b"` khác `provider = "a"` + `id = "b:..."`). **Đổi định dạng này (thứ tự, thêm
 * bớt trường) hoặc tên cột làm mọi ciphertext `v2` đã lưu không giải được** (người dùng phải kết nối Google lại).
 */
export function tokenAad(context: TokenContext): string {
  return JSON.stringify(["taskeo", "token", context.userId, context.provider, context.providerAccountId, context.column]);
}

/** Phiên bản định dạng của payload (`null` nếu tiền tố lạ). Không giải mã, không kiểm khoá. */
export function payloadVersion(payload: string): "v1" | "v2" | null {
  const prefix = payload.split(":", 1)[0];
  return prefix === PREFIX_V1 || prefix === PREFIX_V2 ? prefix : null;
}

/**
 * Giải mã base64 **chuẩn** thành khoá 32 byte. Chỉ nhận đúng dạng `openssl rand -base64 32` (44 ký tự, một dấu
 * `=` cuối, bảng chữ `A-Za-z0-9+/`) và đúng dạng chuẩn tắc (mã hoá lại ra đúng chuỗi cũ): `Buffer.from(…,
 * "base64")` mặc định bỏ qua ký tự lạ và chấp nhận base64url, nên khoá gõ sai / dán lẫn ký tự vẫn "đủ 32 byte"
 * mà không phải khoá định dùng. Sai → `Error` mà message chỉ chứa `name` (tên biến môi trường), không bao giờ
 * chứa giá trị `raw`.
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

/**
 * Mã hoá chuỗi. Có `aad` (chuỗi từ `tokenAad`) → `v2:iv:tag:ciphertext`, tag xác thực cả AAD; không có →
 * `v1:iv:tag:ciphertext` như trước T086 (chỉ để test và đường tương thích). Mỗi phần base64, IV 12 byte, tag 16 byte.
 */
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
 * Giải mã payload `v1` hoặc `v2`. `v1` không có AAD nên bỏ qua `aad`; `v2` **bắt buộc** `aad` và chỉ giải được
 * khi trùng AAD lúc mã hoá (chép ciphertext sang tài khoản / cột khác thì không giải được). Sai định dạng,
 * `v2` thiếu AAD, hoặc AES-GCM không xác thực được (sai khoá, sai AAD, dữ liệu bị sửa) → `null`, không ném; nơi
 * gọi quyết định thử khoá khác hay báo lỗi.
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
