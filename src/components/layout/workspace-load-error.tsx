"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { secondaryButton } from "@/shared/components/ui/styles";
import { ERROR_BOUNDARY_LABELS } from "@/shared/constants/labels";

// Khối lỗi khi một GET workspace (`/api/spaces|projects|tasks|activities`) thất bại lúc chưa có dữ
// liệu (T029 · P5). Chiếm chỗ của cả shell vì sidebar / topbar / trang đều đọc `useWorkspace()`.
// 401 không tới đây: `ApiWorkspaceProvider` gọi `onUnauthorized` (về `/login`) và hiện khung chờ.
// Kiểu dáng theo khuôn `activity-card-states.tsx`.

interface WorkspaceLoadErrorProps {
  message: string;
  onRetry: () => void;
}

export function WorkspaceLoadError({ message, onRetry }: WorkspaceLoadErrorProps) {
  return (
    <div role="alert" className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <AlertTriangle className="mb-3 h-8 w-8 text-red-700" aria-hidden />
      <p className="text-sm font-medium">Không tải được dữ liệu không gian làm việc</p>
      <p className="mb-5 mt-2 max-w-sm text-sm leading-6 text-muted">{message}</p>
      <button type="button" onClick={onRetry} className={secondaryButton}>
        <RotateCw className="h-4 w-4" aria-hidden />
        {ERROR_BOUNDARY_LABELS.retry}
      </button>
    </div>
  );
}
