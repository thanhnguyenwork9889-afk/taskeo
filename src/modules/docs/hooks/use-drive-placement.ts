"use client";

import { useState } from "react";
import type { NamedOption, Project } from "@/shared/types/types";
import { initialSpaceId, resolvePlacement } from "../services/create-doc-state";

// Chọn không gian / dự án đích trong Drive cho hộp thoại tạo tài liệu (T017) và gắn file (T018).
// Logic chọn nằm ở `create-doc-state.ts` (hàm thuần, có test); hook này chỉ giữ điều người dùng muốn.

export interface DrivePlacementRequest {
  /** ID không gian khi mở hộp thoại; không còn trong danh sách → không gian đầu, kèm thông báo. */
  spaceId?: string;
  /** ID dự án khi mở hộp thoại (vd. mở từ trang dự án). */
  projectId?: string;
}

/**
 * State chỉ giữ lựa chọn **mong muốn**; lựa chọn hợp lệ suy lúc render (`resolvePlacement`) vì danh sách
 * có thể đổi khi đang mở. `projectChoice === null` = người dùng chưa chọn → theo dự án được yêu cầu;
 * đổi không gian → "Không gắn dự án".
 */
export function useDrivePlacement(request: DrivePlacementRequest, spaces: readonly NamedOption[], allProjects: readonly Project[]) {
  const [wantedSpaceId, setSpaceId] = useState(() => request.spaceId?.trim() || initialSpaceId(undefined, spaces));
  const [projectChoice, setProjectChoice] = useState<string | null>(null);
  const resolved = resolvePlacement({
    spaces,
    projects: allProjects,
    wantedSpaceId,
    wantedProjectId: projectChoice ?? request.projectId ?? "",
  });
  const changeSpace = (id: string) => {
    setSpaceId(id);
    setProjectChoice("");
  };
  // Đã chọn dự án (hoặc bấm "Đã hiểu") = chấp nhận không gian đang hiện: chốt lại để báo đúng về sau.
  const setProjectId = (id: string) => {
    setSpaceId(resolved.spaceId);
    setProjectChoice(id);
  };
  const acceptFallback = () => setProjectId(resolved.projectId);
  return { ...resolved, changeSpace, setProjectId, acceptFallback };
}

export type DrivePlacement = ReturnType<typeof useDrivePlacement>;
