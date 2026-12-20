import { randomBytes } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { describe, expect, expectTypeOf, it, vi } from "vitest";

import { decryptWithKey, encryptWithKey } from "@/core/token-cipher.mts";
import {
  ACCOUNT_SELECT,
  classify,
  formatSummary,
  planRow,
  rotateAccounts,
  rotateAccountTable,
  rotationExitCode,
  validateRotationEnv,
  type AccountRow,
  type AccountTable,
  type RotationKeys,
  type UpdateRow,
} from "./token-key-rotation.mts";

const currentKey = randomBytes(32);
const previousKey = randomBytes(32);
const thirdKey = randomBytes(32);
const keys: RotationKeys = { current: currentKey, previous: previousKey };

const DB_URL = "postgresql://dbuser:s3cretpass@db.example.neon.tech:5432/app?sslmode=require";

const encCurrent = (plain: string) => encryptWithKey(plain, currentKey);
const encPrevious = (plain: string) => encryptWithKey(plain, previousKey);

function row(overrides: Partial<AccountRow> = {}): AccountRow {
  return {
    provider: "google",
    providerAccountId: "acc1",
    access_token: null,
    refresh_token: null,
    id_token: null,
    ...overrides,
  };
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
    const { kinds, plan } = planRow(
      row({ access_token: currentAccess, refresh_token: oldRefresh, id_token: encryptWithKey("z", thirdKey) }),
      keys,
    );

    expect(plan).not.toBeNull();
    expect(Object.keys(plan!.data)).toEqual(["refresh_token"]);
    expect(plan!.where).toEqual({ refresh_token: oldRefresh });
    expect(plan!.key).toEqual({ provider: "google", providerAccountId: "acc1" });
    expect(decryptWithKey(plan!.data.refresh_token!, currentKey)).toBe("refresh-plain");
    expect(kinds).toEqual({ access_token: "current", refresh_token: "previous", id_token: "undecryptable" });
  });

  it("returns a null plan but still the kinds when nothing needs rotating", () => {
    expect(planRow(row({ access_token: encCurrent("a") }), keys)).toEqual({
      kinds: { access_token: "current", refresh_token: "empty", id_token: "empty" },
      plan: null,
    });
    expect(planRow(row(), keys).plan).toBeNull();
  });

  it("mixed row: only old-key columns appear in where/data, undecryptable and null are untouched", () => {
    const oldAccess = encPrevious("a");
    const { plan } = planRow(
      row({ access_token: oldAccess, refresh_token: encCurrent("r"), id_token: "garbage" }),
      keys,
    );
    expect(Object.keys(plan!.where)).toEqual(["access_token"]);
    expect(Object.keys(plan!.data)).toEqual(["access_token"]);
  });
});

/** "DB" giả có trạng thái: UPDATE có điều kiện trên mảng rows. */
function fakeDb(store: AccountRow[]): UpdateRow {
  return async (where, data) => {
    const target = store.find(
      (r) => r.provider === where.provider && r.providerAccountId === where.providerAccountId,
    );
    if (!target) return 0;
    for (const column of ["access_token", "refresh_token", "id_token"] as const) {
      const expected = where[column];
      if (expected !== undefined && target[column] !== expected) return 0;
    }
    Object.assign(target, data);
    return 1;
  };
}

describe("rotateAccounts", () => {
  const rows = (): AccountRow[] => [
    row({ providerAccountId: "a", access_token: encPrevious("a1"), refresh_token: encPrevious("a2"), id_token: encCurrent("a3") }),
    row({ providerAccountId: "b", access_token: encCurrent("b1"), refresh_token: null }),
    row({ providerAccountId: "c", refresh_token: encryptWithKey("c", thirdKey) }),
  ];

  it("dry-run never calls updateRow but reports the work", async () => {
    const updateRow = vi.fn<UpdateRow>(async () => 1);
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
    const updateRow = vi.fn<UpdateRow>(async () => 1);
    const summary = await rotateAccounts(input, keys, { apply: true, updateRow });

    expect(updateRow).toHaveBeenCalledTimes(1);
    const [where, data] = updateRow.mock.calls[0]!;
    expect(where).toEqual({ provider: "google", providerAccountId: "a", access_token: input[0]!.access_token, refresh_token: input[0]!.refresh_token });
    expect(decryptWithKey(data.access_token!, currentKey)).toBe("a1");
    expect(decryptWithKey(data.refresh_token!, currentKey)).toBe("a2");
    expect(summary.written).toBe(1);
    expect(summary.skippedConcurrent).toBe(0);
    expect(summary.remainingPrevious).toBe(0);
  });

  it("counts rows whose conditional update affected 0 rows as skipped", async () => {
    const updateRow = vi.fn<UpdateRow>(async () => 0);
    const summary = await rotateAccounts(rows(), keys, { apply: true, updateRow });

    expect(summary.written).toBe(0);
    expect(summary.skippedConcurrent).toBe(1);
    expect(summary.remainingPrevious).toBe(2);
  });

  it("second run over already rotated data has nothing to do", async () => {
    const store = rows();
    const updateRow = fakeDb(store);
    await rotateAccounts(store, keys, { apply: true, updateRow });

    const spy = vi.fn(updateRow);
    const second = await rotateAccounts(store, keys, { apply: true, updateRow: spy });

    expect(spy).not.toHaveBeenCalled();
    expect(second.rowsToRotate).toBe(0);
    expect(second.remainingPrevious).toBe(0);
  });
});

