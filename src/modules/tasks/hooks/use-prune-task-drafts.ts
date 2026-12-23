"use client";

import { useEffect } from "react";
import { useWorkspace } from "@/modules/workspace";
import { pruneTaskDrafts } from "../services/text-drafts";

/** Dọn bản nháp của công việc đã mất, ở mọi trang (ngăn chi tiết có thể đang đóng). Gọi một lần trong shell. */
export function usePruneTaskDrafts(): void {
  const { tasks } = useWorkspace();
  useEffect(() => pruneTaskDrafts(tasks.map((task) => task.id)), [tasks]);
}
