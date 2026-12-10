// Logic thuần của script đổi khoá token (T047): kiểm tra môi trường, phân loại từng giá trị,
// lập kế hoạch mã hoá lại và tóm tắt kết quả. Phần I/O (argv, Prisma, in ra) nằm ở
// `scripts/rotate-token-key.mjs`; file này không chạm DB nên test được bằng writer giả.
//
// Ràng buộc giống `token-cipher.mts`: script Node import thẳng file này (type stripping, Node 24),
// nên đuôi `.mts`, chỉ import `./token-cipher.mts` và `node:*`, không `server-only`, không `@/`,
// không Prisma, không đọc process.env (env truyền vào qua tham số), chỉ dùng cú pháp TS xoá được.
//
// An toàn: không hàm nào trả hay ném message chứa token, khoá, ciphertext hay DATABASE_URL đầy đủ;
// chỉ có số đếm và `host` của database.
import { decryptWithKey, encryptWithKey, parseKey } from "./token-cipher.mts";

export const TOKEN_COLUMNS = ["access_token", "refresh_token", "id_token"] as const;
export type TokenColumn = (typeof TOKEN_COLUMNS)[number];

export type CipherKind = "empty" | "current" | "previous" | "undecryptable";
const CIPHER_KINDS: readonly CipherKind[] = ["empty", "current", "previous", "undecryptable"];

export type RotationKeys = { current: Buffer; previous: Buffer };

export type AccountRow = { id: string } & Record<TokenColumn, string | null>;

export type RowPlan = {
  id: string;
  /** Ciphertext cũ của các cột sẽ đổi (điều kiện cho UPDATE có điều kiện, chưa gồm `id`). */
  where: Partial<Record<TokenColumn, string>>;
  /** Ciphertext mới (khoá hiện tại) cho các cột đó. */
  data: Partial<Record<TokenColumn, string>>;
  /** Loại của cả ba cột, để đếm. */
  kinds: Record<TokenColumn, CipherKind>;
};

export type RotationSummary = {
  totalRows: number;
  rowsToRotate: number;
  counts: Record<TokenColumn, Record<CipherKind, number>>;
  /** Số dòng đã ghi (count > 0). Luôn 0 khi dry-run. */
  written: number;
  /** Số dòng UPDATE ảnh hưởng 0 dòng vì giá trị đổi giữa chừng (app refresh token). */
  skippedConcurrent: number;
  /** Số giá trị còn mã hoá bằng khoá cũ sau lần chạy này. */
  remainingPrevious: number;
};

export type UpdateRow = (where: Record<string, string>, data: Record<string, string>) => Promise<number>;

