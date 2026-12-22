// Logic thuần của script đổi khoá token (T047): kiểm tra môi trường, phân loại từng giá trị,
// lập kế hoạch mã hoá lại và tóm tắt kết quả. Phần I/O (argv, tạo PrismaClient, in ra) nằm ở
// `scripts/rotate-token-key.mjs`; file này chỉ chạm DB qua `AccountTable` truyền vào nên test được
// bằng bảng giả. Mọi tên cột gửi cho Prisma khai ở đây, vì `tsc` không kiểm file `.mjs`.
//
// Ràng buộc giống `token-cipher.mts`: script Node import thẳng file này (type stripping, Node 24),
// nên đuôi `.mts`, chỉ import `./token-cipher.mts` và `node:*`, không `server-only`, không `@/`,
// Prisma chỉ được `import type` (bị xoá lúc chạy), không đọc process.env (env truyền vào qua tham số), chỉ dùng cú pháp TS xoá được.
//
// An toàn: không hàm nào trả hay ném message chứa token, khoá, ciphertext hay DATABASE_URL đầy đủ;
// chỉ có số đếm và `host` của database.
import type { Account, Prisma } from "@prisma/client";
import { decryptWithKey, encryptWithKey, parseKey, payloadVersion, tokenAad } from "../token-cipher.mts";

export const TOKEN_COLUMNS = ["access_token", "refresh_token", "id_token"] as const;
export type TokenColumn = (typeof TOKEN_COLUMNS)[number];

export type CipherKind = "empty" | "current" | "previous" | "undecryptable";
const CIPHER_KINDS: readonly CipherKind[] = ["empty", "current", "previous", "undecryptable"];

export type RotationKeys = { current: Buffer; previous: Buffer };

/** Cột đọc từ bảng Account: khoá chính ghép (model không có `id`) và ba cột token. */
export const ACCOUNT_SELECT = {
  userId: true,
  provider: true,
  providerAccountId: true,
  access_token: true,
  refresh_token: true,
  id_token: true,
} as const satisfies Prisma.AccountSelect;

/** Thứ tự ổn định theo khoá chính ghép, để phân trang bằng con trỏ. */
export const ACCOUNT_ORDER: Prisma.AccountOrderByWithRelationInput[] = [{ provider: "asc" }, { providerAccountId: "asc" }];

/** Số dòng Account đọc mỗi lượt (T086): bảng lớn không bị kéo cả vào bộ nhớ một lần. */
export const ACCOUNT_BATCH_SIZE = 200;

export type AccountKey = Pick<Account, "provider" | "providerAccountId">;
export type AccountRow = Pick<Account, keyof typeof ACCOUNT_SELECT>;

export type RowPlan = {
  key: AccountKey;
  /** Ciphertext cũ của các cột sẽ đổi (điều kiện cho UPDATE có điều kiện, chưa gồm khoá chính). */
  where: Partial<Record<TokenColumn, string>>;
  /** Ciphertext mới (khoá hiện tại) cho các cột đó. */
  data: Partial<Record<TokenColumn, string>>;
};

export type RotationSummary = {
  totalRows: number;
  rowsToRotate: number;
  counts: Record<TokenColumn, Record<CipherKind, number>>;
  /** Số dòng đã ghi (count > 0). Luôn 0 khi dry-run. */
  written: number;
  /** Số dòng UPDATE ảnh hưởng 0 dòng vì giá trị đổi giữa chừng (app refresh token). */
  skippedConcurrent: number;
  /** Số dòng mà updateRow ném lỗi. */
  failed: number;
  /** Số dòng lỗi theo nhãn lỗi (tên + mã, không có message). */
  errorLabels: Record<string, number>;
  /** Số giá trị còn mã hoá bằng khoá cũ sau lần chạy này. */
  remainingPrevious: number;
  /** Số giá trị còn ở định dạng cũ `v1` (không AAD) sau lần chạy này. 0 → có thể đặt `TOKEN_REJECT_LEGACY_V1=1`. */
  remainingLegacy: number;
};

