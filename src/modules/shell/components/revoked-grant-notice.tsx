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
  const viewer = useViewer();
  const { driveConnected, calendarConnected } = viewer;
  const announced = useRef<Set<RevokedGrantKind>>(new Set());

  useEffect(() => {
    announced.current = forgetDisconnected(announced.current, { driveConnected, calendarConnected });
  }, [driveConnected, calendarConnected]);

  useEffect(() => {
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "error") return;
      const kind = revokedGrantKind(event.action.error, { driveConnected, calendarConnected });
      if (!kind || announced.current.has(kind)) return;
      announced.current.add(kind);
      notify(REVOKED_GRANT_MESSAGE[kind]);
    });
  }, [queryClient, notify, driveConnected, calendarConnected]);

  return null;
}
