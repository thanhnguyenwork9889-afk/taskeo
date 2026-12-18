// Public API của module workspace: lớp khác chỉ import từ đây (ESLint chặn import sâu).
export { useQuickAdd } from "./hooks/use-quick-add";
export { actionErrorPlacement } from "./services/action-error";
export { SAMPLE_EVENTS, sampleRangeEvents } from "./services/seed";
export { kindFromDriveUrl, projectDeletionImpact, projectNameExists, spaceDeletionImpact } from "./services/workspace-actions";
export type { NewFileInput, NewSpaceInput, NewTaskInput, ProjectChanges, SpaceChanges, TaskChanges } from "./services/workspace-actions";
export { workspaceSourceFor } from "./services/workspace-sync";
export { DemoWorkspaceProvider } from "./store/demo-workspace-provider";
export { ApiWorkspaceProvider } from "./store/workspace-api-provider";
export type { WorkspaceLoadError } from "./store/workspace-api-provider";
export { WORKSPACE_ACTION_MESSAGE } from "./store/workspace-context";
export type { WorkspaceActionResult, WorkspaceActions } from "./store/workspace-context";
export { useSessionStart, useWorkspace, useWorkspaceActions, useWorkspaceCapabilities } from "./store/workspace-store";
