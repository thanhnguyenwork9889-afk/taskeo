"use client";

import { useEffect } from "react";
import { useWorkspace } from "@/modules/workspace";
import { pruneDrafts } from "@/shared/utils/text-drafts";

/** Dọn bản nháp của dự án đã mất, ở mọi trang. */
export function usePruneProjectDrafts(): void {
  const { projects } = useWorkspace();
  useEffect(() => pruneDrafts("project", projects.map((project) => project.id)), [projects]);
}
