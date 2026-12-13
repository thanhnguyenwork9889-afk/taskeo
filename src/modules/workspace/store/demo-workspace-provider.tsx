"use client";

import { useMemo, type ReactNode } from "react";
import { DEMO_CAPABILITIES, WorkspaceContext, type WorkspaceContextValue } from "./workspace-context";
import { demoWorkspaceActions, useWorkspaceState } from "./workspace-store";

// Provider của chế độ demo (T029): state từ store localStorage (`workspace-next:v1`), thao tác chạy
// recipe của `modules/workspace/services/workspace-actions` qua `updateWorkspace`. **Không** import
// `@tanstack/react-query`, không fetch: demo không có đường nào tới `/api/*` của workspace.

export interface DemoWorkspaceProviderProps {
  children: ReactNode;
  /** Hiện khi store chưa có state (render phía server / hydrate: snapshot server là `null`). */
  fallback: ReactNode;
}

export function DemoWorkspaceProvider({ children, fallback }: DemoWorkspaceProviderProps) {
  const state = useWorkspaceState();
  const value = useMemo<WorkspaceContextValue | null>(
    () => (state ? { state, actions: demoWorkspaceActions, capabilities: DEMO_CAPABILITIES } : null),
    [state],
  );
  if (!value) return fallback;
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
