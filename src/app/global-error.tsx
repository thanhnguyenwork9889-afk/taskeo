"use client";

import { useEffect } from "react";
import { reportBoundaryError } from "@/core/monitoring/report-client-error";
import { ErrorFallback } from "@/shared/components/ui/error-fallback";
import { ERROR_BOUNDARY_LABELS } from "@/shared/constants/labels";
import { beVietnam } from "./fonts";
import "./globals.css";

// Lưới cuối khi chính root layout lỗi.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportBoundaryError(error, "global-error");
  }, [error]);

  return (
    <html lang="vi" className={`${beVietnam.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <title>{ERROR_BOUNDARY_LABELS.title}</title>
        <ErrorFallback onRetry={() => retry()} />
      </body>
    </html>
  );
}
