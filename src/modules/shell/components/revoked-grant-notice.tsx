"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useUI, useViewer } from "@/shared/components/layout/ui-context";
import { REVOKED_GRANT_MESSAGE } from "@/shared/constants/labels";
import { forgetDisconnected, revokedGrantKind, type RevokedGrantKind } from "../services/revoked-grant";

/**
 * Toast chủ động khi API báo quyền Google đã bị thu hồi (T95c). Nghe query cache (không nghe
 * mutation), mỗi loại chỉ báo một lần cho tới khi viewer ngắt kết nối loại đó để nhiều query cùng lỗi không dội toast.
 */
export function RevokedGrantNotice() {
  const queryClient = useQueryClient();
  const { notify } = useUI();
  const { driveConnected, calendarConnected, gmailConnected } = useViewer();
  const announced = useRef<Set<RevokedGrantKind>>(new Set());
  const latest = useRef({ notify, viewer: { driveConnected, calendarConnected, gmailConnected } });

  // Ghi `latest` trong effect (sau commit) nên có cửa sổ rất hẹp giữa render và commit mà lỗi tới vẫn thấy viewer
  // cũ; chấp nhận vì effect chạy ngay sau commit. Không ghi ref trong render (không thuần).
  // Viewer / notify mới nhất + quên loại đã ngắt kết nối, cùng một chỗ; việc nghe cache không phụ thuộc chúng
  // nên không có khoảng hở huỷ-đăng ký lại làm rớt sự kiện lỗi.
  useEffect(() => {
    latest.current = { notify, viewer: { driveConnected, calendarConnected, gmailConnected } };
    announced.current = forgetDisconnected(announced.current, { driveConnected, calendarConnected, gmailConnected });
  }, [notify, driveConnected, calendarConnected, gmailConnected]);

  useEffect(() => {
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "error") return;
      const kind = revokedGrantKind(event.action.error, latest.current.viewer);
      if (!kind || announced.current.has(kind)) return;
      announced.current.add(kind);
      latest.current.notify(REVOKED_GRANT_MESSAGE[kind]);
    });
  }, [queryClient]);

  return null;
}
