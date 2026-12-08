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

/** Thao tác ghi thất bại. `status` / `code` lấy từ phản hồi API (`ApiEnvelopeError`) nếu có. */
export interface WorkspaceActionFailure {
  ok: false;
  message: string;
  /**
   * Mã HTTP của API (409 trùng tên, 400, 401…); không có khi lỗi xảy ra trước khi gửi (tên trống,
   * không thấy bản ghi) hoặc lỗi mạng. Demo đặt `409` cho tên dự án trùng để nơi gọi rẽ nhánh như
   * configured, không phải so chuỗi thông điệp.
   */
  status?: number;
  /** `error.code` của API nếu có (vd. `already_attached`). */
  code?: string;
}

/** Kết quả một thao tác ghi: dialog chờ được (vd. 409 trùng tên thì giữ dialog mở). */
export type WorkspaceActionResult<T> = { ok: true; data: T } | WorkspaceActionFailure;

export const actionOk = <T>(data: T): WorkspaceActionResult<T> => ({ ok: true, data });

/** Kết quả lỗi; chỉ thêm `status` / `code` khi có (không để khoá `undefined`). */
export function actionFailure<T>(message: string, details: { status?: number; code?: string } = {}): WorkspaceActionResult<T> {
  return {
    ok: false,
    message,
    ...(details.status !== undefined && { status: details.status }),
    ...(details.code !== undefined && { code: details.code }),
  };
}

/** Mã HTTP mà demo gán cho lỗi trùng tên dự án, trùng với `409` của API. */
export const DUPLICATE_STATUS = 409;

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
  /**
   * Bật / tắt đẩy hạn chót lên Google Calendar. Configured: `PUT` / `DELETE /api/tasks/[id]/calendar`,
   * **không** lạc quan (công tắc theo `Task` server trả); lỗi mang `status` / `code` (409
   * `no_due_date`, 403 `calendar_events_not_connected`, 502…). Demo: chỉ đổi cờ `addToCalendar` cục bộ.
   */
  setTaskCalendar(id: string, enabled: boolean): Promise<WorkspaceActionResult<Task>>;
  /** Chỉ demo (`capabilities.demoFiles`); configured trả `ok: false`. */
  createDemoFile(input: NewFileInput): Promise<WorkspaceActionResult<WorkspaceFile>>;
}

/**
 * Phần giao diện chỉ chạy được ở một chế độ. `taskCalendar`: cả hai chế độ (configured qua route
 * `/api/tasks/[id]/calendar`, T030; demo chỉ lưu cờ). `taskFileLinks`: API chưa nhận `linkedFileIds` (docs 06).
 */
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
  // T030: bật ở P6 cùng lúc drawer chuyển sang `setTaskCalendar` (giữ mỗi commit xanh).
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

/** Dòng nhật ký demo khi bật / tắt đồng bộ lịch (như công tắc trong drawer trước T030). */
export const TASK_CALENDAR_ACTIVITY_MESSAGE = {
  enabled: "Bật đồng bộ lịch",
  disabled: "Tắt đồng bộ lịch",
} as const;

/**
 * `null` = chưa mount provider nào: các hook rơi về store demo toàn cục. Chỉ dành cho test và chế độ
 * demo; ở configured mọi màn hình nằm trong `ApiWorkspaceProvider` (AppShell), component đặt ngoài
 * provider sẽ thấy dữ liệu mẫu (xem `workspace-store.ts`).
 */
export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
