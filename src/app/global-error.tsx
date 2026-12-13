"use client";

import { ErrorFallback } from "@/shared/components/ui/error-fallback";
import { ERROR_BOUNDARY_LABELS } from "@/shared/constants/labels";
import { inter } from "./fonts";
import "./globals.css";

// Lưới cuối khi chính root layout lỗi (T026). File này **thay** root layout nên phải tự đặt
// `<html>` / `<body>`, tự nạp stylesheet và font Inter (dùng chung `./fonts` với root layout; xem
// node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md, mục "Global Error"). Không có `metadata` (client component) nên
// tiêu đề tab dùng thẻ `<title>` của React. Không đọc `error`: không hiện message / stack.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="vi" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <title>{ERROR_BOUNDARY_LABELS.title}</title>
        <ErrorFallback onRetry={() => retry()} />
      </body>
    </html>
  );
}
