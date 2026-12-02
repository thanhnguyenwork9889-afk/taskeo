"use client";

import { createContext } from "react";
import type { Project, Space, Task, TaskStatus, WorkspaceFile, WorkspaceState } from "@/domain/types";
import type {
  NewFileInput,
  NewSpaceInput,
  NewTaskInput,
  ProjectChanges,
  SpaceChanges,
  TaskChanges,
} from "@/domain/workspace-actions";

// Context của lớp workspace (T029): `{ state, actions, capabilities }`. Hai provider điền context:
// `DemoWorkspaceProvider` (store localStorage, `demo-workspace-provider.tsx`) và
// `ApiWorkspaceProvider` (TanStack Query, `workspace-api-provider.tsx`). Hook đọc nằm ở
// `workspace-store.ts` (`useWorkspace`, `useWorkspaceActions`, `useWorkspaceCapabilities`) để các
// màn hình giữ nguyên chỗ import; khi chưa có provider, chúng rơi về store toàn cục như trước.
//
// File này **không** import `@tanstack/react-query` và không fetch: demo không được kéo lớp API vào.

/** Kết quả một thao tác ghi: dialog chờ được (vd. 409 trùng tên thì giữ dialog mở). */
export type WorkspaceActionResult<T> = { ok: true; data: T } | { ok: false; message: string };

/** Các thao tác ghi đặt tên; thao tác tạo trả bản ghi vừa tạo (id do server / store sinh) để điều hướng. */
export interface WorkspaceActions {
  createSpace(input: NewSpaceInput): Promise<WorkspaceActionResult<Space>>;
  updateSpace(id: string, changes: SpaceChanges): Promise<WorkspaceActionResult<Space>>;
  deleteSpace(id: string): Promise<WorkspaceActionResult<void>>;
  createProject(spaceId: string, name: string): Promise<WorkspaceActionResult<Project>>;
  updateProject(id: string, changes: ProjectChanges): Promise<WorkspaceActionResult<Project>>;
  deleteProject(id: string): Promise<WorkspaceActionResult<void>>;
  createTask(input: NewTaskInput): Promise<WorkspaceActionResult<Task>>;
  /** `message` là dòng nhật ký ở demo; configured bỏ qua (server tự ghi Activity). */
  updateTask(id: string, changes: TaskChanges, message: string): Promise<WorkspaceActionResult<Task>>;
  setTaskStatus(id: string, status: TaskStatus): Promise<WorkspaceActionResult<Task>>;
  toggleTaskDone(id: string): Promise<WorkspaceActionResult<Task>>;
  /** Chỉ demo (`capabilities.demoFiles`); configured trả `ok: false`. */
  createDemoFile(input: NewFileInput): Promise<WorkspaceActionResult<WorkspaceFile>>;
}

/** Phần giao diện chỉ chạy được ở một chế độ (API chưa nhận `addToCalendar` / `linkedFileIds`, docs 06). */
export interface WorkspaceCapabilities {
  taskCalendar: boolean;
  taskFileLinks: boolean;
  demoFiles: boolean;
}

export interface WorkspaceContextValue {
  state: WorkspaceState;
  actions: WorkspaceActions;
  capabilities: WorkspaceCapabilities;
}

export const DEMO_CAPABILITIES: WorkspaceCapabilities = Object.freeze({
  taskCalendar: true,
  taskFileLinks: true,
  demoFiles: true,
});

export const API_CAPABILITIES: WorkspaceCapabilities = Object.freeze({
  taskCalendar: false,
  taskFileLinks: false,
  demoFiles: false,
});

/** Câu báo lỗi của các thao tác không cần tới server (cả hai chế độ dùng chung). */
export const WORKSPACE_ACTION_MESSAGE = {
  emptyName: "Tên không được để trống.",
  duplicateProject: "Tên dự án đã tồn tại trong không gian này.",
  spaceNotFound: "Không tìm thấy không gian.",
  projectNotFound: "Không tìm thấy dự án.",
  taskNotFound: "Không tìm thấy công việc.",
  demoOnly: "Thao tác này chỉ có ở chế độ demo.",
} as const;

/** `null` = chưa mount provider nào: các hook rơi về store toàn cục (giai đoạn chuyển, tới P5). */
export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
