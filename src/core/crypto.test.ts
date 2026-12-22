import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as cryptoModule from "./crypto";
import { TokenDecryptError, type TokenContext } from "./crypto";
import { decryptWithKey, encryptWithKey, tokenAad } from "./token-cipher.mts";

/** Ngữ cảnh mặc định của các test: một token refresh của một tài khoản Google. */
const CTX: TokenContext = { userId: "user-1", provider: "google", providerAccountId: "acc-1", column: "refresh_token" };
const encrypt = (plain: string, context: TokenContext = CTX) => cryptoModule.encrypt(plain, context);
const decrypt = (payload: string, context: TokenContext = CTX) => cryptoModule.decrypt(payload, context);
const encryptOptional = (value: string | null | undefined) => cryptoModule.encryptOptional(value, CTX);

const keyBuffer = (key: string): Buffer => Buffer.from(key, "base64");

function makeKey(): string {
  return randomBytes(32).toString("base64");
}

/** Lật bit byte đầu tiên của một phần base64 trong payload, trả payload mới. */
function tamperPart(payload: string, index: number): string {
  const parts = payload.split(":");
  const bytes = Buffer.from(parts[index] ?? "", "base64");
  const flipped = Buffer.from(bytes);
  flipped[0] = (flipped[0] ?? 0) ^ 0xff;
  return parts.map((part, i) => (i === index ? flipped.toString("base64") : part)).join(":");
}

