import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { driveFileListKeys } from "@/shared/constants/query-keys";

/**
 * Làm mới mọi danh sách file Drive — trang `/docs` lẫn hộp thoại Ctrl+K (T037). Chỉ resolve sau khi
 * mọi lượt invalidate (và refetch của query đang có observer) xong, để nút gọi có thể giữ khoá tới lúc đó.
 * Huỷ GET đang chạy trước: khi query chưa có dữ liệu, `invalidateQueries` dùng lại GET gửi trước lượt ghi.
 */
export function invalidateDriveFileLists(queryClient: QueryClient): Promise<void> {
  const reload = (queryKey: QueryKey) =>
    queryClient.cancelQueries({ queryKey }).then(() => queryClient.invalidateQueries({ queryKey }));
  return Promise.all(driveFileListKeys().map(reload)).then(() => undefined);
}
