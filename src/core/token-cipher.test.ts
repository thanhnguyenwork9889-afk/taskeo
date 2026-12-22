import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { encrypt } from "./crypto";
import { KEY_BYTES, decryptWithKey, encryptWithKey, parseKey, payloadVersion, tokenAad } from "./token-cipher.mts";

function makeKey(): Buffer {
  return randomBytes(KEY_BYTES);
}

/** Lật bit byte đầu tiên của một phần base64 trong payload, trả payload mới. */
function tamperPart(payload: string, index: number): string {
  const parts = payload.split(":");
  const flipped = Buffer.from(parts[index] ?? "", "base64");
  flipped[0] = (flipped[0] ?? 0) ^ 0xff;
  return parts.map((part, i) => (i === index ? flipped.toString("base64") : part)).join(":");
}

describe("token-cipher", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("KEY_BYTES", () => {
    it("is 32 (AES-256)", () => {
      expect(KEY_BYTES).toBe(32);
    });
  });

  describe("parseKey", () => {
    it("decodes a 32-byte base64 key into a Buffer", () => {
      // Arrange
      const key = makeKey();

      // Act
      const parsed = parseKey(key.toString("base64"), "TOKEN_ENCRYPTION_KEY");

      // Assert
      expect(Buffer.isBuffer(parsed)).toBe(true);
      expect(parsed.equals(key)).toBe(true);
    });

    it.each([
      ["16 byte", () => randomBytes(16).toString("base64")],
      ["64 byte", () => randomBytes(64).toString("base64")],
      ["chuỗi rỗng", () => ""],
      ["không phải base64", () => "not-a-key-%%%"],
    ])("ném Error khi khoá sai độ dài (%s), message chỉ chứa tên biến", (_label, build) => {
      // Arrange
      const raw = build();
      const name = "TOKEN_ENCRYPTION_KEY_PREVIOUS";

      // Act
      let error: unknown;
      try {
        parseKey(raw, name);
      } catch (caught: unknown) {
        error = caught;
      }

      // Assert
      expect(error).toBeInstanceOf(Error);
      const message = (error as Error).message;
      expect(message).toContain(name);
      expect(message).toMatch(/32 byte/);
      if (raw) expect(message).not.toContain(raw);
    });
  });

  describe("encryptWithKey + decryptWithKey", () => {
    it.each([
      ["ASCII", "ya29.a0AfH6SMB-example-access-token"],
      ["unicode", "Tiếng Việt có dấu ✓ 日本語 🚀"],
    ])("round trip (%s)", (_label, plain) => {
      // Arrange
      const key = makeKey();

      // Act
      const result = decryptWithKey(encryptWithKey(plain, key), key);

      // Assert
      expect(result).toBe(plain);
    });

    it("produces v1:iv:tag:ciphertext with a 12-byte IV and 16-byte tag", () => {
      // Act
      const parts = encryptWithKey("refresh-token", makeKey()).split(":");

      // Assert
      expect(parts).toHaveLength(4);
      const [prefix, iv, tag, data] = parts;
      expect(prefix).toBe("v1");
      expect(Buffer.from(iv ?? "", "base64")).toHaveLength(12);
      expect(Buffer.from(tag ?? "", "base64")).toHaveLength(16);
      expect(Buffer.from(data ?? "", "base64").length).toBeGreaterThan(0);
    });

    it("uses a fresh IV for every call", () => {
      // Arrange
      const key = makeKey();

      // Act
      const first = encryptWithKey("same", key);
      const second = encryptWithKey("same", key);

      // Assert
      expect(first.split(":")[1]).not.toBe(second.split(":")[1]);
    });

    it("returns null for a payload encrypted with another key", () => {
      // Arrange
      const payload = encryptWithKey("token", makeKey());

      // Act + Assert
      expect(decryptWithKey(payload, makeKey())).toBeNull();
    });

    it.each([
      ["iv", 1],
      ["tag", 2],
      ["ciphertext", 3],
    ])("returns null when the %s is tampered", (_label, index) => {
      // Arrange
      const key = makeKey();
      const tampered = tamperPart(encryptWithKey("token", key), index);

      // Act + Assert
      expect(decryptWithKey(tampered, key)).toBeNull();
    });
  });

  describe("decryptWithKey với payload sai định dạng", () => {
    const key = makeKey();
    const valid = encryptWithKey("token", key);
    const [prefix, iv, tag, data] = valid.split(":");

    it.each([
      ["thiếu tiền tố", [iv, tag, data].join(":")],
      ["phiên bản lạ", valid.replace(/^v1:/, "v2:")],
      ["iv sai độ dài", [prefix, randomBytes(16).toString("base64"), tag, data].join(":")],
      ["tag sai độ dài", [prefix, iv, randomBytes(8).toString("base64"), data].join(":")],
      ["ciphertext rỗng", [prefix, iv, tag, ""].join(":")],
      ["thiếu ciphertext", [prefix, iv, tag].join(":")],
      ["chuỗi rỗng", ""],
      ["chuỗi rác", "not-a-payload"],
    ])("%s → null, không ném", (_label, payload) => {
      // Act + Assert
      expect(() => decryptWithKey(payload, key)).not.toThrow();
      expect(decryptWithKey(payload, key)).toBeNull();
    });
  });

  describe("tương thích định dạng với crypto.ts", () => {
    it("decrypts a payload produced by crypto.encrypt with the same key", () => {
      // Arrange
      const key = makeKey();
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", key.toString("base64"));
      const payload = encrypt("ya29.legacy-token", { userId: "user-1", provider: "google", providerAccountId: "g-1", column: "access_token" });

      // Act
      const result = decryptWithKey(payload, key, tokenAad({ userId: "user-1", provider: "google", providerAccountId: "g-1", column: "access_token" }));

      // Assert
      expect(result).toBe("ya29.legacy-token");
    });
  });

  describe("parseKey chặt (T086)", () => {
    const key = randomBytes(32);

    it.each([
      ["base64url (dấu - và _)", () => key.toString("base64url")],
      ["thiếu dấu = cuối", () => key.toString("base64").replace(/=+$/, "")],
      ["có khoảng trắng / xuống dòng", () => `${key.toString("base64")}\n`],
      ["chèn ký tự lạ vào giữa", () => `${key.toString("base64").slice(0, 10)}!!${key.toString("base64").slice(10)}`],
      ["hai dấu = thừa", () => `${key.toString("base64")}=`],
    ])("từ chối khoá %s mà không lộ giá trị", (_name, make) => {
      const raw = make();
      let message = "";
      try {
        parseKey(raw, "TOKEN_ENCRYPTION_KEY");
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain("TOKEN_ENCRYPTION_KEY");
      expect(message).not.toContain(raw.trim());
    });

    it("nhận đúng dạng openssl rand -base64 32", () => {
      expect(parseKey(key.toString("base64"), "K").equals(key)).toBe(true);
    });
  });

  describe("định dạng v2 (T086)", () => {
    const key = randomBytes(32);

    it("có AAD → tiền tố v2, không AAD → v1; payloadVersion nhận ra cả hai", () => {
      expect(payloadVersion(encryptWithKey("x", key, "a"))).toBe("v2");
      expect(payloadVersion(encryptWithKey("x", key))).toBe("v1");
      expect(payloadVersion("v3:a:b:c")).toBeNull();
      expect(payloadVersion("")).toBeNull();
    });

    it("v2 chỉ giải được đúng AAD; v1 bỏ qua AAD", () => {
      const v2 = encryptWithKey("bí mật", key, "aad-1");
      expect(decryptWithKey(v2, key, "aad-1")).toBe("bí mật");
      expect(decryptWithKey(v2, key, "aad-2")).toBeNull();
      expect(decryptWithKey(v2, key)).toBeNull();
      const v1 = encryptWithKey("cũ", key);
      expect(decryptWithKey(v1, key, "bất kỳ")).toBe("cũ");
    });

    it("đổi tiền tố v2 ↔ v1 trên cùng ciphertext thì không giải được (AAD là một phần của tag)", () => {
      const v2 = encryptWithKey("x", key, "aad-1");
      expect(decryptWithKey(v2.replace(/^v2:/, "v1:"), key, "aad-1")).toBeNull();
    });

    it("tokenAad: các trường không lẫn vào nhau qua dấu phân cách", () => {
      const a = tokenAad({ userId: "user-1", provider: "a", providerAccountId: "b:c", column: "id_token" });
      const b = tokenAad({ userId: "user-1", provider: "a:b", providerAccountId: "c", column: "id_token" });
      expect(a).not.toBe(b);
    });
  });
});
