import type { QueryClient } from "@tanstack/react-query";
import { driveFileListKeys } from "@/shared/constants/query-keys";

/**
 * Làm mới mọi danh sách file Drive — trang `/docs` lẫn hộp thoại Ctrl+K (T037). Chỉ resolve sau khi
 * mọi lượt invalidate (và refetch của query đang có observer) xong, để nút gọi có thể giữ khoá tới lúc đó.
 */
export function invalidateDriveFileLists(queryClient: QueryClient): Promise<void> {
  return Promise.all(driveFileListKeys().map((queryKey) => queryClient.invalidateQueries({ queryKey }))).then(() => undefined);
}
