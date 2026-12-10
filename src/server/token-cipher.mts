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
const PREFIX = "v1";

/** Độ dài khoá AES-256 (byte). */
export const KEY_BYTES = 32;

/**
 * Giải mã base64 thành khoá 32 byte. Sai độ dài → `Error` mà message chỉ chứa `name` (tên biến
 * môi trường), không bao giờ chứa giá trị `raw`.
 */
export function parseKey(raw: string, name: string): Buffer {
  const key = Buffer.from(raw, "base64");
  if (key.length !== KEY_BYTES) {
    throw new Error(`${name} phải là ${KEY_BYTES} byte mã hoá base64`);
  }
  return key;
}

/** Mã hoá chuỗi thành `v1:iv:tag:ciphertext` (mỗi phần base64, IV 12 byte, tag 16 byte). */
export function encryptWithKey(plain: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString("base64"), tag.toString("base64"), data.toString("base64")].join(":");
}

/**
 * Giải mã payload `v1:iv:tag:ciphertext`. Sai định dạng hoặc AES-GCM không xác thực được (sai
 * khoá, dữ liệu bị sửa) → `null`, không ném; nơi gọi quyết định thử khoá khác hay báo lỗi.
 */
export function decryptWithKey(payload: string, key: Buffer): string | null {
  const [prefix, ivText, tagText, data] = payload.split(":");
  const iv = Buffer.from(ivText ?? "", "base64");
  const tag = Buffer.from(tagText ?? "", "base64");
  if (prefix !== PREFIX || iv.length !== IV_BYTES || tag.length !== TAG_BYTES || !data) {
    return null;
  }
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    // Không giữ lỗi gốc: message của OpenSSL không giúp chẩn đoán và không được lọt vào log.
    return null;
  }
}
