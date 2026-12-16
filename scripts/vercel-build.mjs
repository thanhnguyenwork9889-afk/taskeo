// Lệnh build trên Vercel (T049), khai trong vercel.json → "buildCommand": "node scripts/vercel-build.mjs".
//
// Theo VERCEL_ENV:
//   production              → kiểm migration (như `npm run db:check`) → prisma migrate deploy → next build
//   preview / development / không đặt → chỉ next build, không chạm database
// Production không build từ Git nhánh main (VERCEL_GIT_COMMIT_REF khác "main" hoặc không đặt: `vercel --prod`
// từ máy, Promote một bản Preview tạo tay hoặc cũ) hoặc thiếu DATABASE_URL / DIRECT_URL → dừng trước khi chạy bất kỳ bước nào.
// Chi tiết và quy tắc "thêm trước, xoá sau": docs/03-database.md, mục "Migration khi deploy production".
//
// Cách dùng (ở máy chỉ để thử; KHÔNG chạy với VERCEL_ENV=production và biến DB thật — sẽ migrate DB đó):
//   node scripts/vercel-build.mjs
//   VERCEL_ENV=preview node scripts/vercel-build.mjs
// `npm run build` vẫn chỉ là `next build`.
//
// Exit code: 0 mọi bước xong; 1 sai nhánh hoặc thiếu biến ở production; còn lại là mã của bước lỗi đầu tiên (bước sau
// không chạy). Tiến trình con bị kill bởi signal → 1.
//
// Logic nằm ở src/core/ops/vercel-build-plan.mts (chọn bước, dừng ở bước lỗi) và
// src/core/ops/migration-safety.mts (qua scripts/check-migrations.mjs); file này chỉ làm I/O.
//
// An toàn: không in biến môi trường (chỉ VERCEL_ENV đã lọc); tiến trình con nhận env của Vercel và
// tự in log của nó (stdio inherit).

import { spawnSync } from "node:child_process";
import path from "node:path";
import { describePlan, planBuild, runPlan } from "../src/core/ops/vercel-build-plan.mts";
import { runMigrationCheck } from "./check-migrations.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const PRISMA_CLI = path.join(ROOT, "node_modules", "prisma", "build", "index.js");
const NEXT_CLI = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");

function spawnNode(args) {
  const child = spawnSync(process.execPath, args, { cwd: ROOT, stdio: "inherit" });
  if (child.error) {
    console.error(`[taskeo build] Không chạy được tiến trình con (${child.error.code ?? child.error.name}).`);
    return 1;
  }
  return child.status ?? 1;
}

function runStep(step) {
  switch (step) {
    case "check-migrations":
      return runMigrationCheck();
    case "migrate-deploy":
      return spawnNode([PRISMA_CLI, "migrate", "deploy"]);
    case "next-build":
      return spawnNode([NEXT_CLI, "build"]);
    default:
      return 1;
  }
}

async function main() {
  let steps;
  try {
    steps = planBuild(process.env);
  } catch (error) {
    // Message của planBuild chỉ nêu tên biến (không giá trị, không tên nhánh), an toàn để in.
    console.error(error instanceof Error ? error.message : "[taskeo build] Cấu hình không hợp lệ, dừng build.");
    return 1;
  }

  console.log(describePlan(process.env, steps));
  const { exitCode, failedStep } = await runPlan(steps, runStep);
  if (failedStep !== null) {
    console.error(`[taskeo build] bước ${failedStep} lỗi (mã ${exitCode}), dừng.`);
  }
  return exitCode;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  () => {
    console.error("[taskeo build] Lỗi không mong đợi, dừng.");
    process.exitCode = 1;
  },
);
