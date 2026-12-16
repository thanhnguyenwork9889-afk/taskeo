"use client";

import { Suspense, useCallback, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useViewer } from "@/shared/components/layout/ui-context";
import { driveFileCountsQueryOptions } from "../services/drive-file-counts-api";
import { scopedCountLabel, type DriveFileScope } from "../services/scoped-drive-files-state";

const NO_COUNT = "–";

interface ScopedDocCountProps {
  scope: DriveFileScope;
  /** Nội dung hiện ở chế độ demo (số đếm từ store, đã định dạng theo chỗ đặt). */
  demo: ReactNode;
}

/**
 * Số đếm tài liệu của một không gian / dự án ở badge / thẻ thống kê (T034, T117): demo → `demo` (store),
 * configured → số file Drive từ MỘT request `GET /api/files/counts` dùng chung cho mọi chỗ hiện số
 * ("–" khi đang tải / lỗi / chưa kết nối / thiếu; "N+" khi chạm trần). `useViewer()` có thể treo nên tự bọc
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
  const { isDemo, driveConnected } = useViewer();
  return isDemo ? demo : <DriveCountText scope={scope} enabled={driveConnected} />;
}

function DriveCountText({ scope, enabled }: { scope: DriveFileScope; enabled: boolean }) {
  const scopeId = scope.kind === "space" ? scope.spaceId : scope.projectId;
  // `select` ổn định theo scope (không tạo lại mỗi lần render).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const select = useCallback((counts: Parameters<typeof scopedCountLabel>[0]) => scopedCountLabel(counts, scope), [scope.kind, scopeId]);
  const { data } = useQuery({ ...driveFileCountsQueryOptions(), enabled, select });
  // `enabled: false` vẫn trả data đã cache: ngắt kết nối thì không hiện số cũ.
  return enabled ? (data ?? NO_COUNT) : NO_COUNT;
}
