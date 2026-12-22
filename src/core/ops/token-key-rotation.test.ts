import { randomBytes } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { describe, expect, expectTypeOf, it, vi } from "vitest";

import { decryptWithKey, encryptWithKey, payloadVersion } from "@/core/token-cipher.mts";
import {
  ACCOUNT_SELECT,
  ACCOUNT_BATCH_SIZE,
  classify,
  columnAad,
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
/** Giá trị `v2` đã niêm phong bằng khoá hiện tại cho đúng ô (user-1 / google / tài khoản / cột): không cần làm gì thêm. */
const sealed = (plain: string, providerAccountId: string, column: "access_token" | "refresh_token" | "id_token") =>
  encryptWithKey(plain, currentKey, columnAad({ userId: "user-1", provider: "google", providerAccountId }, column));

function row(overrides: Partial<AccountRow> = {}): AccountRow {
  return {
    userId: "user-1",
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
    const planRowSource = { userId: "user-1", provider: "google", providerAccountId: "acc1" };
    const oldRefresh = encPrevious("refresh-plain");
    const currentAccess = sealed("access-plain", "acc1", "access_token");
    const { kinds, plan } = planRow(
      row({ access_token: currentAccess, refresh_token: oldRefresh, id_token: encryptWithKey("z", thirdKey) }),
      keys,
    );

    expect(plan).not.toBeNull();
    expect(Object.keys(plan!.data)).toEqual(["refresh_token"]);
    expect(plan!.where).toEqual({ refresh_token: oldRefresh });
    expect(plan!.key).toEqual({ provider: "google", providerAccountId: "acc1" });
    expect(payloadVersion(plan!.data.refresh_token!)).toBe("v2");
    expect(decryptWithKey(plan!.data.refresh_token!, currentKey, columnAad(planRowSource, "refresh_token"))).toBe("refresh-plain");
    // AAD của ô khác hoặc tài khoản khác thì không giải được.
    expect(decryptWithKey(plan!.data.refresh_token!, currentKey, columnAad(planRowSource, "access_token"))).toBeNull();
    expect(decryptWithKey(plan!.data.refresh_token!, currentKey, columnAad({ ...planRowSource, providerAccountId: "khac" }, "refresh_token"))).toBeNull();
    expect(kinds).toEqual({ access_token: "current", refresh_token: "previous", id_token: "undecryptable" });
  });

  it("returns a null plan but still the kinds when nothing needs rotating", () => {
    expect(planRow(row({ access_token: sealed("a", "acc1", "access_token") }), keys)).toEqual({
      kinds: { access_token: "current", refresh_token: "empty", id_token: "empty" },
      plan: null,
      legacyColumns: 0,
    });
    expect(planRow(row(), keys).plan).toBeNull();
  });

  it("mixed row: only old-key columns appear in where/data, undecryptable and null are untouched", () => {
    const oldAccess = encPrevious("a");
    const { plan } = planRow(
      row({ access_token: oldAccess, refresh_token: sealed("r", "acc1", "refresh_token"), id_token: "garbage" }),
      keys,
    );
    expect(Object.keys(plan!.where)).toEqual(["access_token"]);
    expect(Object.keys(plan!.data)).toEqual(["access_token"]);
  });
});

