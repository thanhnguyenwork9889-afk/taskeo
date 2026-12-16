import type { AppEnv } from "@/core/app";
import type { AuthEnvVar } from "@/core/env";

interface MisconfiguredAlertProps {
  appEnv: AppEnv;
  missing: readonly AuthEnvVar[];
}

function DevelopmentDetails({ missing }: Pick<MisconfiguredAlertProps, "missing">) {
  return (
    <>
      Cấu hình đăng nhập chưa đủ. Thiếu biến: <code>{missing.join(", ")}</code>. Sửa trong <code>.env.local</code> rồi
      khởi động lại.
    </>
  );
}

/** Thông báo chặn ở /login khi chế độ đăng nhập là "misconfigured". Production không lộ tên biến nào. */
export function MisconfiguredAlert({ appEnv, missing }: MisconfiguredAlertProps) {
  return (
    <p role="alert" className="rounded-lg bg-red-50 p-3 text-left text-sm leading-6 text-red-700">
      {appEnv === "development" ? (
        <DevelopmentDetails missing={missing} />
      ) : (
        <>
          Cấu hình đăng nhập của môi trường này chưa đủ. Quản trị viên cần đặt đủ biến môi trường trên Vercel rồi
          deploy lại.
        </>
      )}
    </p>
  );
}
