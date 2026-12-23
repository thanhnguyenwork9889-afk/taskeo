"use client";

import { useQueryClient } from "@tanstack/react-query";
import { unstable_rethrow } from "next/navigation";
import { useCallback, useRef } from "react";
import { signOutAction } from "../services/actions";
import { hardNavigate } from "../components/hard-navigate";
import { useUI } from "@/shared/components/layout/ui-context";

/** Trang sau khi đăng xuất; `signOutAction` cũng chuyển về đây. */
export const SIGN_OUT_DESTINATION = "/login";

/** Toast khi action đăng xuất lỗi thật (mạng / server): phiên còn nguyên, người dùng ở lại trang. */
export const SIGN_OUT_FAILED_MESSAGE = "Đăng xuất không thành công, hãy thử lại.";

/**
 * `true` nếu `error` là lỗi điều hướng của Next (`redirect()` trong action). Dùng API công khai
 * `unstable_rethrow` của `next/navigation` (ném lại đúng các lỗi "điều khiển" của Next: redirect,
 * notFound…; xem `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/unstable_rethrow.md`)
 * thay vì đọc `digest` hay deep-import `isRedirectError` nội bộ. `signOutAction` chỉ có thể ném
 * redirect trong nhóm đó.
 */
function isNextNavigationError(error: unknown): boolean {
  try {
    unstable_rethrow(error);
    return false;
  } catch {
    return true;
  }
}

/**
 * Đăng xuất (T029 · R5, R17, R22). `signOutAction` xoá phiên rồi `redirect("/login")` — gọi từ client
 * thì promise **bị reject** bằng lỗi redirect của Next (server-action-reducer) và đó là điều hướng
 * **mềm**: QueryClient (dữ liệu workspace, `staleTime` 60 s) và các trang cũ Next giữ trong
 * `<Activity>` vẫn còn, máy dùng chung bấm Back là thấy lại. Theo
 * `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md` ("State and authentication"):
 * đăng xuất phải tải lại toàn trang. Nên khi action xong (resolve, hoặc reject bằng lỗi redirect) —
 * xoá cache rồi `location.replace` (thay mục lịch sử mà redirect mềm vừa thêm).
 *
 * Lỗi khác (mất mạng, server lỗi): phiên **còn**, và `/login` không kiểm phiên, `proxy.ts` bỏ qua
 * `/login` — chuyển trang ở đây là khiến người dùng tưởng đã đăng xuất. Nên ở lại trang, giữ cache,
 * báo lỗi để thử lại. Bấm lần hai khi lần đầu chưa xong bị bỏ qua (ref, chặn cả hai cú bấm cùng tick).
 *
 * `onSignedOut` chạy khi phiên đã xoá, ngay trước lúc tải lại trang: nơi gọi dọn dữ liệu riêng của nó.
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
    // Thành công: không mở khoá `busy` — trang sắp tải lại toàn bộ.
    queryClient.clear();
    onSignedOut?.();
    hardNavigate(SIGN_OUT_DESTINATION);
  }, [queryClient, notify, onSignedOut]);
}