describe("rotateAccounts (edge cases)", () => {
  it("passes only old-key columns in where/data for a mixed row", async () => {
    const oldAccess = encPrevious("a");
    const newRefresh = encCurrent("r");
    const updateRow = vi.fn<UpdateRow>(async () => 1);
    const store = [row({ providerAccountId: "m", access_token: oldAccess, refresh_token: newRefresh, id_token: "garbage" })];
    await rotateAccounts(store, keys, { apply: true, updateRow });
    const [where, data] = updateRow.mock.calls[0]!;
    expect(where).toEqual({ provider: "google", providerAccountId: "m", access_token: oldAccess });
    expect(Object.keys(data)).toEqual(["access_token"]);
  });

  it("counts a throwing updateRow as failed, keeps going and never exposes the message", async () => {
    const store = [
      row({ providerAccountId: "a", access_token: encPrevious("1") }),
      row({ providerAccountId: "b", access_token: encPrevious("2") }),
      row({ providerAccountId: "c", access_token: encPrevious("3") }),
    ];
    const inner = fakeDb(store);
    const updateRow: UpdateRow = async (where, data) => {
      if (where.providerAccountId === "b") throw Object.assign(new Error("secret-url postgresql://u:pw@h/db"), { code: "P1001" });
      return inner(where, data);
    };
    const summary = await rotateAccounts(store, keys, { apply: true, updateRow });
    expect(summary.failed).toBe(1);
    expect(summary.written).toBe(2);
    expect(summary.remainingPrevious).toBe(1);
    expect(rotationExitCode(summary)).toBe(2);
    const text = formatSummary(summary, { apply: true });
    expect(text).toContain("P1001");
    expect(text).toContain("chạy lại");
    expect(text).not.toContain("secret-url");
    expect(text).not.toContain("pw@h");
    expect(text).not.toContain("có thể bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS");
  });

  it("partial write (one row count 0) leaves remainingPrevious and exit code 2", async () => {
    const store = [row({ providerAccountId: "a", access_token: encPrevious("1") }), row({ providerAccountId: "b", access_token: encPrevious("2") })];
    const inner = fakeDb(store);
    const updateRow: UpdateRow = async (where, data) => (where.providerAccountId === "b" ? 0 : inner(where, data));
    const summary = await rotateAccounts(store, keys, { apply: true, updateRow });
    expect(summary.remainingPrevious).toBe(1);
    expect(summary.skippedConcurrent).toBe(1);
    expect(rotationExitCode(summary)).toBe(2);
  });

  it("stateful fake DB: apply then rerun finds nothing and exits 0", async () => {
    const store = [
      row({ providerAccountId: "a", access_token: encPrevious("1"), refresh_token: encPrevious("2") }),
      row({ providerAccountId: "b", id_token: encPrevious("3") }),
    ];
    const first = await rotateAccounts(store, keys, { apply: true, updateRow: fakeDb(store) });
    expect(first.written).toBe(2);
    expect(rotationExitCode(first)).toBe(0);
    const second = await rotateAccounts(store, keys, { apply: true, updateRow: fakeDb(store) });
    expect(second.rowsToRotate).toBe(0);
    expect(rotationExitCode(second)).toBe(0);
    expect(decryptWithKey(store[0]!.access_token!, currentKey)).toBe("1");
  });

  it("mistaken key (everything undecryptable): no 'can remove' sentence, exit code 2 in both modes", async () => {
    const store = [row({ providerAccountId: "a", access_token: encryptWithKey("x", thirdKey), refresh_token: encryptWithKey("y", thirdKey) })];
    for (const apply of [false, true]) {
      const summary = await rotateAccounts(store, keys, { apply, updateRow: fakeDb(store) });
      const text = formatSummary(summary, { apply });
      expect(text).not.toContain("có thể bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS");
      expect(text).toContain("nhập nhầm khoá");
      expect(rotationExitCode(summary)).toBe(2);
    }
  });

  it("dry-run exit code is 2 while old-key values remain, 0 when nothing is left", async () => {
    const pending = await rotateAccounts([row({ access_token: encPrevious("x") })], keys, {
      apply: false,
      updateRow: async () => 1,
    });
    expect(rotationExitCode(pending)).toBe(2);
    const clean = await rotateAccounts([row({ access_token: encCurrent("x") })], keys, {
      apply: false,
      updateRow: async () => 1,
    });
    expect(rotationExitCode(clean)).toBe(0);
  });
});