type UpdateWhere = AccountKey & Partial<Record<TokenColumn, string>>;

export type UpdateRow = (where: UpdateWhere, data: Partial<Record<TokenColumn, string>>) => Promise<number>;

/** Phần của `prisma.account` mà script dùng. */
export type AccountTable = {
  findMany: (args: {
    select: typeof ACCOUNT_SELECT;
    orderBy: Prisma.AccountOrderByWithRelationInput[];
    take: number;
    where?: Prisma.AccountWhereInput;
  }) => Promise<AccountRow[]>;
  updateMany: (args: { where: UpdateWhere; data: Partial<Record<TokenColumn, string>> }) => Promise<{ count: number }>;
};

const HOSTNAME_PATTERN = /^[a-z0-9.-]+$/;

/**
 * Tham số query của chuỗi kết nối được chấp nhận (không phân biệt hoa thường): chỉ những tham số Prisma / Neon dùng
 * cho TLS, pool và schema. Mọi tham số khác (`host`, `hostaddr`, `service`, `options`, `sslrootcert`, …) có thể
 * đổi đích kết nối khác với host đã in, nên bị từ chối (allowlist, T086) thay vì chặn từng tên.
 */
const ALLOWED_QUERY_PARAMS: ReadonlySet<string> = new Set([
  "sslmode",
  "sslaccept",
  "channel_binding",
  "connect_timeout",
  "connection_limit",
  "pool_timeout",
  "pgbouncer",
  "schema",
]);

function hasDisallowedQueryParam(url: URL): boolean {
  for (const key of url.searchParams.keys()) {
    if (!ALLOWED_QUERY_PARAMS.has(key.toLowerCase())) return true;
  }
  return false;
}

/** Host của DATABASE_URL; mọi lỗi dùng một message cố định, không bao giờ chứa chuỗi kết nối. */
function readDatabaseHost(databaseUrl: string): string {
  const fail = () => new Error("DATABASE_URL không đọc được host.");
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw fail();
  }
  const dbHost = url.hostname;
  if (!HOSTNAME_PATTERN.test(dbHost) || hasDisallowedQueryParam(url)) throw fail();
  // Mật khẩu chưa mã hoá % (chứa / ? #) làm URL parser đọc sai host: host phải nằm ngay sau '@' cuối.
  const at = databaseUrl.lastIndexOf("@");
  if (at !== -1) {
    // Host phải đứng ngay sau "@" cuối và kết thúc ở ranh giới (":", "/", "?", "#" hoặc hết chuỗi):
    // chỉ so tiền tố thì "u:1/x@ultra/db" (host đọc nhầm là "u") vẫn lọt.
    const afterAt = databaseUrl.slice(at + 1).toLowerCase();
    const next = afterAt.charAt(dbHost.length);
    if (!afterAt.startsWith(dbHost) || (next !== "" && !":/?#".includes(next))) throw fail();
  }
  return dbHost;
}

export function validateRotationEnv(
  env: Record<string, string | undefined>,
  argv: string[],
): { current: Buffer; previous: Buffer; dbHost: string; apply: boolean } {
  const usage =
    "Tham số không hợp lệ. Chỉ chấp nhận không tham số (dry-run) hoặc --apply --expect-host=<hostname>.";
  let apply = false;
  let expectHost: string | null = null;
  for (const arg of argv) {
    if (arg === "--apply" && !apply) apply = true;
    else if (arg.startsWith("--expect-host=") && expectHost === null) expectHost = arg.slice("--expect-host=".length);
    else throw new Error(usage);
  }
  if (expectHost !== null && !apply) throw new Error("--expect-host chỉ dùng cùng --apply.");
  if (apply && !expectHost) {
    throw new Error("--apply bắt buộc đi kèm --expect-host=<hostname> (hostname của database định ghi).");
  }

  const currentRaw = env.TOKEN_ENCRYPTION_KEY;
  const previousRaw = env.TOKEN_ENCRYPTION_KEY_PREVIOUS;
  if (!currentRaw) throw new Error("Thiếu TOKEN_ENCRYPTION_KEY (khoá mới).");
  const current = parseKey(currentRaw, "TOKEN_ENCRYPTION_KEY");
  // Không đặt khoá cũ = chỉ nâng định dạng `v1` → `v2` bằng khoá hiện tại (T086), không đổi khoá.
  const previous = previousRaw ? parseKey(previousRaw, "TOKEN_ENCRYPTION_KEY_PREVIOUS") : current;
  if (previousRaw && current.equals(previous)) {
    throw new Error("TOKEN_ENCRYPTION_KEY và TOKEN_ENCRYPTION_KEY_PREVIOUS không được giống nhau.");
  }
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("Thiếu DATABASE_URL.");
  const dbHost = readDatabaseHost(databaseUrl);
  if (apply && expectHost?.toLowerCase() !== dbHost) {
    // Hostname không phải bí mật nên được in để người chạy đối chiếu.
    throw new Error(`--expect-host (${String(expectHost)}) không khớp host của DATABASE_URL (${dbHost}).`);
  }
  return { current, previous, dbHost, apply };
}

