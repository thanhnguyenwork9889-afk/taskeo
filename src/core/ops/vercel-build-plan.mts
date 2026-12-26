// Logic thuần quyết định lệnh build trên Vercel: theo `VERCEL_ENV` chọn các bước chạy, in một dòng mô tả và
// chạy lần lượt, dừng ở bước lỗi đầu tiên.

/**
 * Chỉ production build từ nhánh main mới migrate; preview không được chạm DB. Thông báo lỗi không chứa giá
 * trị biến môi trường.
 */
export type BuildStep = "check-migrations" | "migrate-deploy" | "next-build";

type BuildEnv = Record<string, string | undefined>;

type RunResult = { exitCode: number; failedStep: BuildStep | null };

/** Biến production bắt buộc: `DATABASE_URL` cho Prisma Client, `DIRECT_URL` cho `migrate deploy`. */
const REQUIRED_PRODUCTION_VARS = ["DATABASE_URL", "DIRECT_URL"] as const;

/** Nhánh Git duy nhất được build Production (và migrate Neon `main`). */
export const PRODUCTION_BRANCH = "main";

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

/** Chọn các bước build. */
export function planBuild(env: BuildEnv): BuildStep[] {
  if (!isProduction(env)) return ["next-build"];

  if (env.VERCEL_GIT_COMMIT_REF !== PRODUCTION_BRANCH) {
    const state = isBlank(env.VERCEL_GIT_COMMIT_REF) ? "không đặt" : `khác ${PRODUCTION_BRANCH}`;
    throw new Error(
      `[taskeo build] VERCEL_ENV=production nhưng VERCEL_GIT_COMMIT_REF ${state}. ` +
        `Build Production phải đến từ Git, nhánh ${PRODUCTION_BRANCH} (không dùng \`vercel --prod\` ` +
        "từ máy hay Promote bản Preview). Không migrate, dừng build.",
    );
  }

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

/** Dòng in ở đầu build. */
export function describePlan(env: BuildEnv, steps: readonly BuildStep[]): string {
  const branch =
    env.VERCEL_GIT_COMMIT_REF === PRODUCTION_BRANCH ? `, nhánh ${PRODUCTION_BRANCH}` : "";
  const prefix = `[taskeo build] VERCEL_ENV=${displayVercelEnv(env.VERCEL_ENV)}${branch} →`;
  if (!steps.includes("migrate-deploy")) {
    const labels = steps.map((step) => STEP_LABELS[step]).join(" → ");
    return `${prefix} chỉ ${labels}, không migrate`;
  }
  return `${prefix} ${steps.map((step) => STEP_LABELS[step]).join(" → ")}`;
}

/** Chạy lần lượt từng bước; dừng ở bước đầu tiên trả mã khác 0 (hoặc ném lỗi → mã 1). */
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
