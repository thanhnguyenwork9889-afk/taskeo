"use client";

import { useEffect } from "react";
import { reportBoundaryError } from "@/core/monitoring/report-client-error";
import { ErrorFallback } from "@/shared/components/ui/error-fallback";

// Error boundary của nhóm (app) (T026): bọc page bên trong AppShell nên sidebar / topbar vẫn còn.
// Props theo Next 16.3+ (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md):
// `retry()` tải lại dữ liệu rồi render lại; `reset()` chỉ xoá trạng thái lỗi nên không dùng.
// `error` chỉ được gửi tới Sentry (T062, bộ lọc bỏ message), không bao giờ hiện message / stack ra giao diện.
// Không bọc `PageGate` (T032): có thể render cả lúc shell còn chờ, nên không được dùng `useUI()` /
// `useWorkspace()` (pages-gated.test.ts kiểm).
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportBoundaryError(error, "app-error");
  }, [error]);

  return <ErrorFallback onRetry={() => retry()} />;
}