describe("crypto", () => {
  beforeEach(() => {
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", makeKey());
    // Không để khoá cũ của môi trường chạy test ảnh hưởng: mặc định "không đặt".
    vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("round trip", () => {
    it("decrypts back to the original ASCII string", () => {
      // Arrange
      const plain = "ya29.a0AfH6SMB-example-access-token";

      // Act
      const result = decrypt(encrypt(plain));

      // Assert
      expect(result).toBe(plain);
    });

    it("decrypts back to the original unicode string", () => {
      // Arrange
      const plain = "Tiếng Việt có dấu ✓ 日本語 🚀";

      // Act
      const result = decrypt(encrypt(plain));

      // Assert
      expect(result).toBe(plain);
    });
  });

  describe("payload format", () => {
    it("produces v2:iv:tag:ciphertext with a 12-byte IV and 16-byte tag", () => {
      // Arrange
      const plain = "refresh-token";

      // Act
      const parts = encrypt(plain).split(":");

      // Assert
      expect(parts).toHaveLength(4);
      const [prefix, iv, tag, data] = parts;
      expect(prefix).toBe("v2");
      expect(Buffer.from(iv ?? "", "base64")).toHaveLength(12);
      expect(Buffer.from(tag ?? "", "base64")).toHaveLength(16);
      expect(Buffer.from(data ?? "", "base64").length).toBeGreaterThan(0);
    });

    it("does not contain the plaintext", () => {
      // Arrange
      const plain = "secret-token-value";

      // Act
      const payload = encrypt(plain);

      // Assert
      expect(payload).not.toContain(plain);
    });

    it("produces different payloads with different IVs for the same plaintext", () => {
      // Arrange
      const plain = "same-token";

      // Act
      const first = encrypt(plain);
      const second = encrypt(plain);

      // Assert
      expect(first).not.toBe(second);
      expect(first.split(":")[1]).not.toBe(second.split(":")[1]);
    });
  });

  describe("tamper detection", () => {
    it("throws when the ciphertext is modified", () => {
      // Arrange
      const tampered = tamperPart(encrypt("token"), 3);

      // Act + Assert
      expect(() => decrypt(tampered)).toThrow();
    });

    it("throws when the auth tag is modified", () => {
      // Arrange
      const tampered = tamperPart(encrypt("token"), 2);

      // Act + Assert
      expect(() => decrypt(tampered)).toThrow();
    });

    it("throws when the IV is modified", () => {
      // Arrange
      const tampered = tamperPart(encrypt("token"), 1);

      // Act + Assert
      expect(() => decrypt(tampered)).toThrow();
    });
  });

  describe("malformed payload", () => {
    it("throws when the v1 prefix is missing", () => {
      // Arrange
      const [, iv, tag, data] = encrypt("token").split(":");
      const withoutPrefix = [iv, tag, data].join(":");

      // Act + Assert
      expect(() => decrypt(withoutPrefix)).toThrow(TokenDecryptError);
    });

    it("throws when the prefix is an unknown version", () => {
      // Arrange
      const payload = encrypt("token").replace(/^v2:/, "v9:");

      // Act + Assert
      expect(() => decrypt(payload)).toThrow(TokenDecryptError);
    });

    it("throws when the IV has the wrong length", () => {
      // Arrange
      const [prefix, , tag, data] = encrypt("token").split(":");
      const payload = [prefix, randomBytes(16).toString("base64"), tag, data].join(":");

      // Act + Assert
      expect(() => decrypt(payload)).toThrow(TokenDecryptError);
    });

    it("throws when the tag has the wrong length", () => {
      // Arrange
      const [prefix, iv, , data] = encrypt("token").split(":");
      const payload = [prefix, iv, randomBytes(8).toString("base64"), data].join(":");

      // Act + Assert
      expect(() => decrypt(payload)).toThrow(TokenDecryptError);
    });

    it("throws when the ciphertext part is empty", () => {
      // Arrange
      const [prefix, iv, tag] = encrypt("token").split(":");
      const payload = [prefix, iv, tag, ""].join(":");

      // Act + Assert
      expect(() => decrypt(payload)).toThrow(TokenDecryptError);
    });

    it("throws when the ciphertext part is missing", () => {
      // Arrange
      const [prefix, iv, tag] = encrypt("token").split(":");
      const payload = [prefix, iv, tag].join(":");

      // Act + Assert
      expect(() => decrypt(payload)).toThrow(TokenDecryptError);
    });

    it("throws for an empty payload", () => {
      // Act + Assert
      expect(() => decrypt("")).toThrow(TokenDecryptError);
    });
  });

  describe("key handling", () => {
    it("throws on encrypt when the key is not configured", () => {
      // Arrange
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", "");

      // Act + Assert
      expect(() => encrypt("token")).toThrow(/chưa được cấu hình/);
    });

    it("throws on decrypt when the key is not configured", () => {
      // Arrange
      const payload = encrypt("token");
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", "");

      // Act + Assert
      expect(() => decrypt(payload)).toThrow(/chưa được cấu hình/);
    });

    it("throws when the key is shorter than 32 bytes", () => {
      // Arrange
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(16).toString("base64"));

      // Act + Assert
      expect(() => encrypt("token")).toThrow(/32 byte/);
    });

    it("throws when the key is longer than 32 bytes", () => {
      // Arrange
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(64).toString("base64"));

      // Act + Assert
      expect(() => encrypt("token")).toThrow(/32 byte/);
    });

    it("cannot decrypt a payload encrypted with a different key", () => {
      // Arrange
      const payload = encrypt("token");
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", makeKey());

      // Act + Assert
      expect(() => decrypt(payload)).toThrow();
    });

    it("does not include the key value in error messages", () => {
      // Arrange
      const shortKey = randomBytes(16).toString("base64");
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", shortKey);

      // Act
      let message = "";
      try {
        encrypt("token");
      } catch (error: unknown) {
        message = error instanceof Error ? error.message : String(error);
      }

      // Assert
      expect(message).not.toBe("");
      expect(message).not.toContain(shortKey);
    });
  });

  describe("previous key (TOKEN_ENCRYPTION_KEY_PREVIOUS)", () => {
    function keyBuffer(base64: string): Buffer {
      return Buffer.from(base64, "base64");
    }

    /** Bắt lỗi do `fn` ném; test hỏng nếu không có lỗi. */
    function catchError(fn: () => unknown): unknown {
      try {
        fn();
      } catch (error: unknown) {
        return error;
      }
      throw new Error("không ném");
    }

    it("payload mã hoá bằng khoá hiện tại → giải mã được khi có khoá cũ", () => {
      // Arrange
      vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", makeKey());
      const payload = encrypt("ya29.current");

      // Act
      const result = decrypt(payload);

      // Assert
      expect(result).toBe("ya29.current");
    });

    it("payload mã hoá bằng khoá cũ → giải mã được khi KEY=mới, PREVIOUS=cũ", () => {
      // Arrange
      const oldKey = makeKey();
      const payload = encryptWithKey("ya29.old", keyBuffer(oldKey));
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", makeKey());
      vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", oldKey);

      // Act
      const result = decrypt(payload);

      // Assert
      expect(result).toBe("ya29.old");
    });

    it("payload mã hoá bằng khoá thứ ba → TokenDecryptError", () => {
      // Arrange
      const payload = encryptWithKey("ya29.third", keyBuffer(makeKey()));
      vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", makeKey());

      // Act
      const error = catchError(() => decrypt(payload));

      // Assert
      expect(error).toBeInstanceOf(TokenDecryptError);
    });

    it("payload sai định dạng → TokenDecryptError dù có khoá cũ", () => {
      // Arrange
      vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", makeKey());

      // Act + Assert
      expect(() => decrypt("not-a-payload")).toThrow(TokenDecryptError);
    });

    it("encrypt khi có cả hai khoá → chỉ khoá hiện tại giải mã được", () => {
      // Arrange
      const currentKey = makeKey();
      const previousKey = makeKey();
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", currentKey);
      vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", previousKey);

      // Act
      const payload = encrypt("refresh-token");

      // Assert
      expect(decryptWithKey(payload, keyBuffer(currentKey), tokenAad(CTX))).toBe("refresh-token");
      expect(decryptWithKey(payload, keyBuffer(previousKey), tokenAad(CTX))).toBeNull();
    });

    it.each([
      ["không đặt", undefined],
      ["chuỗi rỗng", ""],
    ])("PREVIOUS %s → hành vi như trước", (_label, value) => {
      // Arrange
      vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", value);
      const payload = encrypt("token");
      const foreign = encryptWithKey("token", keyBuffer(makeKey()));

      // Act + Assert
      expect(decrypt(payload)).toBe("token");
      expect(() => decrypt(foreign)).toThrow(TokenDecryptError);
    });

    it.each([
      ["16 byte", () => randomBytes(16).toString("base64")],
      ["64 byte", () => randomBytes(64).toString("base64")],
      ["không phải base64", () => "khong-phai-khoa"],
    ])(
      "PREVIOUS sai dạng (%s) → Error cấu hình, không phải TokenDecryptError, message không chứa giá trị",
      (_label, build) => {
        // Arrange
        const badPrevious = build();
        const payload = encrypt("token");
        vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", badPrevious);

        // Act
        const error = catchError(() => decrypt(payload));

        // Assert
        expect(error).toBeInstanceOf(Error);
        expect(error).not.toBeInstanceOf(TokenDecryptError);
        expect((error as Error).name).toBe("Error");
        expect((error as Error).message).toContain("TOKEN_ENCRYPTION_KEY_PREVIOUS");
        expect((error as Error).message).toMatch(/32 byte/);
        expect((error as Error).message).not.toContain(badPrevious);
      },
    );

    it("PREVIOUS sai dạng → ném ngay cả khi payload giải được bằng khoá hiện tại (fail loud)", () => {
      // Arrange
      const payload = encrypt("token");
      vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", randomBytes(16).toString("base64"));

      // Act + Assert
      expect(() => decrypt(payload)).toThrow(/TOKEN_ENCRYPTION_KEY_PREVIOUS/);
    });

    it("PREVIOUS sai dạng không ảnh hưởng encrypt (chỉ dùng khoá hiện tại)", () => {
      // Arrange
      vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", randomBytes(16).toString("base64"));

      // Act
      const payload = encrypt("token");

      // Assert
      expect(payload.startsWith("v2:")).toBe(true);
    });

    it("thiếu khoá hiện tại vẫn là lỗi cấu hình dù có khoá cũ", () => {
      // Arrange
      const oldKey = makeKey();
      const payload = encryptWithKey("token", keyBuffer(oldKey));
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", "");
      vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", oldKey);

      // Act
      const error = catchError(() => decrypt(payload));

      // Assert
      expect(error).not.toBeInstanceOf(TokenDecryptError);
      expect((error as Error).message).toMatch(/chưa được cấu hình/);
    });

    it("PREVIOUS trùng KEY vẫn chạy", () => {
      // Arrange
      const key = makeKey();
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", key);
      vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", key);
      const foreign = encryptWithKey("token", keyBuffer(makeKey()));

      // Act + Assert
      expect(decrypt(encrypt("token"))).toBe("token");
      expect(() => decrypt(foreign)).toThrow(TokenDecryptError);
    });
  });

  describe("TokenDecryptError", () => {
    /** Bắt lỗi do `decrypt` ném; test hỏng nếu không có lỗi. */
    function catchDecrypt(payload: string): unknown {
      try {
        decrypt(payload);
      } catch (error: unknown) {
        return error;
      }
      throw new Error("decrypt không ném");
    }

    function expectTokenDecryptError(error: unknown) {
      expect(error).toBeInstanceOf(TokenDecryptError);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).name).toBe("TokenDecryptError");
    }

    /** Message cố định: không chứa payload, phần nào của payload, hay message của OpenSSL. */
    function expectNoPayloadInMessage(error: unknown, payload: string) {
      const message = (error as Error).message;
      expect(message).not.toBe("");
      if (payload) expect(message).not.toContain(payload);
      for (const part of payload.split(":")) {
        if (part.length > 2) expect(message).not.toContain(part);
      }
      expect(message).not.toMatch(/unable to authenticate|Unsupported state/i);
      expect("cause" in (error as Error)).toBe(false);
    }

    it("payload mã hoá bằng khoá khác → TokenDecryptError, message không chứa payload", () => {
      // Arrange
      const payload = encrypt("ya29.secret-token");
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", makeKey());

      // Act
      const error = catchDecrypt(payload);

      // Assert
      expectTokenDecryptError(error);
      expectNoPayloadInMessage(error, payload);
    });

    it("auth tag bị sửa → TokenDecryptError", () => {
      // Arrange
      const tampered = tamperPart(encrypt("token"), 2);

      // Act
      const error = catchDecrypt(tampered);

      // Assert
      expectTokenDecryptError(error);
      expectNoPayloadInMessage(error, tampered);
    });

    it("ciphertext bị sửa → TokenDecryptError", () => {
      // Arrange
      const tampered = tamperPart(encrypt("token"), 3);

      // Act
      const error = catchDecrypt(tampered);

      // Assert
      expectTokenDecryptError(error);
      expectNoPayloadInMessage(error, tampered);
    });

    it.each([
      ["thiếu tiền tố", () => encrypt("token").split(":").slice(1).join(":")],
      ["phiên bản lạ", () => encrypt("token").replace(/^v2:/, "v9:")],
      ["chuỗi rỗng", () => ""],
      ["chuỗi rác", () => "not-a-payload"],
    ])("payload sai định dạng (%s) → TokenDecryptError, message không chứa payload", (_label, build) => {
      // Arrange
      const payload = build();

      // Act
      const error = catchDecrypt(payload);

      // Assert
      expectTokenDecryptError(error);
      expectNoPayloadInMessage(error, payload);
    });

    it("thiếu khoá khi giải mã vẫn là lỗi cấu hình cũ, không phải TokenDecryptError", () => {
      // Arrange
      const payload = encrypt("token");
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", "");

      // Act
      const error = catchDecrypt(payload);

      // Assert
      expect(error).not.toBeInstanceOf(TokenDecryptError);
      expect((error as Error).name).toBe("Error");
      expect((error as Error).message).toMatch(/chưa được cấu hình/);
    });

    it("khoá sai độ dài khi giải mã vẫn là lỗi cấu hình cũ, không phải TokenDecryptError", () => {
      // Arrange
      const payload = encrypt("token");
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(16).toString("base64"));

      // Act
      const error = catchDecrypt(payload);

      // Assert
      expect(error).not.toBeInstanceOf(TokenDecryptError);
      expect((error as Error).message).toMatch(/32 byte/);
    });
  });

  describe("encryptOptional", () => {
    it.each([
      ["null", null],
      ["undefined", undefined],
      ["empty string", ""],
    ])("returns null for %s", (_label, value) => {
      // Act
      const result = encryptOptional(value);

      // Assert
      expect(result).toBeNull();
    });

    it("returns null for empty input even when the key is not configured", () => {
      // Arrange
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", "");

      // Act
      const result = encryptOptional(null);

      // Assert
      expect(result).toBeNull();
    });

    it("encrypts a non-empty value into a decryptable payload", () => {
      // Arrange
      const plain = "refresh-token";

      // Act
      const result = encryptOptional(plain);

      // Assert
      expect(result).not.toBeNull();
      expect(result?.startsWith("v2:")).toBe(true);
      expect(decrypt(result ?? "")).toBe(plain);
    });
  });

  describe("định dạng v2 gắn ngữ cảnh AAD (T086)", () => {
    it("ciphertext chép sang tài khoản khác, cột khác hoặc nhà cung cấp khác thì không giải được", () => {
      const payload = encrypt("secret");

      expect(() => decrypt(payload, { ...CTX, providerAccountId: "acc-2" })).toThrow(TokenDecryptError);
      expect(() => decrypt(payload, { ...CTX, column: "access_token" })).toThrow(TokenDecryptError);
      expect(() => decrypt(payload, { ...CTX, provider: "github" })).toThrow(TokenDecryptError);
      expect(decrypt(payload)).toBe("secret");
    });

    it("các trường ngữ cảnh không lẫn vào nhau qua dấu phân cách", () => {
      const a = encrypt("secret", { userId: "user-1", provider: "a", providerAccountId: "b:refresh_token", column: "id_token" });
      expect(() => decrypt(a, { userId: "user-1", provider: "a:b", providerAccountId: "refresh_token", column: "id_token" })).toThrow(
        TokenDecryptError,
      );
    });

    it("payload v1 cũ (không có AAD) vẫn giải được với mọi ngữ cảnh, và được nhận ra là legacy", () => {
      const key = process.env.TOKEN_ENCRYPTION_KEY ?? "";
      const legacy = encryptWithKey("old-token", keyBuffer(key));

      expect(legacy.startsWith("v1:")).toBe(true);
      expect(decrypt(legacy)).toBe("old-token");
      expect(decrypt(legacy, { ...CTX, providerAccountId: "acc-khác" })).toBe("old-token");
      expect(cryptoModule.isLegacyPayload(legacy)).toBe(true);
      expect(cryptoModule.isLegacyPayload(encrypt("x"))).toBe(false);
      expect(cryptoModule.isLegacyPayload("rác")).toBe(false);
    });

    it("khoá cũ (PREVIOUS) giải được cả v1 lẫn v2 đúng ngữ cảnh", () => {
      const oldKey = makeKey();
      const newKey = makeKey();
      const v1 = encryptWithKey("a", keyBuffer(oldKey));
      const v2 = encryptWithKey("b", keyBuffer(oldKey), tokenAad(CTX));
      vi.stubEnv("TOKEN_ENCRYPTION_KEY", newKey);
      vi.stubEnv("TOKEN_ENCRYPTION_KEY_PREVIOUS", oldKey);

      expect(decrypt(v1)).toBe("a");
      expect(decrypt(v2)).toBe("b");
      expect(() => decrypt(v2, { ...CTX, column: "id_token" })).toThrow(TokenDecryptError);
    });

    it("v2 thiếu AAD (gọi thấp cấp) không giải được; tag / AAD bị sửa không giải được", () => {
      const key = keyBuffer(process.env.TOKEN_ENCRYPTION_KEY ?? "");
      const v2 = encryptWithKey("s", key, "aad-1");
      expect(decryptWithKey(v2, key)).toBeNull();
      expect(decryptWithKey(v2, key, "aad-2")).toBeNull();
      expect(decryptWithKey(v2, key, "aad-1")).toBe("s");
      expect(decryptWithKey(`${v2}:thừa`, key, "aad-1")).toBeNull();
    });
  });

  describe("userId trong AAD và cờ từ chối v1 (T086)", () => {
    it("đổi chủ sở hữu dòng Account (userId khác) thì không giải được", () => {
      const payload = encrypt("secret");
      expect(() => decrypt(payload, { ...CTX, userId: "user-ke-tan-cong" })).toThrow(TokenDecryptError);
      expect(decrypt(payload)).toBe("secret");
    });

    it("TOKEN_REJECT_LEGACY_V1=1: v1 bị từ chối dù đúng khoá, v2 vẫn giải được; không đặt thì v1 vẫn đọc được", () => {
      const key = keyBuffer(process.env.TOKEN_ENCRYPTION_KEY ?? "");
      const legacy = encryptWithKey("cũ", key);
      expect(decrypt(legacy)).toBe("cũ");

      vi.stubEnv("TOKEN_REJECT_LEGACY_V1", "1");
      expect(() => decrypt(legacy)).toThrow(TokenDecryptError);
      expect(decrypt(encrypt("mới"))).toBe("mới");

      vi.stubEnv("TOKEN_REJECT_LEGACY_V1", "0");
      expect(decrypt(legacy)).toBe("cũ");
    });

    it("v1 bị từ chối cũng không lộ payload trong message", () => {
      vi.stubEnv("TOKEN_REJECT_LEGACY_V1", "1");
      const legacy = encryptWithKey("cũ", keyBuffer(process.env.TOKEN_ENCRYPTION_KEY ?? ""));
      let message = "";
      try {
        decrypt(legacy);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).not.toContain(legacy);
    });
  });
});