/** Giải mã đúng một lần mỗi giá trị: thử khoá hiện tại trước, rồi khoá cũ. */
function classifyValue(
  value: string | null,
  keys: RotationKeys,
  aad?: string,
): { kind: CipherKind; previousPlain: string | null; legacyPlain: string | null } {
  if (!value) return { kind: "empty", previousPlain: null, legacyPlain: null };
  const currentPlain = decryptWithKey(value, keys.current, aad);
  // `v1` (không AAD) giải được bằng khoá hiện tại: vẫn là "current" nhưng sẽ được nâng lên `v2` (T086).
  if (currentPlain !== null) {
    return { kind: "current", previousPlain: null, legacyPlain: payloadVersion(value) === "v1" ? currentPlain : null };
  }
  const plain = decryptWithKey(value, keys.previous, aad);
  if (plain !== null) return { kind: "previous", previousPlain: plain, legacyPlain: null };
  return { kind: "undecryptable", previousPlain: null, legacyPlain: null };
}

/**
 * `aad` là AAD của ô đang xét (`tokenAad` theo tài khoản + cột): giá trị `v2` chỉ giải được khi đúng AAD, giá trị
 * `v1` cũ bỏ qua nó. Thiếu `aad` thì `v2` coi như không giải mã được.
 */
export function classify(value: string | null, keys: RotationKeys, aad?: string): CipherKind {
  return classifyValue(value, keys, aad).kind;
}

/** AAD của một ô token trong bảng Account (cùng định nghĩa với `crypto.ts`: userId + provider + providerAccountId + cột). */
export function columnAad(row: Pick<AccountRow, "userId" | "provider" | "providerAccountId">, column: TokenColumn): string {
  return tokenAad({ userId: row.userId, provider: row.provider, providerAccountId: row.providerAccountId, column });
}

/** Phân loại ba cột của một dòng; giữ plaintext của các cột khoá cũ để mã hoá lại. */
export function classifyRow(
  row: AccountRow,
  keys: RotationKeys,
): {
  kinds: Record<TokenColumn, CipherKind>;
  previousPlain: Partial<Record<TokenColumn, string>>;
  legacyPlain: Partial<Record<TokenColumn, string>>;
} {
  const kinds: Record<TokenColumn, CipherKind> = {
    access_token: "empty",
    refresh_token: "empty",
    id_token: "empty",
  };
  const previousPlain: Partial<Record<TokenColumn, string>> = {};
  const legacyPlain: Partial<Record<TokenColumn, string>> = {};
  for (const column of TOKEN_COLUMNS) {
    const result = classifyValue(row[column], keys, columnAad(row, column));
    kinds[column] = result.kind;
    if (result.previousPlain !== null) previousPlain[column] = result.previousPlain;
    if (result.legacyPlain !== null) legacyPlain[column] = result.legacyPlain;
  }
  return { kinds, previousPlain, legacyPlain };
}

