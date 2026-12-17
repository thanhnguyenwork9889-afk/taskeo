"use client";

import { useState } from "react";
import type { Project } from "@/shared/types/types";
import type { NamedOption } from "../services/create-doc-api";
import { initialProjectId, initialSpaceId } from "../services/create-doc-state";

// Chọn không gian / dự án đích trong Drive cho hộp thoại tạo tài liệu (T017) và gắn file (T018).
// Logic chọn sẵn nằm ở `create-doc-state.ts` (hàm thuần, có test); hook này chỉ giữ state.

export interface DrivePlacementRequest {
  /** ID không gian khi mở hộp thoại; không có trong danh sách (vừa bị xoá) → không gian đầu. */
  spaceId?: string;
  /** ID dự án khi mở hộp thoại (vd. mở từ trang dự án). */
  projectId?: string;
}

/**
 * State chọn chỗ đặt file. Dự án: `projectChoice === null` = người dùng chưa chọn → dùng `initialProjectId`;
 * đổi không gian → reset về "Không gắn dự án".
 */
export function useDrivePlacement(request: DrivePlacementRequest, spaces: readonly NamedOption[], allProjects: readonly Project[]) {
  const [spaceId, setSpaceId] = useState(() => initialSpaceId(request.spaceId, spaces));
  const [projectChoice, setProjectChoice] = useState<string | null>(null);
  const projects = allProjects.filter((project) => project.spaceId === spaceId);
  const changeSpace = (id: string) => {
    setSpaceId(id);
    setProjectChoice("");
  };
  return {
    spaceId,
    /** `""` = không gắn dự án. */
    projectId: projectChoice ?? initialProjectId(request.projectId, projects),
    projects,
    changeSpace,
    setProjectId: setProjectChoice,
  };
}

export type DrivePlacement = ReturnType<typeof useDrivePlacement>;
