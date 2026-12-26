// Mã hoá lại token Google (access_token, refresh_token, id_token) trong bảng Account bằng khoá mới khi đổi
// TOKEN_ENCRYPTION_KEY.
// Cách dùng:
//   node --env-file=<file env> scripts/rotate-token-key.mjs           (dry-run: chỉ đếm, không ghi)
//   node --env-file=<file env> scripts/rotate-token-key.mjs --apply --expect-host=<hostname>   (ghi vào DB)
// --apply bắt buộc kèm --expect-host=<hostname của DATABASE_URL> để tránh ghi nhầm DB.
// Chạy dry-run trước và đối chiếu host; không in token / khoá / chuỗi kết nối.
// Exit: 0 sạch, 1 lỗi cấu hình, 2 còn việc.

import { PrismaClient } from "@prisma/client";
import { errorLabel, formatSummary, rotateAccountTable, rotationExitCode, validateRotationEnv } from "../src/core/ops/token-key-rotation.mts";

async function main() {
  let settings;
  try {
    settings = validateRotationEnv(process.env, process.argv.slice(2));
  } catch (error) {
    console.error(`Dừng: ${error instanceof Error ? error.message : "cấu hình không hợp lệ."}`);
    process.exitCode = 1;
    return;
  }
  const { current, previous, dbHost, apply } = settings;

  console.log(`Database: ${dbHost}`);

  let prisma;
  try {
    prisma = new PrismaClient();
    const summary = await rotateAccountTable(prisma.account, { current, previous }, { apply });
    console.log(formatSummary(summary, { apply }));
    process.exitCode = rotationExitCode(summary);
  } finally {
    await prisma?.$disconnect().catch(() => {});
  }
}

main().catch((error) => {
  console.error(`Lỗi: ${errorLabel(error)}`);
  process.exitCode = 1;
});
