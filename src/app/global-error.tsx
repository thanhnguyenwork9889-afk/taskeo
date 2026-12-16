"use client";

import { useEffect } from "react";
import { reportBoundaryError } from "@/core/monitoring/report-client-error";
import { ErrorFallback } from "@/shared/components/ui/error-fallback";
import { ERROR_BOUNDARY_LABELS } from "@/shared/constants/labels";
import { inter } from "./fonts";
import "./globals.css";

// Lưới cuối khi chính root layout lỗi (T026). File này **thay** root layout nên phải tự đặt
// `<html>` / `<body>`, tự nạp stylesheet và font Inter (dùng chung `./fonts` với root layout; xem
// node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md, mục "Global Error"). Không có `metadata` (client component) nên
// tiêu đề tab dùng thẻ `<title>` của React. `error` chỉ được gửi tới Sentry (T062), không hiện message / stack.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportBoundaryError(error, "global-error");
  }, [error]);

  return (
    <html lang="vi" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <title>{ERROR_BOUNDARY_LABELS.title}</title>
        <ErrorFallback onRetry={() => retry()} />
      </body>
    </html>
  );
}
