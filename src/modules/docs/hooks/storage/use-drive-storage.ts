"use client";

import { useQuery } from "@tanstack/react-query";
import { driveStorageQueryOptions } from "../../services/storage/drive-storage-query";
import { driveStorageViewState, storageCanRetry } from "../../services/storage/drive-storage-state";
import { useViewer } from "@/shared/components/layout/ui-context";

/**
 * Dung lượng Google Drive qua `GET /api/drive/storage` cho sidebar. Dùng `useViewer()` nên phải nằm trong
 * `<Suspense>`.
 */
export function useDriveStorage() {
  const { isDemo, driveConnected } = useViewer();
  const result = useQuery(driveStorageQueryOptions({ isDemo, driveConnected }));
  const state = driveStorageViewState({
    isDemo,
    driveConnected,
    status: result.status,
    error: result.error,
    hasData: result.data !== undefined,
  });
  return {
    state,
    storage: result.data ?? null,
    retry: () => void result.refetch(),
    retrying: result.isFetching,
    canRetry: storageCanRetry(result.error),
  };
}
