import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { decryptWithKey, encryptWithKey } from "./token-cipher.mts";
import {
  classify,
  formatSummary,
  planRow,
  rotateAccounts,
  validateRotationEnv,
  type AccountRow,
  type RotationKeys,
} from "./token-key-rotation.mts";

const currentKey = randomBytes(32);
const previousKey = randomBytes(32);
const thirdKey = randomBytes(32);
const keys: RotationKeys = { current: currentKey, previous: previousKey };

const DB_URL = "postgresql://dbuser:s3cretpass@db.example.neon.tech:5432/app?sslmode=require";

const encCurrent = (plain: string) => encryptWithKey(plain, currentKey);
const encPrevious = (plain: string) => encryptWithKey(plain, previousKey);

function row(overrides: Partial<AccountRow> = {}): AccountRow {
  return { id: "acc1", access_token: null, refresh_token: null, id_token: null, ...overrides };
}

describe("classify", () => {
  it("returns empty for null and empty string", () => {
    expect(classify(null, keys)).toBe("empty");
    expect(classify("", keys)).toBe("empty");
  });

  it("returns current for a value sealed with the current key", () => {
    expect(classify(encCurrent("x"), keys)).toBe("current");
  });

  it("returns previous for a value sealed with the previous key", () => {
    expect(classify(encPrevious("x"), keys)).toBe("previous");
  });

  it("returns undecryptable for a third key or garbage", () => {
    expect(classify(encryptWithKey("x", thirdKey), keys)).toBe("undecryptable");
    expect(classify("not-a-payload", keys)).toBe("undecryptable");
  });
});

describe("planRow", () => {
  it("rotates only the columns sealed with the previous key", () => {
    const oldRefresh = encPrevious("refresh-plain");
    const currentAccess = encCurrent("access-plain");
    const plan = planRow(
      row({ access_token: currentAccess, refresh_token: oldRefresh, id_token: encryptWithKey("z", thirdKey) }),
      keys,
    );

    expect(plan).not.toBeNull();
    expect(Object.keys(plan!.data)).toEqual(["refresh_token"]);
    expect(plan!.where).toEqual({ refresh_token: oldRefresh });
    expect(plan!.id).toBe("acc1");
    expect(decryptWithKey(plan!.data.refresh_token!, currentKey)).toBe("refresh-plain");
    expect(plan!.kinds).toEqual({ access_token: "current", refresh_token: "previous", id_token: "undecryptable" });
  });

  it("returns null when nothing needs rotating", () => {
    expect(planRow(row({ access_token: encCurrent("a") }), keys)).toBeNull();
    expect(planRow(row(), keys)).toBeNull();
  });
});

describe("rotateAccounts", () => {
  const rows = (): AccountRow[] => [
    row({ id: "a", access_token: encPrevious("a1"), refresh_token: encPrevious("a2"), id_token: encCurrent("a3") }),
    row({ id: "b", access_token: encCurrent("b1"), refresh_token: null }),
    row({ id: "c", refresh_token: encryptWithKey("c", thirdKey) }),
  ];

  it("dry-run never calls updateRow but reports the work", async () => {
    const updateRow = vi.fn(async () => 1);
    const summary = await rotateAccounts(rows(), keys, { apply: false, updateRow });

    expect(updateRow).not.toHaveBeenCalled();
    expect(summary.totalRows).toBe(3);
    expect(summary.rowsToRotate).toBe(1);
    expect(summary.written).toBe(0);
    expect(summary.counts.access_token.previous).toBe(1);
    expect(summary.counts.refresh_token.previous).toBe(1);
    expect(summary.counts.refresh_token.undecryptable).toBe(1);
    expect(summary.counts.id_token.current).toBe(1);
    expect(summary.counts.id_token.empty).toBe(2);
    expect(summary.remainingPrevious).toBe(2);
  });

  it("apply calls updateRow once per changed row with id and old ciphertext", async () => {
    const input = rows();
    const updateRow = vi.fn(async () => 1);
    const summary = await rotateAccounts(input, keys, { apply: true, updateRow });

    expect(updateRow).toHaveBeenCalledTimes(1);
    const [where, data] = updateRow.mock.calls[0] as unknown as [Record<string, string>, Record<string, string>];
    expect(where).toEqual({ id: "a", access_token: input[0]!.access_token, refresh_token: input[0]!.refresh_token });
    expect(decryptWithKey(data.access_token!, currentKey)).toBe("a1");
    expect(decryptWithKey(data.refresh_token!, currentKey)).toBe("a2");
    expect(summary.written).toBe(1);
    expect(summary.skippedConcurrent).toBe(0);
    expect(summary.remainingPrevious).toBe(0);
  });

  it("counts rows whose conditional update affected 0 rows as skipped", async () => {
    const updateRow = vi.fn(async () => 0);
    const summary = await rotateAccounts(rows(), keys, { apply: true, updateRow });

    expect(summary.written).toBe(0);
    expect(summary.skippedConcurrent).toBe(1);
    expect(summary.remainingPrevious).toBe(2);
  });

  it("second run over already rotated data has nothing to do", async () => {
    const store = rows();
    const updateRow = async (where: Record<string, string>, data: Record<string, string>) => {
      const target = store.find((r) => r.id === where.id)!;
      Object.assign(target, data);
      return 1;
    };
    await rotateAccounts(store, keys, { apply: true, updateRow });

    const spy = vi.fn(updateRow);
    const second = await rotateAccounts(store, keys, { apply: true, updateRow: spy });

    expect(spy).not.toHaveBeenCalled();
    expect(second.rowsToRotate).toBe(0);
    expect(second.remainingPrevious).toBe(0);
  });
});

