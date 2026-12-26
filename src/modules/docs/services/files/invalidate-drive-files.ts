import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { driveFileListKeys } from "@/shared/constants/query-keys";

/** Làm mới mọi danh sách file Drive — trang `/docs` lẫn hộp thoại Ctrl+K. */
export function invalidateDriveFileLists(queryClient: QueryClient): Promise<void> {
  const reload = (queryKey: QueryKey) =>
    queryClient.cancelQueries({ queryKey }).then(() => queryClient.invalidateQueries({ queryKey }));
  return Promise.all(driveFileListKeys().map(reload)).then(() => undefined);
}
