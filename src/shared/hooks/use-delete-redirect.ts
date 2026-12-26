"use client";

import { useCallback, useState } from "react";
import { IDLE, nextOnDeletingChange, redirectHref, type DeleteRedirectPhase } from "@/shared/utils/delete-redirect";

/** Điều hướng khi xoá thực thể từ trang chi tiết. */
export function useDeleteRedirect(target: string | null, exists: boolean) {
  const [phase, setPhase] = useState<DeleteRedirectPhase>(IDLE);

  const onDeletingChange = useCallback(
    (deleting: boolean) => setPhase((current) => nextOnDeletingChange(current, deleting, target)),
    [target],
  );

  return { redirectTo: redirectHref(phase, exists), onDeletingChange };
}