/** Luôn trả `kinds`; `plan` là `null` nếu dòng không có cột nào cần đổi. */
export function planRow(
  row: AccountRow,
  keys: RotationKeys,
): { kinds: Record<TokenColumn, CipherKind>; plan: RowPlan | null; legacyColumns: number } {
  const { kinds, previousPlain, legacyPlain } = classifyRow(row, keys);
  const where: Partial<Record<TokenColumn, string>> = {};
  const data: Partial<Record<TokenColumn, string>> = {};
  for (const column of TOKEN_COLUMNS) {
    // Khoá cũ → mã hoá lại bằng khoá mới; `v1` khoá hiện tại → nâng lên `v2` (cùng khoá). Cả hai ghi `v2`.
    const plain = previousPlain[column] ?? legacyPlain[column];
    const old = row[column];
    if (plain === undefined || !old) continue;
    where[column] = old;
    // Luôn ghi `v2` gắn AAD của ô này (T086), kể cả khi giá trị cũ là `v1`.
    data[column] = encryptWithKey(plain, keys.current, columnAad(row, column));
  }
  const legacyColumns = Object.keys(legacyPlain).length;
  if (Object.keys(data).length === 0) return { kinds, plan: null, legacyColumns };
  const key = { provider: row.provider, providerAccountId: row.providerAccountId };
  return { kinds, plan: { key, where, data }, legacyColumns };
}

function emptyCounts(): Record<TokenColumn, Record<CipherKind, number>> {
  const zero = (): Record<CipherKind, number> => ({ empty: 0, current: 0, previous: 0, undecryptable: 0 });
  return { access_token: zero(), refresh_token: zero(), id_token: zero() };
}

/** Chỉ tên lỗi và mã (nếu có), không bao giờ message. */
export function errorLabel(error: unknown): string {
  const name = error instanceof Error ? error.name : "UnknownError";
  const code = (error as { code?: unknown; errorCode?: unknown } | null)?.code ??
    (error as { errorCode?: unknown } | null)?.errorCode;
  return typeof code === "string" || typeof code === "number" ? `${name} (code ${code})` : name;
}

/**
 * Duyệt từng dòng; khi `apply` thì gọi `updateRow({ ...khoáChính, ...ciphertextCũ }, dữLiệuMới)` và nhận số
 * dòng bị ảnh hưởng (như `updateMany().count`). Dry-run không gọi `updateRow`. Lỗi của một dòng
 * được đếm vào `failed` rồi tiếp tục dòng khác.
 */
export async function rotateAccounts(
  rows: readonly AccountRow[],
  keys: RotationKeys,
  options: { apply: boolean; updateRow: UpdateRow },
): Promise<RotationSummary> {
  const counts = emptyCounts();
  const errorLabels: Record<string, number> = {};
  let rowsToRotate = 0;
  let written = 0;
  let skippedConcurrent = 0;
  let failed = 0;
  let previousTotal = 0;
  let previousWritten = 0;
  let legacyTotal = 0;
  let legacyWritten = 0;

  for (const row of rows) {
    const { kinds, plan, legacyColumns } = planRow(row, keys);
    legacyTotal += legacyColumns;
    for (const column of TOKEN_COLUMNS) {
      counts[column][kinds[column]] += 1;
      if (kinds[column] === "previous") previousTotal += 1;
    }
    if (!plan) continue;
    rowsToRotate += 1;
    if (!options.apply) continue;
    try {
      const affected = await options.updateRow({ ...plan.key, ...plan.where }, plan.data);
      if (affected > 0) {
        written += 1;
        previousWritten += Object.keys(plan.data).length - legacyColumns;
        legacyWritten += legacyColumns;
      } else {
        skippedConcurrent += 1;
      }
    } catch (error) {
      failed += 1;
      const label = errorLabel(error);
      errorLabels[label] = (errorLabels[label] ?? 0) + 1;
    }
  }

  return {
    totalRows: rows.length,
    rowsToRotate,
    counts,
    written,
    skippedConcurrent,
    failed,
    errorLabels,
    remainingPrevious: previousTotal - previousWritten,
    remainingLegacy: legacyTotal - legacyWritten,
  };
}

