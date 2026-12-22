// Kiểm migration trước khi áp lên production (T049): đọc mọi `prisma/migrations/<thư mục>/migration.sql`
// và chặn câu lệnh phá dữ liệu / phá code đang chạy / hỏng trên bảng đã có dữ liệu, trừ khi migration
// có dòng `-- taskeo:allow-destructive <loại[, loại…]>: <lý do>` nêu tên đúng các loại được phép. Quy tắc: docs/03-database.md, mục "Thêm trước, xoá sau".
//
// Cách dùng:
//   npm run db:check                                   (= node scripts/check-migrations.mjs)
//   node scripts/check-migrations.mjs --dir=<thư mục>  (chỉ để thử: kiểm một thư mục migration khác)
//
// Không cần database hay biến môi trường. Đường dẫn `prisma/migrations` tính từ vị trí file này, không
// phụ thuộc thư mục đang đứng. `scripts/vercel-build.mjs` gọi `runMigrationCheck()` ngay trong tiến
// trình ở build Production, trước `prisma migrate deploy`.
//
// Exit code: 0 không có gì bị chặn (in cả các migration được phép nhờ dòng đánh dấu, kèm lý do);
// 1 có migration bị chặn (chi tiết ra stderr), hoặc lỗi đọc file / tham số sai.
//
// Logic nằm ở src/core/ops/migration-safety.mts (thuần, đã có test); file này chỉ làm I/O.
//
// An toàn: chỉ in tên thư mục migration, loại câu lệnh và đoạn trích SQL (nội dung chuỗi đã giấu);
// không đọc hay in biến môi trường.

import { readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { checkMigrations, formatProblems, UNSAFE_KIND_LABELS } from "../src/core/ops/migration-safety.mts";

const DEFAULT_MIGRATIONS_DIR = path.resolve(import.meta.dirname, "..", "prisma", "migrations");

function ioLabel(error) {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") return error.code;
  return error instanceof Error ? error.name : "lỗi không rõ";
}

/** Đọc `<dir>/<thư mục con>/migration.sql`, theo thứ tự tên (như Prisma áp). Ném lỗi khi đọc hỏng. */
function readMigrations(dir) {
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  return names.map((name) => ({ name, sql: readFileSync(path.join(dir, name, "migration.sql"), "utf8") }));
}

/**
 * Kiểm thư mục migration (mặc định `prisma/migrations` của repo), in kết quả, trả exit code (0 / 1).
 * Không gọi `process.exit`, để `vercel-build.mjs` dùng lại được.
 */
export function runMigrationCheck(dir = DEFAULT_MIGRATIONS_DIR) {
  let migrations;
  try {
    migrations = readMigrations(dir);
  } catch (error) {
    console.error(`[taskeo db:check] Không đọc được migration trong ${dir} (${ioLabel(error)}).`);
    return 1;
  }

  const result = checkMigrations(migrations);
  console.log(`[taskeo db:check] Đã kiểm ${migrations.length} migration.`);
  for (const entry of result.allowed) {
    const kinds = [...new Set(entry.findings.map((finding) => UNSAFE_KIND_LABELS[finding.kind]))].join("; ");
    console.log(`[taskeo db:check] Cho phép ${entry.name} (${kinds}) — lý do: ${entry.reason}`);
  }
  if (!result.ok) {
    for (const line of formatProblems(result)) console.error(line);
    return 1;
  }
  console.log("[taskeo db:check] Không có migration nguy hiểm chưa đánh dấu.");
  return 0;
}

function parseArgs(args) {
  let dir;
  for (const arg of args) {
    if (arg.startsWith("--dir=") && arg.length > "--dir=".length) {
      dir = path.resolve(arg.slice("--dir=".length));
    } else {
      throw new Error(`tham số không hợp lệ: ${arg} (chỉ nhận --dir=<thư mục>)`);
    }
  }
  return { dir };
}

function isMain() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === import.meta.filename;
  } catch {
    return false;
  }
}

if (isMain()) {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`[taskeo db:check] Dừng: ${error instanceof Error ? error.message : "tham số không hợp lệ."}`);
    process.exitCode = 1;
  }
  if (options) process.exitCode = runMigrationCheck(options.dir);
}
