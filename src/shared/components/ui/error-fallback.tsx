"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { ERROR_BOUNDARY_LABELS } from "@/shared/constants/labels";
import { secondaryButton } from "@/shared/components/ui/styles";

interface ErrorFallbackProps {
  onRetry: () => void;
}

/**
 * Nội dung màn hình lỗi render dùng chung cho `app/(app)/error.tsx` và `app/global-error.tsx` (T026).
 * Cố ý **không** nhận `error`: không có đường nào để `error.message` / stack lọt ra giao diện.
 */
export function ErrorFallback({ onRetry }: ErrorFallbackProps) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-20 text-center">
      <AlertTriangle className="mb-4 h-10 w-10 text-red-700" aria-hidden />
      <h1 className="text-2xl font-semibold">{ERROR_BOUNDARY_LABELS.title}</h1>
      <p className="mb-6 mt-3 max-w-md text-sm leading-6 text-muted">{ERROR_BOUNDARY_LABELS.description}</p>
      <button type="button" onClick={onRetry} className={secondaryButton}>
        <RotateCw className="h-4 w-4" aria-hidden />
        {ERROR_BOUNDARY_LABELS.retry}
      </button>
    </div>
  );
}