/** Cộng hai bản tóm tắt (các lượt đọc theo lô). */
function mergeSummaries(a: RotationSummary, b: RotationSummary): RotationSummary {
  const counts = emptyCounts();
  const errorLabels: Record<string, number> = { ...a.errorLabels };
  for (const [label, n] of Object.entries(b.errorLabels)) errorLabels[label] = (errorLabels[label] ?? 0) + n;
  for (const column of TOKEN_COLUMNS) {
    for (const kind of CIPHER_KINDS) counts[column][kind] = a.counts[column][kind] + b.counts[column][kind];
  }
  return {
    totalRows: a.totalRows + b.totalRows,
    rowsToRotate: a.rowsToRotate + b.rowsToRotate,
    counts,
    written: a.written + b.written,
    skippedConcurrent: a.skippedConcurrent + b.skippedConcurrent,
    failed: a.failed + b.failed,
    errorLabels,
    remainingPrevious: a.remainingPrevious + b.remainingPrevious,
    remainingLegacy: a.remainingLegacy + b.remainingLegacy,
  };
}

/**
 * Điều kiện "sau dòng `last`" theo thứ tự `ACCOUNT_ORDER` (keyset): dùng `where` thay vì `cursor` vì `cursor`
 * trả mảng rỗng khi chính dòng con trỏ bị xoá giữa hai lô, làm vòng lặp dừng sớm và bỏ sót phần còn lại.
 */
function afterKey(last: AccountKey): Prisma.AccountWhereInput {
  return {
    OR: [
      { provider: { gt: last.provider } },
      { provider: last.provider, providerAccountId: { gt: last.providerAccountId } },
    ],
  };
}

/**
 * Đọc bảng Account theo lô `ACCOUNT_BATCH_SIZE` dòng (keyset theo khoá chính, sắp theo provider rồi
 * providerAccountId) và chạy `rotateAccounts` từng lô, ghi bằng `updateMany` có điều kiện; trả tổng các lô.
 * Khoá chính không đổi khi ghi, và dòng bị xoá giữa chừng không làm lệch lô sau.
 */
export async function rotateAccountTable(
  table: AccountTable,
  keys: RotationKeys,
  options: { apply: boolean },
): Promise<RotationSummary> {
  const updateRow: UpdateRow = async (where, data) => (await table.updateMany({ where, data })).count;
  let summary = await rotateAccounts([], keys, { apply: options.apply, updateRow });
  let last: AccountKey | undefined;
  for (;;) {
    const rows = await table.findMany({
      select: ACCOUNT_SELECT,
      orderBy: ACCOUNT_ORDER,
      take: ACCOUNT_BATCH_SIZE,
      ...(last ? { where: afterKey(last) } : {}),
    });
    if (rows.length === 0) break;
    summary = mergeSummaries(summary, await rotateAccounts(rows, keys, { apply: options.apply, updateRow }));
    const tail = rows[rows.length - 1]!;
    last = { provider: tail.provider, providerAccountId: tail.providerAccountId };
    if (rows.length < ACCOUNT_BATCH_SIZE) break;
  }
  return summary;
}

function undecryptableTotal(summary: RotationSummary): number {
  return TOKEN_COLUMNS.reduce((sum, c) => sum + summary.counts[c].undecryptable, 0);
}

/** 0: xong sạch. 2: còn việc hoặc cần chú ý (người chạy không được bỏ khoá cũ). */
export function rotationExitCode(summary: RotationSummary): 0 | 2 {
  if (undecryptableTotal(summary) > 0 || summary.skippedConcurrent > 0 || summary.failed > 0) return 2;
  return summary.remainingPrevious > 0 || summary.remainingLegacy > 0 ? 2 : 0;
}

const CAN_REMOVE_PREVIOUS =
  "Không còn giá trị nào dùng khoá cũ: có thể bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS rồi redeploy.";

const CAN_REJECT_LEGACY =
  "Không còn giá trị v1: có thể đặt TOKEN_REJECT_LEGACY_V1=1 rồi redeploy để app ngừng nhận định dạng cũ.";

