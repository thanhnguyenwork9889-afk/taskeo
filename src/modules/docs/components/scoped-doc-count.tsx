"use client";

import { Suspense, type ReactNode } from "react";
import { useViewer } from "@/shared/components/layout/ui-context";
import { ScopedDriveFileCount } from "./scoped-drive-files";
import type { DriveFileScope } from "../services/scoped-drive-files-state";

const NO_COUNT = "–";

interface ScopedDocCountProps {
  scope: DriveFileScope;
  /** Nội dung hiện ở chế độ demo (số đếm từ store, đã định dạng theo chỗ đặt). */
  demo: ReactNode;
}

/**
 * Số đếm tài liệu của một không gian / dự án ở badge / thẻ thống kê (T034): demo → `demo` (store),
 * configured → số file Drive ("–" khi chưa có dữ liệu). `useViewer()` có thể treo nên tự bọc
 * `<Suspense fallback="–">`.
 */
export function ScopedDocCount(props: ScopedDocCountProps) {
  return (
    <Suspense fallback={NO_COUNT}>
      <ScopedDocCountBranch {...props} />
    </Suspense>
  );
}

function ScopedDocCountBranch({ scope, demo }: ScopedDocCountProps) {
  const { isDemo } = useViewer();
  return isDemo ? demo : <ScopedDriveFileCount scope={scope} />;
}
