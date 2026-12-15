"use client";

import { ErrorFallback } from "@/shared/components/ui/error-fallback";

// Error boundary của nhóm (app) (T026): bọc page bên trong AppShell nên sidebar / topbar vẫn còn.
// Props theo Next 16.3+ (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md):
// `retry()` tải lại dữ liệu rồi render lại; `reset()` chỉ xoá trạng thái lỗi nên không dùng.
// `error` cố ý không được đọc: không bao giờ hiện message / stack ra giao diện.
// Không bọc `PageGate` (T032): có thể render cả lúc shell còn chờ, nên không được dùng `useUI()` /
// `useWorkspace()` (pages-gated.test.ts kiểm).
export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return <ErrorFallback onRetry={() => retry()} />;
}
