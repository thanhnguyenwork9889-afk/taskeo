import type { AppEnv } from "@/config/app";
import type { AuthEnvVar, RedirectProxyIssue } from "@/config/env";

interface MisconfiguredAlertProps {
  appEnv: AppEnv;
  missing: readonly AuthEnvVar[];
  /** Chỉ mã lý do, không bao giờ nhận giá trị URL. */
  redirectProxyIssue: RedirectProxyIssue | null;
}

function RedirectProxyExplanation({ issue }: { issue: RedirectProxyIssue }) {
  switch (issue) {
    case "invalid":
      return (
        <>
          <code>AUTH_REDIRECT_PROXY_URL</code> sai dạng, phải là <code>https://&lt;host&gt;/api/auth</code> (không
          có &quot;/&quot; ở cuối). Ở máy local để trống biến này.
        </>
      );
    case "not_allowed_in_production":
      return (
        <>
          <code>AUTH_REDIRECT_PROXY_URL</code> chỉ dùng khi <code>NEXT_PUBLIC_APP_ENV=development</code> (bản
          Preview). Production không đặt biến này.
        </>
      );
    default: {
      const unreachable: never = issue;
      return unreachable;
    }
  }
}

function DevelopmentDetails({ missing, redirectProxyIssue }: Omit<MisconfiguredAlertProps, "appEnv">) {
  return (
    <>
      Cấu hình đăng nhập chưa đủ.
      {missing.length > 0 && (
        <>
          {" "}
          Thiếu biến: <code>{missing.join(", ")}</code>.
        </>
      )}
      {redirectProxyIssue !== null && (
        <>
          {" "}
          <RedirectProxyExplanation issue={redirectProxyIssue} />
        </>
      )}{" "}
      Sửa trong <code>.env.local</code> rồi khởi động lại (bản Preview: sửa biến trên Vercel rồi deploy lại).
    </>
  );
}

/** Thông báo chặn ở /login khi chế độ đăng nhập là "misconfigured". Production không lộ tên biến nào. */
export function MisconfiguredAlert({ appEnv, missing, redirectProxyIssue }: MisconfiguredAlertProps) {
  return (
    <p role="alert" className="rounded-lg bg-red-50 p-3 text-left text-sm leading-6 text-red-700">
      {appEnv === "development" ? (
        <DevelopmentDetails missing={missing} redirectProxyIssue={redirectProxyIssue} />
      ) : (
        <>
          Cấu hình đăng nhập của môi trường này chưa đủ. Quản trị viên cần đặt đủ biến môi trường trên Vercel rồi
          deploy lại.
        </>
      )}
    </p>
  );
}
