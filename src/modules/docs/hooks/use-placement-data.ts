"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useWorkspace } from "@/modules/workspace";
import { refetchPlacementLists, PLACEMENT_QUERY_KEYS } from "../services/placement-lists";

// Không gian / dự án cho hộp thoại tạo tài liệu (T017) và gắn file (T018), chế độ configured: đọc từ
// workspace (provider chỉ render khi đã tải xong, nên không có trạng thái đang tải lần đầu).

/** Đọc trạng thái hai query trong cache, không tạo observer thứ hai (TanStack giữ một bản options mỗi khoá). */
function useListState(client: QueryClient, read: (client: QueryClient) => boolean): boolean {
  const subscribe = useCallback((onChange: () => void) => client.getQueryCache().subscribe(onChange), [client]);
  return useSyncExternalStore(subscribe, () => read(client), () => false);
}

const anyFailed = (client: QueryClient) => PLACEMENT_QUERY_KEYS.some((key) => client.getQueryState(key)?.status === "error");
const anyFetching = (client: QueryClient) => PLACEMENT_QUERY_KEYS.some((key) => client.getQueryState(key)?.fetchStatus === "fetching");

/**
 * `enabled` (đã kết nối Drive) → mở hộp thoại thì tải lại hai danh sách nếu đã quá `staleTime`, để thấy
 * không gian / dự án tạo ở tab hay máy khác (kể cả khi tab này chưa từng mất focus). `refresh.failed` = lần tải
 * gần nhất lỗi, đang hiện danh sách cũ.
 */
export function usePlacementData({ enabled }: { enabled: boolean }) {
  const { spaces, projects } = useWorkspace();
  const client = useQueryClient();
  useEffect(() => {
    if (enabled) refetchPlacementLists(client, { stale: true });
  }, [client, enabled]);
  const failed = useListState(client, anyFailed);
  const retrying = useListState(client, anyFetching);
  const retry = () => refetchPlacementLists(client);
  return { spaces, projects, refresh: { failed, retrying, retry } };
}