export function validateRotationEnv(
  env: Record<string, string | undefined>,
  argv: string[],
): { current: Buffer; previous: Buffer; dbHost: string; apply: boolean } {
  if (argv.length > 1 || (argv.length === 1 && argv[0] !== "--apply")) {
    throw new Error("Tham số không hợp lệ. Chỉ chấp nhận không tham số (dry-run) hoặc đúng --apply.");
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
  let dbHost: string;
  try {
    dbHost = new URL(databaseUrl).host;
  } catch {
    // Không đính kèm lỗi gốc: message của URL parser có thể chứa chuỗi kết nối.
    throw new Error("DATABASE_URL không đúng định dạng URL.");
  }
  if (!dbHost) throw new Error("DATABASE_URL không có host.");
  return { current, previous, dbHost, apply: argv[0] === "--apply" };
}

/** Thử khoá hiện tại trước, rồi khoá cũ. */
export function classify(value: string | null, keys: RotationKeys): CipherKind {
  if (!value) return "empty";
  if (decryptWithKey(value, keys.current) !== null) return "current";
  if (decryptWithKey(value, keys.previous) !== null) return "previous";
  return "undecryptable";
}

/** Trả `null` nếu dòng không có cột nào cần đổi. */
export function planRow(row: AccountRow, keys: RotationKeys): RowPlan | null {
  const where: Partial<Record<TokenColumn, string>> = {};
  const data: Partial<Record<TokenColumn, string>> = {};
  const kinds = {} as Record<TokenColumn, CipherKind>;
  for (const column of TOKEN_COLUMNS) {
    const value = row[column];
    const kind = classify(value, keys);
    kinds[column] = kind;
    if (kind !== "previous" || value === null) continue;
    const plain = decryptWithKey(value, keys.previous);
    if (plain === null) continue;
    where[column] = value;
    data[column] = encryptWithKey(plain, keys.current);
  }
  if (Object.keys(data).length === 0) return null;
  return { id: row.id, where, data, kinds };
}

function emptyCounts(): Record<TokenColumn, Record<CipherKind, number>> {
  const counts = {} as Record<TokenColumn, Record<CipherKind, number>>;
  for (const column of TOKEN_COLUMNS) {
    counts[column] = { empty: 0, current: 0, previous: 0, undecryptable: 0 };
  }
  return counts;
}

/**
 * Duyệt từng dòng; khi `apply` thì gọi `updateRow({ id, ...ciphertextCũ }, dữLiệuMới)` và nhận số
 * dòng bị ảnh hưởng (như `updateMany().count`). Dry-run không gọi `updateRow`.
 */
export async function rotateAccounts(
  rows: readonly AccountRow[],
  keys: RotationKeys,
  options: { apply: boolean; updateRow: UpdateRow },
): Promise<RotationSummary> {
  const counts = emptyCounts();
  let rowsToRotate = 0;
  let written = 0;
  let skippedConcurrent = 0;
  let previousTotal = 0;
  let previousWritten = 0;

  for (const row of rows) {
    const plan = planRow(row, keys);
    const kinds = plan?.kinds ?? Object.fromEntries(TOKEN_COLUMNS.map((c) => [c, classify(row[c], keys)]));
    for (const column of TOKEN_COLUMNS) {
      const kind = (kinds as Record<TokenColumn, CipherKind>)[column];
      counts[column][kind] += 1;
      if (kind === "previous") previousTotal += 1;
    }
    if (!plan) continue;
    rowsToRotate += 1;
    if (!options.apply) continue;
    const affected = await options.updateRow({ id: plan.id, ...plan.where }, plan.data as Record<string, string>);
    if (affected > 0) {
      written += 1;
      previousWritten += Object.keys(plan.data).length;
    } else {
      skippedConcurrent += 1;
    }
  }

  return {
    totalRows: rows.length,
    rowsToRotate,
    counts,
    written,
    skippedConcurrent,
    remainingPrevious: previousTotal - previousWritten,
  };
}

const KIND_LABELS: Record<CipherKind, string> = {
  current: "khoá mới",
  previous: "khoá cũ",
  undecryptable: "không giải mã được",
  empty: "trống",
};

/** Chuỗi nhiều dòng cho người chạy: chỉ số đếm và host, không có dữ liệu nhạy cảm. */
export function formatSummary(summary: RotationSummary, options: { apply: boolean; dbHost: string }): string {
  const lines = [
    `Database: ${options.dbHost}`,
    `Chế độ: ${options.apply ? "APPLY (có ghi)" : "dry-run (không ghi gì)"}`,
    `Tổng số dòng Account: ${summary.totalRows}`,
  ];
  for (const column of TOKEN_COLUMNS) {
    const parts = CIPHER_KINDS.map((kind) => `${KIND_LABELS[kind]}: ${summary.counts[column][kind]}`);
    lines.push(`  ${column} -> ${parts.join(", ")}`);
  }
  lines.push(`Số dòng cần mã hoá lại bằng khoá mới: ${summary.rowsToRotate}`);

  const undecryptable = TOKEN_COLUMNS.reduce((sum, c) => sum + summary.counts[c].undecryptable, 0);
  if (undecryptable > 0) {
    lines.push(
      `Cảnh báo: ${undecryptable} giá trị không giải mã được bằng khoá nào, script không đụng tới (người dùng đó phải kết nối Google lại).`,
    );
  }

  if (!options.apply) {
    lines.push(
      summary.rowsToRotate > 0
        ? "Đây là dry-run, chưa ghi gì. Đối chiếu host ở trên rồi chạy lại với --apply để ghi."
        : "Đây là dry-run. Không có dòng nào cần đổi.",
    );
    return lines.join("\n");
  }

  lines.push(`Đã ghi: ${summary.written} dòng.`);
  if (summary.skippedConcurrent > 0) {
    lines.push(
      `Bỏ qua ${summary.skippedConcurrent} dòng vì giá trị đã đổi giữa chừng (app vừa refresh token). Hãy chạy lại script.`,
    );
  }
  if (summary.remainingPrevious === 0) {
    lines.push("Không còn giá trị nào dùng khoá cũ: có thể bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS rồi redeploy.");
  } else {
    lines.push(`Còn ${summary.remainingPrevious} giá trị dùng khoá cũ: chưa được bỏ TOKEN_ENCRYPTION_KEY_PREVIOUS.`);
  }
  return lines.join("\n");
}
