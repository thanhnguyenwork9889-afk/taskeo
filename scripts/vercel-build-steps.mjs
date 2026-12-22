// Ánh xạ tên bước của kế hoạch build (`src/core/ops/vercel-build-plan.mts`) sang hành động thật (T126, tách
// khỏi `vercel-build.mjs` để test được: file build chạy `main()` ngay khi import).
//
// `deps` đưa vào để test thay bằng hàm giả:
//   runMigrationCheck() → exit code          (scripts/check-migrations.mjs)
//   spawnNode(args)     → exit code          (chạy `node <args>` ở thư mục gốc repo)
//   prismaCli, nextCli  → đường dẫn tới CLI của Prisma / Next

/** Trả `runStep(step)`: chạy bước và trả exit code (0 = xong); tên bước lạ → 1, không chạy gì. */
export function createStepRunner({ runMigrationCheck, spawnNode, prismaCli, nextCli }) {
  return function runStep(step) {
    switch (step) {
      case "check-migrations":
        return runMigrationCheck();
      case "migrate-deploy":
        return spawnNode([prismaCli, "migrate", "deploy"]);
      case "next-build":
        return spawnNode([nextCli, "build"]);
      default:
        return 1;
    }
  };
}
