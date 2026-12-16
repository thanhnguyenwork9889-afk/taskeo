"use client";

import { useCallback, useEffect, useState } from "react";
import { IDLE, nextOnDeletingChange, redirectHref, settleOnExists, type DeleteRedirectPhase } from "@/shared/utils/delete-redirect";

/**
 * Điều hướng khi xoá thực thể từ trang chi tiết (T060 · R8). `target` là đích khi xoá xong (null nếu
 * thực thể đã mất), `exists` là thực thể còn trong state hay không. Truyền `onDeletingChange` cho
 * hộp thoại xoá; khi `redirectTo` khác null, render `<ReplaceRoute href={redirectTo} />`.
 *
 * Cờ `false` (DELETE lỗi) có thể tới trước một tick so với lần render khi refetch gỡ thực thể, nên
 * pha `failed` chỉ về `idle` sau một macrotask nếu thực thể vẫn còn; mất trong lúc chờ thì vẫn điều hướng.
 */
export function useDeleteRedirect(target: string | null, exists: boolean) {
  const [phase, setPhase] = useState<DeleteRedirectPhase>(IDLE);

  const onDeletingChange = useCallback(
    (deleting: boolean) => setPhase((current) => nextOnDeletingChange(current, deleting, target)),
    [target],
  );

  useEffect(() => {
    if (phase.kind !== "failed") return;
    const timer = setTimeout(() => setPhase((current) => settleOnExists(current, exists)), 0);
    return () => clearTimeout(timer);
  }, [phase, exists]);

  return { redirectTo: redirectHref(phase, exists), onDeletingChange };
}
