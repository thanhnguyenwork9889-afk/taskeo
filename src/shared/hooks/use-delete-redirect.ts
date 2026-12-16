"use client";

import { useCallback, useState } from "react";
import { IDLE, nextOnDeletingChange, redirectHref, type DeleteRedirectPhase } from "@/shared/utils/delete-redirect";

/**
 * Điều hướng khi xoá thực thể từ trang chi tiết (T060 · R8). `target` là đích khi xoá xong (null nếu
 * thực thể đã mất), `exists` là thực thể còn trong state hay không. Truyền `onDeletingChange` cho
 * hộp thoại xoá; khi `redirectTo` khác null, render `<ReplaceRoute href={redirectTo} />`.
 *
 * Không dùng timer: cờ `false` (DELETE lỗi) có thể tới trước lần render gỡ thực thể, nên pha `failed`
 * giữ đích tới khi người dùng xoá lại; quyết định chỉ theo `exists` hiện hành.
 */
export function useDeleteRedirect(target: string | null, exists: boolean) {
  const [phase, setPhase] = useState<DeleteRedirectPhase>(IDLE);

  const onDeletingChange = useCallback(
    (deleting: boolean) => setPhase((current) => nextOnDeletingChange(current, deleting, target)),
    [target],
  );

  return { redirectTo: redirectHref(phase, exists), onDeletingChange };
}
