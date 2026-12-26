"use client";

import { useQueryClient } from "@tanstack/react-query";
import { unstable_rethrow } from "next/navigation";
import { useCallback, useRef } from "react";
import { signOutAction } from "../services/actions";
import { hardNavigate } from "../components/hard-navigate";
import { useUI } from "@/shared/components/layout/ui-context";

/** Trang sau khi đăng xuất; `signOutAction` cũng chuyển về đây. */
const SIGN_OUT_DESTINATION = "/login";

/** Toast khi action đăng xuất lỗi thật (mạng / server): phiên còn nguyên, người dùng ở lại trang. */
export const SIGN_OUT_FAILED_MESSAGE = "Đăng xuất không thành công, hãy thử lại.";

/** `true` nếu `error` là lỗi điều hướng của Next (`redirect()` trong action). */
function isNextNavigationError(error: unknown): boolean {
  try {
    unstable_rethrow(error);
    return false;
  } catch {
    return true;
  }
}

/**
 * Đăng xuất. Theo `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md` ("State and
 * authentication"): đăng xuất phải tải lại toàn trang.
 */
export function useSignOut(onSignedOut?: () => void): () => Promise<void> {
  const queryClient = useQueryClient();
  const { notify } = useUI();
  const busy = useRef(false);
  return useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await signOutAction();
    } catch (error) {
      if (!isNextNavigationError(error)) {
        busy.current = false;
        notify(SIGN_OUT_FAILED_MESSAGE);
        return;
      }
    }
    queryClient.clear();
    onSignedOut?.();
    hardNavigate(SIGN_OUT_DESTINATION);
  }, [queryClient, notify, onSignedOut]);
}
