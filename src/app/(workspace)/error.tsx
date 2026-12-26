"use client";

import { useEffect } from "react";
import { reportBoundaryError } from "@/core/monitoring/report-client-error";
import { ErrorFallback } from "@/shared/components/ui/error-fallback";

// Error boundary của nhóm (workspace): bọc page bên trong AppShell nên sidebar / topbar vẫn còn.
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportBoundaryError(error, "app-error");
  }, [error]);

  return <ErrorFallback onRetry={() => retry()} />;
}