describe("validateRotationEnv", () => {
  const currentB64 = currentKey.toString("base64");
  const previousB64 = previousKey.toString("base64");
  const okEnv = {
    TOKEN_ENCRYPTION_KEY: currentB64,
    TOKEN_ENCRYPTION_KEY_PREVIOUS: previousB64,
    DATABASE_URL: DB_URL,
  };

  function messageOf(fn: () => unknown): string {
    try {
      fn();
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error("expected to throw");
  }

  function expectNoSecrets(message: string) {
    for (const secret of [currentB64, previousB64, DB_URL, "s3cretpass", "dbuser"]) {
      expect(message).not.toContain(secret);
    }
  }

  it("returns keys, host without credentials and apply=false by default", () => {
    const result = validateRotationEnv(okEnv, []);
    expect(result.current.equals(currentKey)).toBe(true);
    expect(result.previous.equals(previousKey)).toBe(true);
    expect(result.dbHost).toBe("db.example.neon.tech:5432");
    expect(result.apply).toBe(false);
  });

  it("accepts exactly --apply", () => {
    expect(validateRotationEnv(okEnv, ["--apply"]).apply).toBe(true);
  });

  it("rejects unknown or extra arguments", () => {
    expect(() => validateRotationEnv(okEnv, ["--force"])).toThrow();
    expect(() => validateRotationEnv(okEnv, ["--apply", "--apply"])).toThrow();
  });

  it("rejects a missing current or previous key", () => {
    expect(() => validateRotationEnv({ ...okEnv, TOKEN_ENCRYPTION_KEY: undefined }, [])).toThrow(/TOKEN_ENCRYPTION_KEY/);
    expect(() => validateRotationEnv({ ...okEnv, TOKEN_ENCRYPTION_KEY_PREVIOUS: "" }, [])).toThrow(
      /TOKEN_ENCRYPTION_KEY_PREVIOUS/,
    );
  });

  it("rejects a malformed key without leaking its value", () => {
    const bad = Buffer.from("short").toString("base64");
    const message = messageOf(() => validateRotationEnv({ ...okEnv, TOKEN_ENCRYPTION_KEY_PREVIOUS: bad }, []));
    expect(message).toContain("TOKEN_ENCRYPTION_KEY_PREVIOUS");
    expect(message).not.toContain(bad);
    expectNoSecrets(message);
  });

  it("rejects identical keys without leaking them", () => {
    const message = messageOf(() => validateRotationEnv({ ...okEnv, TOKEN_ENCRYPTION_KEY_PREVIOUS: currentB64 }, []));
    expect(message.length).toBeGreaterThan(0);
    expectNoSecrets(message);
  });

  it("rejects a missing or unparsable DATABASE_URL without printing it", () => {
    expect(() => validateRotationEnv({ ...okEnv, DATABASE_URL: undefined }, [])).toThrow(/DATABASE_URL/);
    const message = messageOf(() => validateRotationEnv({ ...okEnv, DATABASE_URL: "not a url s3cretpass" }, []));
    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("s3cretpass");
  });
});

describe("formatSummary", () => {
  it("prints counts and host only, never token material", async () => {
    const plainTokens = ["plain-access-token", "plain-refresh-token"];
    const oldAccess = encPrevious(plainTokens[0]!);
    const oldRefresh = encPrevious(plainTokens[1]!);
    const input = [row({ id: "a", access_token: oldAccess, refresh_token: oldRefresh })];
    const summary = await rotateAccounts(input, keys, { apply: true, updateRow: async () => 1 });

    const text = formatSummary(summary, { apply: true, dbHost: "db.example.neon.tech:5432" });

    expect(text).toContain("db.example.neon.tech:5432");
    for (const secret of [
      ...plainTokens,
      currentKey.toString("base64"),
      previousKey.toString("base64"),
      oldAccess,
      oldRefresh,
      DB_URL,
      "s3cretpass",
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it("dry-run says it wrote nothing and needs --apply", async () => {
    const summary = await rotateAccounts([row({ access_token: encPrevious("x") })], keys, {
      apply: false,
      updateRow: async () => 1,
    });
    const text = formatSummary(summary, { apply: false, dbHost: "h" });
    expect(text).toContain("dry-run");
    expect(text).toContain("--apply");
  });

  it("apply with no old-key values left says PREVIOUS can be removed", async () => {
    const summary = await rotateAccounts([row({ access_token: encPrevious("x") })], keys, {
      apply: true,
      updateRow: async () => 1,
    });
    expect(formatSummary(summary, { apply: true, dbHost: "h" })).toContain("TOKEN_ENCRYPTION_KEY_PREVIOUS");
  });

  it("asks to rerun when rows changed mid-run", async () => {
    const summary = await rotateAccounts([row({ access_token: encPrevious("x") })], keys, {
      apply: true,
      updateRow: async () => 0,
    });
    const text = formatSummary(summary, { apply: true, dbHost: "h" });
    expect(text).toContain("chạy lại");
    expect(text).not.toContain("có thể bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS");
  });
});
