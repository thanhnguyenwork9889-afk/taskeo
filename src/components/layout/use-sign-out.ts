"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { signOutAction } from "@/server/auth/actions";
import { hardNavigate } from "./hard-navigate";

/** Trang sau khi đăng xuất; `signOutAction` cũng chuyển về đây. */
export const SIGN_OUT_DESTINATION = "/login";

/**
 * Đăng xuất (T029 · R5). `signOutAction` xoá phiên rồi `redirect("/login")` — gọi từ client thì đó là
 * điều hướng **mềm**: QueryClient (dữ liệu workspace, `staleTime` 60 s) và các trang cũ Next giữ
 * trong `<Activity>` vẫn còn, máy dùng chung bấm Back là thấy lại. Theo
 * `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md` ("State and authentication"):
 * đăng xuất phải tải lại toàn trang. Nên sau khi action xong — promise **bị reject** bằng lỗi
 * redirect của Next (hành vi chuẩn khi action gọi `redirect`), nên bắt cả ca đó — xoá cache rồi
 * `location.replace` (thay mục lịch sử mà redirect mềm vừa thêm, không để hai mục /login).
 * Action lỗi thật (mạng) cũng vẫn xoá cache và về /login: trang đăng nhập tự đưa người còn phiên vào lại.
 */
export function useSignOut(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    try {
      await signOutAction();
    } catch {
      // Lỗi redirect của Next (đã đăng xuất) hoặc lỗi mạng: cả hai đều đi tiếp xuống dưới.
    }
    queryClient.clear();
    hardNavigate(SIGN_OUT_DESTINATION);
  }, [queryClient]);
}
