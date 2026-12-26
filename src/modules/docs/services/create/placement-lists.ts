import type { QueryClient } from "@tanstack/react-query";
import { INVALID_TARGET_CODE } from "@/shared/utils/google/drive-files";
import { WORKSPACE_QUERY_KEYS } from "@/shared/constants/query-keys";
import { CreateDocRequestError } from "./create-doc-api";

// Hai danh sách workspace mà ô chọn không gian / dự án của hộp thoại Drive đọc.

export const PLACEMENT_QUERY_KEYS = [WORKSPACE_QUERY_KEYS.spaces, WORKSPACE_QUERY_KEYS.projects] as const;

/** `stale: true` → chỉ tải lại danh sách đã quá `staleTime`. Lỗi nằm lại trong state của query. */
export function refetchPlacementLists(client: QueryClient, filters: { stale?: boolean } = {}): void {
  for (const queryKey of PLACEMENT_QUERY_KEYS) void client.refetchQueries({ queryKey, ...filters });
}

/**
 * Gửi nhận 404 = không gian / dự án đã chọn có thể không còn → làm mới để ô chọn đúng. Trừ `invalid_target`:
 * 404 đó nói về file được chọn, không phải chỗ đặt.
 */
export function invalidatePlacementOnMissing(client: QueryClient, error: unknown): void {
  if (!(error instanceof CreateDocRequestError) || error.status !== 404 || error.code === INVALID_TARGET_CODE) return;
  for (const queryKey of PLACEMENT_QUERY_KEYS) void client.invalidateQueries({ queryKey });
}