/** Dòng gợi ý về `v1` còn lại. */
function legacyHint(summary: RotationSummary, apply: boolean): string {
  if (summary.remainingLegacy > 0) {
    return apply
      ? `Còn ${summary.remainingLegacy} giá trị v1: hãy chạy lại script.`
      : `Còn ${summary.remainingLegacy} giá trị v1: chạy với --apply --expect-host=<hostname> để nâng lên v2.`;
  }
  return CAN_REJECT_LEGACY;
}

const KIND_LABELS: Record<CipherKind, string> = {
  current: "khoá mới",
  previous: "khoá cũ",
  undecryptable: "không giải mã được",
  empty: "trống",
};

/** Chuỗi nhiều dòng cho người chạy: chỉ số đếm, không có dữ liệu nhạy cảm (host in ở script). */
export function formatSummary(summary: RotationSummary, options: { apply: boolean }): string {
  const lines = [
    `Chế độ: ${options.apply ? "APPLY (có ghi)" : "dry-run (không ghi gì)"}`,
    `Tổng số dòng Account: ${summary.totalRows}`,
  ];
  for (const column of TOKEN_COLUMNS) {
    const parts = CIPHER_KINDS.map((kind) => `${KIND_LABELS[kind]}: ${summary.counts[column][kind]}`);
    lines.push(`  ${column} -> ${parts.join(", ")}`);
  }
  lines.push(`Số dòng cần mã hoá lại (khoá cũ → khoá mới, hoặc nâng v1 → v2): ${summary.rowsToRotate}`);
  lines.push(`Giá trị còn định dạng v1 (không AAD) sau lần chạy này: ${summary.remainingLegacy}`);
  lines.push(legacyHint(summary, options.apply));

  const undecryptable = undecryptableTotal(summary);
  if (undecryptable > 0) {
    lines.push(
      `Cảnh báo: ${undecryptable} giá trị không giải mã được bằng khoá nào, script không đụng tới. ` +
        "Có thể đã nhập nhầm khoá cũ/mới, hoặc người dùng đó phải kết nối Google lại. Chưa được bỏ khoá cũ.",
    );
  }

  if (!options.apply) {
    lines.push(
      summary.rowsToRotate > 0
        ? "Đây là dry-run, chưa ghi gì. Đối chiếu host đã in rồi chạy lại với: --apply --expect-host=<hostname>"
        : "Đây là dry-run. Không có dòng nào cần đổi.",
    );
    if (summary.remainingPrevious > 0) {
      lines.push(
        `Còn ${summary.remainingPrevious} giá trị dùng khoá cũ: chạy với --apply --expect-host=<hostname>; CHƯA được bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS.`,
      );
    } else if (undecryptable === 0) {
      lines.push(CAN_REMOVE_PREVIOUS);
    }
    return lines.join("\n");
  }

  lines.push(`Đã ghi: ${summary.written} dòng.`);
  if (summary.skippedConcurrent > 0) {
    lines.push(
      `Bỏ qua ${summary.skippedConcurrent} dòng vì giá trị đã đổi giữa chừng (app vừa refresh token). Hãy chạy lại script.`,
    );
  }
  if (summary.failed > 0) {
    const detail = Object.entries(summary.errorLabels)
      .map(([label, n]) => `${label} x${n}`)
      .join(", ");
    lines.push(`Lỗi khi ghi ${summary.failed} dòng (${detail}). Hãy chạy lại script.`);
  }
  const clean = summary.remainingPrevious === 0 && undecryptable === 0 && summary.skippedConcurrent === 0 && summary.failed === 0;
  if (clean) {
    lines.push(CAN_REMOVE_PREVIOUS);
  } else if (summary.remainingPrevious > 0) {
    lines.push(`Còn ${summary.remainingPrevious} giá trị dùng khoá cũ: chưa được bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS.`);
  } else {
    lines.push("Chưa được bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS cho đến khi xử lý các mục ở trên.");
  }
  return lines.join("\n");
}
