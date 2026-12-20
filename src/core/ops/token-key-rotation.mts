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
import { decryptWithKey, encryptWithKey, parseKey } from "../token-cipher.mts";

export const TOKEN_COLUMNS = ["access_token", "refresh_token", "id_token"] as const;
export type TokenColumn = (typeof TOKEN_COLUMNS)[number];

export type CipherKind = "empty" | "current" | "previous" | "undecryptable";
const CIPHER_KINDS: readonly CipherKind[] = ["empty", "current", "previous", "undecryptable"];

export type RotationKeys = { current: Buffer; previous: Buffer };

/** Cột đọc từ bảng Account: khoá chính ghép (model không có `id`) và ba cột token. */
export const ACCOUNT_SELECT = {
  provider: true,
  providerAccountId: true,
  access_token: true,
  refresh_token: true,
  id_token: true,
} as const satisfies Prisma.AccountSelect;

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
};

type UpdateWhere = AccountKey & Partial<Record<TokenColumn, string>>;

export type UpdateRow = (where: UpdateWhere, data: Partial<Record<TokenColumn, string>>) => Promise<number>;

/** Phần của `prisma.account` mà script dùng. */
export type AccountTable = {
  findMany: (args: { select: typeof ACCOUNT_SELECT }) => Promise<AccountRow[]>;
  updateMany: (args: { where: UpdateWhere; data: Partial<Record<TokenColumn, string>> }) => Promise<{ count: number }>;
};

const HOSTNAME_PATTERN = /^[a-z0-9.-]+$/;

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
  if (!HOSTNAME_PATTERN.test(dbHost) || url.searchParams.has("host")) throw fail();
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
  if (!previousRaw) throw new Error("Thiếu TOKEN_ENCRYPTION_KEY_PREVIOUS (khoá cũ).");
  const current = parseKey(currentRaw, "TOKEN_ENCRYPTION_KEY");
  const previous = parseKey(previousRaw, "TOKEN_ENCRYPTION_KEY_PREVIOUS");
  if (current.equals(previous)) {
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
function classifyValue(value: string | null, keys: RotationKeys): { kind: CipherKind; previousPlain: string | null } {
  if (!value) return { kind: "empty", previousPlain: null };
  if (decryptWithKey(value, keys.current) !== null) return { kind: "current", previousPlain: null };
  const plain = decryptWithKey(value, keys.previous);
  if (plain !== null) return { kind: "previous", previousPlain: plain };
  return { kind: "undecryptable", previousPlain: null };
}

export function classify(value: string | null, keys: RotationKeys): CipherKind {
  return classifyValue(value, keys).kind;
}

/** Phân loại ba cột của một dòng; giữ plaintext của các cột khoá cũ để mã hoá lại. */
export function classifyRow(
  row: AccountRow,
  keys: RotationKeys,
): { kinds: Record<TokenColumn, CipherKind>; previousPlain: Partial<Record<TokenColumn, string>> } {
  const kinds: Record<TokenColumn, CipherKind> = {
    access_token: "empty",
    refresh_token: "empty",
    id_token: "empty",
  };
  const previousPlain: Partial<Record<TokenColumn, string>> = {};
  for (const column of TOKEN_COLUMNS) {
    const result = classifyValue(row[column], keys);
    kinds[column] = result.kind;
    if (result.previousPlain !== null) previousPlain[column] = result.previousPlain;
  }
  return { kinds, previousPlain };
}

/** Luôn trả `kinds`; `plan` là `null` nếu dòng không có cột nào cần đổi. */
export function planRow(
  row: AccountRow,
  keys: RotationKeys,
): { kinds: Record<TokenColumn, CipherKind>; plan: RowPlan | null } {
  const { kinds, previousPlain } = classifyRow(row, keys);
  const where: Partial<Record<TokenColumn, string>> = {};
  const data: Partial<Record<TokenColumn, string>> = {};
  for (const column of TOKEN_COLUMNS) {
    const plain = previousPlain[column];
    const old = row[column];
    if (plain === undefined || !old) continue;
    where[column] = old;
    data[column] = encryptWithKey(plain, keys.current);
  }
  if (Object.keys(data).length === 0) return { kinds, plan: null };
  const key = { provider: row.provider, providerAccountId: row.providerAccountId };
  return { kinds, plan: { key, where, data } };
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

  for (const row of rows) {
    const { kinds, plan } = planRow(row, keys);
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
        previousWritten += Object.keys(plan.data).length;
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
  };
}

/** Đọc bảng Account rồi chạy `rotateAccounts`, ghi bằng `updateMany` có điều kiện. */
export async function rotateAccountTable(
  table: AccountTable,
  keys: RotationKeys,
  options: { apply: boolean },
): Promise<RotationSummary> {
  const rows = await table.findMany({ select: ACCOUNT_SELECT });
  return rotateAccounts(rows, keys, {
    apply: options.apply,
    updateRow: async (where, data) => (await table.updateMany({ where, data })).count,
  });
}

function undecryptableTotal(summary: RotationSummary): number {
  return TOKEN_COLUMNS.reduce((sum, c) => sum + summary.counts[c].undecryptable, 0);
}

/** 0: xong sạch. 2: còn việc hoặc cần chú ý (người chạy không được bỏ khoá cũ). */
export function rotationExitCode(summary: RotationSummary): 0 | 2 {
  if (undecryptableTotal(summary) > 0 || summary.skippedConcurrent > 0 || summary.failed > 0) return 2;
  return summary.remainingPrevious > 0 ? 2 : 0;
}

const CAN_REMOVE_PREVIOUS =
  "Không còn giá trị nào dùng khoá cũ: có thể bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS rồi redeploy.";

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
  lines.push(`Số dòng cần mã hoá lại bằng khoá mới: ${summary.rowsToRotate}`);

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
