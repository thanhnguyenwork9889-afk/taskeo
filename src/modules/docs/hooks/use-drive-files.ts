"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { driveFilesQueryKey } from "@/shared/constants/query-keys";
import { matchesQuery, useViewer } from "@/shared/components/layout/ui-context";
import type { DriveFileItem } from "@/shared/types/types";
import { fetchDriveFiles, shouldRetryDriveFiles, type DriveFilesParams } from "../services/drive-files-api";
import { driveFilesViewState } from "../services/drive-files-state";

/** File Drive thật qua `GET /api/files`. Chế độ demo / chưa kết nối Drive → truyền `enabled: false`. */
export function useDriveFiles(params: DriveFilesParams, { enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: driveFilesQueryKey(params),
    queryFn: ({ signal }) => fetchDriveFiles(params, signal),
    retry: shouldRetryDriveFiles,
    enabled,
  });
}

/**
 * Danh sách file Drive cho một màn hình: gọi API (chỉ khi configured + đã kết nối Drive),
 * lọc theo ô tìm kiếm, và chọn trạng thái hiển thị. Dùng `useViewer()` nên phải nằm trong `<Suspense>`.
 * `total` = số file API trả về **trước** khi lọc tìm kiếm (số đếm của trang không gian / dự án, T034).
 */
export function useDriveFileList(params: DriveFilesParams, query: string) {
  const { isDemo, driveConnected } = useViewer();
  const result = useDriveFiles(params, { enabled: !isDemo && driveConnected });
  const files = (result.data ?? []).filter((file) => matchesQuery(query, file.name));
  const state = driveFilesViewState({
    isDemo,
    driveConnected,
    status: result.status,
    error: result.error,
    hasData: result.data !== undefined,
    count: files.length,
  });
  return {
    state,
    files,
    total: result.data?.length ?? 0,
    error: result.error,
    retry: () => void result.refetch(),
    retrying: result.isFetching,
  };
}

/** Trang kế tiếp có thể còn khi trang vừa tải đầy `limit` file; con trỏ = `modifiedAt` của file cuối. */
export function nextFilesCursor(lastPage: readonly DriveFileItem[], limit: number): string | undefined {
  if (lastPage.length < limit) return undefined;
  return lastPage[lastPage.length - 1]?.modifiedAt;
}

/** Gộp các trang theo thứ tự, bỏ file trùng id (cùng mốc `modifiedTime` có thể lặp ở ranh giới trang). */
export function mergeFilePages(pages: readonly (readonly DriveFileItem[])[]): DriveFileItem[] {
  const seen = new Set<string>();
  const merged: DriveFileItem[] = [];
  for (const page of pages) {
    for (const file of page) {
      if (seen.has(file.id)) continue;
      seen.add(file.id);
      merged.push(file);
    }
  }
  return merged;
}

/**
 * Như `useDriveFileList` nhưng có phân trang bằng con trỏ `before` (T084), cho trang Kho lưu trữ.
 * `params.limit` bắt buộc: là cỡ trang và cũng là ngưỡng để biết còn trang sau hay không. Dùng
 * `useViewer()` nên phải nằm trong `<Suspense>`.
 */
export function useDriveFilePages(params: DriveFilesParams & { limit: number }, query: string) {
  const { isDemo, driveConnected } = useViewer();
  const { limit } = params;
  const result = useInfiniteQuery({
    queryKey: driveFilesQueryKey({ ...params, pages: true }),
    queryFn: ({ signal, pageParam }) => fetchDriveFiles({ ...params, before: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => nextFilesCursor(lastPage, limit),
    retry: shouldRetryDriveFiles,
    enabled: !isDemo && driveConnected,
  });
  const all = result.data ? mergeFilePages(result.data.pages) : undefined;
  const files = (all ?? []).filter((file) => matchesQuery(query, file.name));
  const state = driveFilesViewState({
    isDemo,
    driveConnected,
    status: result.status,
    error: result.error,
    hasData: all !== undefined,
    count: files.length,
  });
  return {
    state,
    files,
    error: result.error,
    retry: () => void result.refetch(),
    retrying: result.isFetching && !result.isFetchingNextPage,
    hasMore: result.hasNextPage,
    loadMore: () => void result.fetchNextPage(),
    loadingMore: result.isFetchingNextPage,
    /** Tải trang kế tiếp lỗi (danh sách đã có vẫn hiện). */
    loadMoreFailed: result.isFetchNextPageError,
  };
}