// Lỗi T067: script select `id`, cột không có trên Account (PrismaClientValidationError khi chạy thật).
// Đối chiếu mọi tên cột mà script gửi cho Prisma với DMMF sinh từ prisma/schema.prisma.
describe("rotateAccountTable against the real Account model", () => {
  it("the real prisma.account delegate satisfies AccountTable (checked by typecheck)", () => {
    expectTypeOf<PrismaClient["account"]>().toExtend<AccountTable>();
  });

  const model = Prisma.dmmf.datamodel.models.find((m) => m.name === "Account")!;
  const columns: string[] = model.fields.filter((f) => f.kind !== "object").map((f) => f.name);
  const primaryKey = [...model.primaryKey!.fields];

  function fakeTable(store: AccountRow[]) {
    const update = fakeDb(store);
    const findMany = vi.fn<AccountTable["findMany"]>(async () => store.map((r) => ({ ...r })));
    const updateMany = vi.fn<AccountTable["updateMany"]>(async ({ where, data }) => ({
      count: await update(where, data),
    }));
    return { findMany, updateMany };
  }

  const stored = (): AccountRow[] => [
    row({ access_token: encPrevious("1"), refresh_token: encPrevious("2"), id_token: encPrevious("3") }),
    row({ provider: "github", access_token: encPrevious("4") }),
  ];

  it("selects only real columns, including the whole primary key", async () => {
    const table = fakeTable(stored());
    await rotateAccountTable(table, keys, { apply: false });

    expect(table.findMany).toHaveBeenCalledExactlyOnceWith({ select: ACCOUNT_SELECT });
    const selected = Object.keys(ACCOUNT_SELECT);
    expect(columns).toEqual(expect.arrayContaining(selected));
    expect(selected).toEqual(expect.arrayContaining(primaryKey));
    expect(table.updateMany).not.toHaveBeenCalled();
  });

  it("updates by the primary key plus the old ciphertext, using only real columns", async () => {
    const store = stored();
    const before = store.map((r) => ({ ...r }));
    const table = fakeTable(store);
    const summary = await rotateAccountTable(table, keys, { apply: true });

    expect(summary.written).toBe(2);
    expect(table.updateMany).toHaveBeenCalledTimes(2);
    for (const [index, [{ where, data }]] of table.updateMany.mock.calls.entries()) {
      expect(Object.keys(where).sort()).toEqual([...primaryKey, ...Object.keys(data)].sort());
      expect(columns).toEqual(expect.arrayContaining([...Object.keys(where), ...Object.keys(data)]));
      for (const [column, value] of Object.entries(where)) {
        expect(value).toBe(before[index]![column as keyof AccountRow]);
      }
    }
    expect(decryptWithKey(store[1]!.access_token!, currentKey)).toBe("4");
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
    expect(result.dbHost).toBe("db.example.neon.tech");
    expect(result.apply).toBe(false);
  });

  const HOST = "db.example.neon.tech";

  it("accepts --apply with the matching --expect-host in any order", () => {
    expect(validateRotationEnv(okEnv, ["--apply", `--expect-host=${HOST}`]).apply).toBe(true);
    expect(validateRotationEnv(okEnv, [`--expect-host=${HOST}`, "--apply"]).dbHost).toBe(HOST);
  });

  it("rejects --apply without --expect-host", () => {
    expect(() => validateRotationEnv(okEnv, ["--apply"])).toThrow(/expect-host/);
    expect(() => validateRotationEnv(okEnv, ["--apply", "--expect-host="])).toThrow(/expect-host/);
  });

  it("rejects --expect-host without --apply", () => {
    expect(() => validateRotationEnv(okEnv, [`--expect-host=${HOST}`])).toThrow(/--apply/);
  });

  it("rejects a wrong host and names both hosts but no secrets", () => {
    const message = messageOf(() => validateRotationEnv(okEnv, ["--apply", "--expect-host=other.example.com"]));
    expect(message).toContain("other.example.com");
    expect(message).toContain(HOST);
    expectNoSecrets(message);
  });

  it("rejects unknown or repeated arguments", () => {
    expect(() => validateRotationEnv(okEnv, ["--force"])).toThrow();
    expect(() => validateRotationEnv(okEnv, ["--apply", "--apply", `--expect-host=${HOST}`])).toThrow();
    expect(() => validateRotationEnv(okEnv, ["--apply", `--expect-host=${HOST}`, "extra"])).toThrow();
  });

  it("rejects a hostname outside [a-z0-9.-] without printing the URL", () => {
    const message = messageOf(() =>
      validateRotationEnv({ ...okEnv, DATABASE_URL: "postgresql://dbuser:s3cretpass@[::1]:5432/app" }, []),
    );
    expect(message).toContain("DATABASE_URL");
    expectNoSecrets(message);
  });

  it("compares --expect-host case-insensitively", () => {
    expect(validateRotationEnv(okEnv, ["--apply", `--expect-host=${HOST.toUpperCase()}`]).dbHost).toBe(HOST);
  });

  it("rejects a host query parameter without printing the value", () => {
    const message = messageOf(() =>
      validateRotationEnv({ ...okEnv, DATABASE_URL: `${DB_URL}&host=evil.example.com&x=s3cretpass` }, []),
    );
    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("evil.example.com");
    expectNoSecrets(message);
  });

  it("rejects a URL whose parsed host differs from the text after the last @", () => {
    const message = messageOf(() =>
      validateRotationEnv({ ...okEnv, DATABASE_URL: "postgresql://u:12/ab@realhost/db" }, []),
    );
    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("12/ab");
    expect(message).not.toContain("realhost");
    expect(message).not.toMatch(/\bu\b/);
  });

  it("rejects a host that only matches the text after the last @ as a prefix", () => {
    const message = messageOf(() =>
      validateRotationEnv({ ...okEnv, DATABASE_URL: "postgresql://u:1/x@ultra/db" }, []),
    );
    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("ultra");
  });

  it("accepts a standard Neon pooler URL without a port", () => {
    const result = validateRotationEnv(
      {
        ...okEnv,
        DATABASE_URL:
          "postgresql://user:pass@ep-cool-name-123456-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require",
      },
      [],
    );
    expect(result.dbHost).toBe("ep-cool-name-123456-pooler.ap-southeast-1.aws.neon.tech");
  });

  it("rejects a missing or unparsable DATABASE_URL without printing it", () => {
    expect(() => validateRotationEnv({ ...okEnv, DATABASE_URL: undefined }, [])).toThrow(/DATABASE_URL/);
    const message = messageOf(() => validateRotationEnv({ ...okEnv, DATABASE_URL: "not a url s3cretpass" }, []));
    expect(message).toContain("DATABASE_URL");
    expect(message).not.toContain("s3cretpass");
  });
});