/** Lọc theo `where` keyset của `rotateAccountTable` (OR: provider lớn hơn | cùng provider và id lớn hơn). */
function afterKeyset<T extends { provider: string; providerAccountId: string }>(sorted: T[], where: unknown): T[] {
  if (!where) return sorted;
  const [byProvider, sameProvider] = (where as { OR: { provider: string | { gt: string }; providerAccountId?: { gt: string } }[] }).OR;
  const gtProvider = (byProvider!.provider as { gt: string }).gt;
  const sameName = sameProvider!.provider as string;
  const gtId = sameProvider!.providerAccountId!.gt;
  return sorted.filter((r) => r.provider > gtProvider || (r.provider === sameName && r.providerAccountId > gtId));
}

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
    row({ providerAccountId: "a", access_token: encPrevious("a1"), refresh_token: encPrevious("a2"), id_token: sealed("a3", "a", "id_token") }),
    row({ providerAccountId: "b", access_token: sealed("b1", "b", "access_token"), refresh_token: null }),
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
    const keyA = { userId: "user-1", provider: "google", providerAccountId: "a" };
    expect(decryptWithKey(data.access_token!, currentKey, columnAad(keyA, "access_token"))).toBe("a1");
    expect(decryptWithKey(data.refresh_token!, currentKey, columnAad(keyA, "refresh_token"))).toBe("a2");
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
    const newRefresh = sealed("r", "m", "refresh_token");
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
    expect(decryptWithKey(store[0]!.access_token!, currentKey, columnAad(store[0]!, "access_token"))).toBe("1");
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
    const clean = await rotateAccounts([row({ access_token: sealed("x", "acc1", "access_token") })], keys, {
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
    const findMany = vi.fn<AccountTable["findMany"]>(async ({ where, take }) => {
      const sorted = [...store].sort((x, y) => `${x.provider}/${x.providerAccountId}`.localeCompare(`${y.provider}/${y.providerAccountId}`));
      return afterKeyset(sorted, where).slice(0, take).map((r) => ({ ...r }));
    });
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

    expect(table.findMany).toHaveBeenCalledExactlyOnceWith({
      select: ACCOUNT_SELECT,
      orderBy: [{ provider: "asc" }, { providerAccountId: "asc" }],
      take: ACCOUNT_BATCH_SIZE,
    });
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
    for (const [{ where, data }] of table.updateMany.mock.calls) {
      expect(Object.keys(where).sort()).toEqual([...primaryKey, ...Object.keys(data)].sort());
      expect(columns).toEqual(expect.arrayContaining([...Object.keys(where), ...Object.keys(data)]));
      // Lô đọc theo thứ tự khoá chính nên không còn khớp theo chỉ số: tìm dòng gốc theo khoá.
      const original = before.find((r) => r.provider === where.provider && r.providerAccountId === where.providerAccountId)!;
      for (const [column, value] of Object.entries(where)) {
        expect(value).toBe(original[column as keyof AccountRow]);
      }
    }
    expect(decryptWithKey(store[1]!.access_token!, currentKey, columnAad(store[1]!, "access_token"))).toBe("4");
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

  it.each(["hostaddr=10.0.0.1", "HOST=evil.example.com", "HostAddr=10.0.0.1"])(
    "rejects %s in the query (any letter case, host and hostaddr) without printing it (T086)",
    (override) => {
      const message = messageOf(() =>
        validateRotationEnv({ ...okEnv, DATABASE_URL: `${DB_URL}&${override}&x=s3cretpass` }, []),
      );
      expect(message).toContain("DATABASE_URL");
      expect(message).not.toContain(override.split("=")[1]!);
      expectNoSecrets(message);
    },
  );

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
    const summary = await rotateAccounts([row({ access_token: sealed("x", "acc1", "access_token") })], keys, {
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

describe("rotateAccountTable theo lô (T086)", () => {
  function manyRows(count: number): AccountRow[] {
    return Array.from({ length: count }, (_, index) =>
      row({ providerAccountId: `acc-${String(index).padStart(5, "0")}`, access_token: encPrevious(`t${index}`) }),
    );
  }

  function tableOver(store: AccountRow[]) {
    const update = fakeDb(store);
    const findMany = vi.fn<AccountTable["findMany"]>(async ({ where, take }) => {
      const sorted = [...store].sort((x, y) => x.providerAccountId.localeCompare(y.providerAccountId));
      return afterKeyset(sorted, where).slice(0, take).map((r) => ({ ...r }));
    });
    const updateMany = vi.fn<AccountTable["updateMany"]>(async ({ where, data }) => ({ count: await update(where, data) }));
    return { findMany, updateMany };
  }

  it("đọc nhiều lượt có con trỏ, gộp đủ mọi dòng, mỗi lượt không quá ACCOUNT_BATCH_SIZE", async () => {
    const total = ACCOUNT_BATCH_SIZE * 2 + 37;
    const store = manyRows(total);
    const table = tableOver(store);

    const summary = await rotateAccountTable(table, keys, { apply: true });

    expect(summary.totalRows).toBe(total);
    expect(summary.written).toBe(total);
    expect(summary.counts.access_token.previous).toBe(total);
    expect(summary.remainingPrevious).toBe(0);
    expect(rotationExitCode(summary)).toBe(0);
    expect(table.findMany).toHaveBeenCalledTimes(3);
    for (const [args] of table.findMany.mock.calls) expect(args.take).toBe(ACCOUNT_BATCH_SIZE);
    expect(table.findMany.mock.calls[0]![0].where).toBeUndefined();
    expect(table.findMany.mock.calls[1]![0].where).toEqual({
      OR: [
        { provider: { gt: "google" } },
        { provider: "google", providerAccountId: { gt: `acc-${String(ACCOUNT_BATCH_SIZE - 1).padStart(5, "0")}` } },
      ],
    });
    expect(payloadVersion(store[0]!.access_token!)).toBe("v2");
  });

  it("đúng bội số của cỡ lô: lượt cuối rỗng kết thúc vòng; bảng rỗng → tóm tắt rỗng", async () => {
    const exact = tableOver(manyRows(ACCOUNT_BATCH_SIZE));
    expect((await rotateAccountTable(exact, keys, { apply: false })).totalRows).toBe(ACCOUNT_BATCH_SIZE);
    expect(exact.findMany).toHaveBeenCalledTimes(2);

    const empty = tableOver([]);
    const summary = await rotateAccountTable(empty, keys, { apply: true });
    expect(summary.totalRows).toBe(0);
    expect(rotationExitCode(summary)).toBe(0);
  });
});

describe("nâng định dạng v1 → v2 và cấu hình (T086)", () => {
  const legacyRow = () => row({ providerAccountId: "old", access_token: encCurrent("tok-a"), refresh_token: encCurrent("tok-r") });

  it("v1 giải được bằng khoá hiện tại vẫn là current nhưng được lên kế hoạch nâng lên v2 cùng khoá", () => {
    const source = { userId: "user-1", provider: "google", providerAccountId: "old" };
    const { kinds, plan, legacyColumns } = planRow(legacyRow(), keys);

    expect(kinds).toEqual({ access_token: "current", refresh_token: "current", id_token: "empty" });
    expect(legacyColumns).toBe(2);
    expect(Object.keys(plan!.data).sort()).toEqual(["access_token", "refresh_token"]);
    expect(payloadVersion(plan!.data.access_token!)).toBe("v2");
    expect(decryptWithKey(plan!.data.access_token!, currentKey, columnAad(source, "access_token"))).toBe("tok-a");
    expect(decryptWithKey(plan!.data.refresh_token!, currentKey, columnAad(source, "refresh_token"))).toBe("tok-r");
  });

  it("dry-run đếm v1 còn lại và thoát mã 2; apply nâng hết, chạy lại thì sạch và thoát mã 0", async () => {
    const store = [legacyRow()];
    const dry = await rotateAccounts(store, keys, { apply: false, updateRow: fakeDb(store) });
    expect(dry.remainingLegacy).toBe(2);
    expect(rotationExitCode(dry)).toBe(2);
    expect(formatSummary(dry, { apply: false })).toContain("Còn 2 giá trị v1");

    const applied = await rotateAccounts(store, keys, { apply: true, updateRow: fakeDb(store) });
    expect(applied.written).toBe(1);
    expect(applied.remainingLegacy).toBe(0);
    expect(rotationExitCode(applied)).toBe(0);
    expect(payloadVersion(store[0]!.access_token!)).toBe("v2");

    const again = await rotateAccounts(store, keys, { apply: true, updateRow: fakeDb(store) });
    expect(again.rowsToRotate).toBe(0);
    expect(again.remainingLegacy).toBe(0);
    expect(formatSummary(again, { apply: true })).toContain("TOKEN_REJECT_LEGACY_V1=1");
  });

  it("nâng v1 bị bỏ qua khi giá trị đổi giữa chừng (cập nhật có điều kiện 0 dòng) → còn v1, thoát mã 2", async () => {
    const summary = await rotateAccounts([legacyRow()], keys, { apply: true, updateRow: async () => 0 });
    expect(summary.skippedConcurrent).toBe(1);
    expect(summary.remainingLegacy).toBe(2);
    expect(rotationExitCode(summary)).toBe(2);
  });

  it("v2 của tài khoản khác bị chép sang dòng này → undecryptable, không bị ghi đè", () => {
    const stolen = sealed("của người khác", "other", "access_token");
    const { kinds, plan } = planRow(row({ providerAccountId: "me", access_token: stolen }), keys);
    expect(kinds.access_token).toBe("undecryptable");
    expect(plan).toBeNull();
  });

  it("v2 gắn userId: đổi chủ dòng Account thì không giải được", () => {
    const value = sealed("x", "acc1", "access_token");
    const { kinds } = planRow(row({ userId: "user-ke-tan-cong", access_token: value }), keys);
    expect(kinds.access_token).toBe("undecryptable");
  });
});

describe("validateRotationEnv: khoá cũ tuỳ chọn và allowlist query (T086)", () => {
  const base = { TOKEN_ENCRYPTION_KEY: currentKey.toString("base64"), DATABASE_URL: DB_URL };

  it("không đặt khoá cũ → chế độ chỉ nâng định dạng: previous = current", () => {
    const result = validateRotationEnv(base, []);
    expect(result.previous.equals(result.current)).toBe(true);
  });

  it("đặt khoá cũ giống khoá mới vẫn bị từ chối", () => {
    expect(() => validateRotationEnv({ ...base, TOKEN_ENCRYPTION_KEY_PREVIOUS: base.TOKEN_ENCRYPTION_KEY }, [])).toThrow(/không được giống/);
  });

  it("khoá sai dạng (base64url) bị từ chối, message không lộ giá trị", () => {
    const bad = currentKey.toString("base64url");
    let message = "";
    try {
      validateRotationEnv({ ...base, TOKEN_ENCRYPTION_KEY: bad }, []);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("TOKEN_ENCRYPTION_KEY");
    expect(message).not.toContain(bad);
  });

  it.each(["service=pg_prod", "options=-c%20search_path%3Devil", "sslrootcert=/tmp/x", "target_session_attrs=any"])(
    "tham số query ngoài allowlist (%s) bị từ chối",
    (extra) => {
      const message = (() => {
        try {
          validateRotationEnv({ ...base, DATABASE_URL: `${DB_URL}&${extra}` }, []);
          return "";
        } catch (error) {
          return (error as Error).message;
        }
      })();
      expect(message).toContain("DATABASE_URL");
      expect(message).not.toContain(extra.split("=")[1]!);
    },
  );

  it("tham số trong allowlist (kể cả chữ hoa) được chấp nhận", () => {
    const url = "postgresql://u:p@db.example.neon.tech/app?sslmode=require&channel_binding=require&Connection_Limit=5&pgbouncer=true";
    expect(validateRotationEnv({ ...base, DATABASE_URL: url }, []).dbHost).toBe("db.example.neon.tech");
  });
});

describe("rotateAccountTable: dòng con trỏ bị xoá giữa hai lô (T086)", () => {
  it("keyset không bỏ sót dòng phía sau khi dòng cuối của lô trước biến mất", async () => {
    const total = ACCOUNT_BATCH_SIZE + 50;
    const store: AccountRow[] = Array.from({ length: total }, (_, index) =>
      row({ providerAccountId: `acc-${String(index).padStart(5, "0")}`, access_token: encPrevious(`t${index}`) }),
    );
    let batches = 0;
    const findMany = vi.fn<AccountTable["findMany"]>(async ({ where, take }) => {
      const sorted = [...store].sort((x, y) => x.providerAccountId.localeCompare(y.providerAccountId));
      const after = (where as { OR: { provider: { gt: string } | string; providerAccountId?: { gt: string } }[] } | undefined)?.OR;
      const gtId = after ? after[1]!.providerAccountId!.gt : undefined;
      const rows = sorted.filter((r) => gtId === undefined || r.providerAccountId > gtId).slice(0, take);
      batches += 1;
      // Sau lô đầu, xoá đúng dòng cuối của lô đó (người dùng xoá tài khoản giữa lúc script chạy).
      if (batches === 1) store.splice(store.findIndex((r) => r.providerAccountId === rows[rows.length - 1]!.providerAccountId), 1);
      return rows.map((r) => ({ ...r }));
    });
    const update = fakeDb(store);
    const updateMany = vi.fn<AccountTable["updateMany"]>(async ({ where, data }) => ({ count: await update(where, data) }));

    const summary = await rotateAccountTable({ findMany, updateMany }, keys, { apply: false });

    // Lô 1 đủ ACCOUNT_BATCH_SIZE dòng (kể cả dòng bị xoá sau đó), lô 2 đủ 50 dòng còn lại: không bỏ sót.
    expect(summary.totalRows).toBe(total);
    expect(summary.counts.access_token.previous).toBe(total);
    expect(findMany).toHaveBeenCalledTimes(2);
  });
});

