// Cấu hình thuần dùng chung cho server, client và proxy.ts: không import "server-only", không dùng `@/*`.

export const APP_NAME = "Zest Desk";

export const APP_ENVS = ["development", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

// Vercel chỉ deploy nhánh main (vercel.json). preview → production là dự phòng chặt nhất cho bản Preview tạo
// tay (`vercel deploy` từ máy): không demo, thông báo chặn chung chung, không nhãn.
const VERCEL_ENV_MAP: Record<string, AppEnv> = {
  production: "production",
  preview: "production",
  development: "development",
};

const APP_ENV_LABELS: Record<AppEnv, string | null> = {
  development: "Dev",
  production: null,
};

function isAppEnv(value: string): value is AppEnv {
  return (APP_ENVS as readonly string[]).includes(value);
}

/**
 * NEXT_PUBLIC_APP_ENV → VERCEL_ENV (preview → production, chặt nhất) → NODE_ENV; giá trị sai thì ném lỗi.
 */
export function resolveAppEnv(input: { appEnv?: string; vercelEnv?: string; nodeEnv?: string }): AppEnv {
  const { appEnv, vercelEnv, nodeEnv } = input;
  if (appEnv) {
    if (isAppEnv(appEnv)) return appEnv;
    throw new Error(
      `NEXT_PUBLIC_APP_ENV không hợp lệ: "${appEnv}". Giá trị hợp lệ: ${APP_ENVS.join(", ")}.`,
    );
  }
  if (vercelEnv) {
    // `hasOwn`: chặn "__proto__" / "constructor".
    if (Object.hasOwn(VERCEL_ENV_MAP, vercelEnv)) return VERCEL_ENV_MAP[vercelEnv];
    throw new Error(
      `NEXT_PUBLIC_VERCEL_ENV không hợp lệ: "${vercelEnv}". Giá trị hợp lệ: ${Object.keys(VERCEL_ENV_MAP).join(", ")}.`,
    );
  }
  return nodeEnv === "production" ? "production" : "development";
}

export function getAppEnv(): AppEnv {
  // Phải truy cập literal `process.env.NEXT_PUBLIC_...`: Next.js chỉ thay (inline) giá trị NEXT_PUBLIC_* lúc
  // build khi viết đúng dạng này.
  return resolveAppEnv({
    appEnv: process.env.NEXT_PUBLIC_APP_ENV,
    vercelEnv: process.env.NEXT_PUBLIC_VERCEL_ENV,
    nodeEnv: process.env.NODE_ENV,
  });
}

/** Nhãn môi trường cho giao diện; production không có nhãn. */
export function appEnvLabel(env: AppEnv): string | null {
  return APP_ENV_LABELS[env];
}

/** Tiêu đề trang: "Zest Desk" ở production, "Zest Desk · Dev" ở development. */
export function appTitle(env: AppEnv): string {
  const label = appEnvLabel(env);
  return label ? `${APP_NAME} · ${label}` : APP_NAME;
}
