"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspace } from "@/modules/workspace";
import { WORKSPACE_QUERY_KEYS } from "@/shared/constants/query-keys";

// Không gian / dự án cho hộp thoại tạo tài liệu (T017) và gắn file (T018), chế độ configured: đọc từ
// workspace (provider chỉ render khi đã tải xong, nên không có trạng thái đang tải / lỗi ở đây).

/**
 * `enabled` (đã kết nối Drive) → mở hộp thoại thì tải lại hai danh sách nếu đã quá `staleTime`, để thấy
 * không gian / dự án tạo ở tab hay máy khác (app tắt `refetchOnWindowFocus`).
 */
export function usePlacementData({ enabled }: { enabled: boolean }) {
  const { spaces, projects } = useWorkspace();
  const client = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    for (const queryKey of [WORKSPACE_QUERY_KEYS.spaces, WORKSPACE_QUERY_KEYS.projects]) {
      void client.refetchQueries({ queryKey, stale: true });
    }
  }, [client, enabled]);
  return { spaces, projects };
}
