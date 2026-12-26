"use client";

import { createContext, useContext, type ReactNode } from "react";

/** `true` khi trang đang nằm trong `ShellFrame`, tức đã có `UIContext` và workspace của phiên. */
export const ShellReadyContext = createContext(false);

function PageLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center text-sm text-muted" role="status">
      Đang tải không gian làm việc...
    </div>
  );
}

/**
 * Bọc nội dung client của mỗi trang trong `(workspace)`. Nằm trong segment của trang (dưới ranh giới kiểm tra
 * instant của Next), nên segment luôn được render kể cả khi shell còn ở khung chờ.
 */
export function PageGate({ children }: { children: ReactNode }) {
  return useContext(ShellReadyContext) ? children : <PageLoading />;
}