describe("formatSummary", () => {
  it("prints counts only, never token material", async () => {
    const plainTokens = ["plain-access-token", "plain-refresh-token"];
    const oldAccess = encPrevious(plainTokens[0]!);
    const oldRefresh = encPrevious(plainTokens[1]!);
    const input = [row({ providerAccountId: "a", access_token: oldAccess, refresh_token: oldRefresh })];
    const summary = await rotateAccounts(input, keys, { apply: true, updateRow: async () => 1 });

    const text = formatSummary(summary, { apply: true });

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
    const text = formatSummary(summary, { apply: false });
    expect(text).toContain("dry-run");
    expect(text).toContain("--apply");
    expect(text).toContain("Còn 1 giá trị dùng khoá cũ: chạy với --apply --expect-host=<hostname>; CHƯA được bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS.");
    expect(text.split("\n").at(-1)).toContain("CHƯA được bỏ");
  });

  it("dry-run with nothing on the old key says PREVIOUS can be removed", async () => {
    const summary = await rotateAccounts([row({ access_token: encCurrent("x") })], keys, {
      apply: false,
      updateRow: async () => 1,
    });
    const text = formatSummary(summary, { apply: false });
    expect(text.split("\n").at(-1)).toBe(
      "Không còn giá trị nào dùng khoá cũ: có thể bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS rồi redeploy.",
    );
  });

  it("apply with no old-key values left says PREVIOUS can be removed", async () => {
    const summary = await rotateAccounts([row({ access_token: encPrevious("x") })], keys, {
      apply: true,
      updateRow: async () => 1,
    });
    expect(formatSummary(summary, { apply: true })).toContain("TOKEN_ENCRYPTION_KEY_PREVIOUS");
  });

  it("asks to rerun when rows changed mid-run", async () => {
    const summary = await rotateAccounts([row({ access_token: encPrevious("x") })], keys, {
      apply: true,
      updateRow: async () => 0,
    });
    const text = formatSummary(summary, { apply: true });
    expect(text).toContain("chạy lại");
    expect(text).not.toContain("có thể bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS");
  });
});
