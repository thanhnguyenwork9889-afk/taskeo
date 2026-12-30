"use client";

import { useEffect } from "react";
import { useWorkspace } from "@/modules/workspace";
import { pruneDrafts } from "@/shared/utils/text-drafts";

/** Dọn bản nháp của công việc đã mất, ở mọi trang (ngăn chi tiết có thể đang đóng). */
export function usePruneTaskDrafts(): void {
  const { tasks } = useWorkspace();
  useEffect(() => pruneDrafts("task", tasks.map((task) => task.id)), [tasks]);
}
