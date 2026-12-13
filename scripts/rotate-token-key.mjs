// Mã hoá lại token Google (access_token, refresh_token, id_token) trong bảng Account bằng khoá mới
// khi đổi TOKEN_ENCRYPTION_KEY (T047).
//
// Cách dùng:
//   node --env-file=<file env> scripts/rotate-token-key.mjs           (dry-run: chỉ đếm, không ghi)
//   node --env-file=<file env> scripts/rotate-token-key.mjs --apply --expect-host=<hostname>   (ghi vào DB)
//
// --apply bắt buộc kèm --expect-host=<hostname của DATABASE_URL> để tránh ghi nhầm DB.
// Exit code (cả dry-run lẫn apply): 0 sạch; 1 lỗi cấu hình/kết nối; 2 còn việc (còn giá trị khoá cũ,
// không giải mã được, đổi giữa chừng, dòng lỗi): xem dòng cuối.
//
// ĐƯỢC PHÉP chạy trên production (đó chính là mục đích của script). Hãy chạy dry-run trước và đối
// chiếu dòng "Database: <host>" với DB định đổi khoá.
//
// Cần: DATABASE_URL, TOKEN_ENCRYPTION_KEY (khoá MỚI), TOKEN_ENCRYPTION_KEY_PREVIOUS (khoá CŨ).
// Quy trình đầy đủ (thứ tự đặt biến, deploy, chạy script, bỏ khoá cũ): docs/08-deploy.md, mục đổi khoá.
//
// Logic nằm ở src/core/ops/token-key-rotation.mts (thuần, đã có test); file này chỉ làm I/O.
//
// An toàn: không in token, khoá, ciphertext hay chuỗi kết nối (chỉ in host của database); lỗi lúc
// chạy chỉ in tên lỗi và mã.

import { PrismaClient } from "@prisma/client";
import { errorLabel, formatSummary, rotateAccounts, rotationExitCode, validateRotationEnv } from "../src/core/ops/token-key-rotation.mts";

async function main() {
  let settings;
  try {
    settings = validateRotationEnv(process.env, process.argv.slice(2));
  } catch (error) {
    // Message của validateRotationEnv đã được thiết kế an toàn để in.
    console.error(`Dừng: ${error instanceof Error ? error.message : "cấu hình không hợp lệ."}`);
    process.exitCode = 1;
    return;
  }
  const { current, previous, dbHost, apply } = settings;

  console.log(`Database: ${dbHost}`);

  let prisma;
  try {
    prisma = new PrismaClient();
    const rows = await prisma.account.findMany({
      select: { id: true, access_token: true, refresh_token: true, id_token: true },
    });
    const summary = await rotateAccounts(
      rows,
      { current, previous },
      {
        apply,
        updateRow: async (where, data) => (await prisma.account.updateMany({ where, data })).count,
      },
    );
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
