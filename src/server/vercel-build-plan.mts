// Logic thuần quyết định lệnh build trên Vercel (T049): theo `VERCEL_ENV` chọn các bước chạy,
// in một dòng mô tả và chạy lần lượt, dừng ở bước lỗi đầu tiên. Phần I/O (đọc env, đọc thư mục
// migration, spawn `prisma migrate deploy` / `next build`) nằm ở `scripts/vercel-build.mjs`.
//
// Chỉ đúng `VERCEL_ENV === "production"` mới migrate (Neon `main`). Mọi giá trị khác (preview,
// development, không đặt, sai hoa thường) chỉ `next build`: Preview dùng chung Neon `dev`, không
// được áp migration của PR chưa merge.
//
// Ràng buộc giống `token-key-rotation.mts`: script Node import thẳng file này (type stripping,
// Node 24), nên đuôi `.mts`, không import gì, không `server-only`, không `@/`, không Prisma,
// không đọc process.env (env truyền vào qua tham số), không child_process (runner truyền vào),
// chỉ dùng cú pháp TS xoá được.
//
// An toàn: không hàm nào trả hay ném message chứa giá trị biến môi trường, trừ `VERCEL_ENV` khi
// nó là một trong ba giá trị Vercel đã biết.

export type BuildStep = "check-migrations" | "migrate-deploy" | "next-build";

export type BuildEnv = Record<string, string | undefined>;

export type RunResult = { exitCode: number; failedStep: BuildStep | null };

/** Biến production bắt buộc: `DATABASE_URL` cho Prisma Client, `DIRECT_URL` cho `migrate deploy`. */
const REQUIRED_PRODUCTION_VARS = ["DATABASE_URL", "DIRECT_URL"] as const;

const KNOWN_VERCEL_ENVS = ["production", "preview", "development"] as const;

const STEP_LABELS: Record<BuildStep, string> = {
  "check-migrations": "kiểm migration",
  "migrate-deploy": "prisma migrate deploy",
  "next-build": "next build",
};

function isProduction(env: BuildEnv): boolean {
  return env.VERCEL_ENV === "production";
}

function isBlank(value: string | undefined): boolean {
  return value === undefined || value.trim() === "";
}

/**
 * Chọn các bước build. Production thiếu (hoặc để trống) `DATABASE_URL` / `DIRECT_URL` → ném lỗi
 * trước khi chạy bất kỳ lệnh nào; message chỉ nêu tên biến.
 */
export function planBuild(env: BuildEnv): BuildStep[] {
  if (!isProduction(env)) return ["next-build"];

  const missing = REQUIRED_PRODUCTION_VARS.filter((name) => isBlank(env[name]));
  if (missing.length > 0) {
    throw new Error(
      `[taskeo build] VERCEL_ENV=production nhưng thiếu biến môi trường: ${missing.join(", ")}. ` +
        "Không migrate, dừng build.",
    );
  }
  return ["check-migrations", "migrate-deploy", "next-build"];
}

/** Giá trị `VERCEL_ENV` an toàn để in: chỉ ba giá trị đã biết, còn lại thay bằng nhãn. */
function displayVercelEnv(value: string | undefined): string {
  if (value === undefined || value === "") return "(không đặt)";
  return (KNOWN_VERCEL_ENVS as readonly string[]).includes(value) ? value : "(khác)";
}

/** Dòng in ở đầu build. Không chứa giá trị biến nào ngoài `VERCEL_ENV` đã lọc. */
export function describePlan(env: BuildEnv, steps: readonly BuildStep[]): string {
  const prefix = `[taskeo build] VERCEL_ENV=${displayVercelEnv(env.VERCEL_ENV)} →`;
  if (!steps.includes("migrate-deploy")) {
    const labels = steps.map((step) => STEP_LABELS[step]).join(" → ");
    return `${prefix} chỉ ${labels}, không migrate`;
  }
  return `${prefix} ${steps.map((step) => STEP_LABELS[step]).join(" → ")}`;
}

/**
 * Chạy lần lượt từng bước; dừng ở bước đầu tiên trả mã khác 0 (hoặc ném lỗi → mã 1).
 * Các bước sau bước lỗi không bao giờ được gọi.
 */
export async function runPlan(
  steps: readonly BuildStep[],
  runStep: (step: BuildStep) => number | Promise<number>,
): Promise<RunResult> {
  for (const step of steps) {
    let exitCode: number;
    try {
      exitCode = await runStep(step);
    } catch {
      exitCode = 1;
    }
    if (exitCode !== 0) {
      // Mã không hợp lệ (NaN, không phải số nguyên) vẫn tính là lỗi.
      return { exitCode: Number.isInteger(exitCode) ? exitCode : 1, failedStep: step };
    }
  }
  return { exitCode: 0, failedStep: null };
}
