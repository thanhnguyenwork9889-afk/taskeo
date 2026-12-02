"use client";

import { useQueries, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect, useMemo, type ReactNode } from "react";
import { WORKSPACE_QUERY_KEYS, workspaceKeysToInvalidate, type WorkspaceWriteKind } from "@/components/layout/query-keys";
import type { Project, Space, Task } from "@/domain/types";
import { projectReadSchema, spaceReadSchema, taskReadSchema } from "@/domain/validation";
import {
  applyTaskStatus,
  assembleWorkspaceState,
  createProjectRequest,
  createSpaceRequest,
  createTaskRequest,
  deleteProjectRequest,
  deleteSpaceRequest,
  nextToggleStatus,
  setTaskStatusRequest,
  updateProjectRequest,
  updateSpaceRequest,
  updateTaskRequest,
} from "@/domain/workspace-sync";
import { isUnauthorized, sendWorkspaceRequest, workspaceErrorMessage, workspaceQueryOptions } from "./workspace-api";
import {
  API_CAPABILITIES,
  WORKSPACE_ACTION_MESSAGE as MSG,
  WorkspaceContext,
  type WorkspaceActionResult,
  type WorkspaceActions,
  type WorkspaceContextValue,
} from "./workspace-context";

// Provider của chế độ configured (T029): 4 query GET (`workspaceQueryOptions`) → `WorkspaceState`,
// thao tác ghi gửi request do `domain/workspace-sync` dựng rồi invalidate khoá bị ảnh hưởng
// (`workspaceKeysToInvalidate`). Chỉ đổi trạng thái / tick xong là lạc quan (`cancelQueries` rồi
// `setQueryData`); lỗi không tự hoàn tác mà invalidate để khớp lại server. Thao tác tạo chờ server
// (id do server sinh) và trả bản ghi để nơi gọi điều hướng.
//
// Trạng thái: chưa đủ dữ liệu → `fallback`; 401 ở bất kỳ query nào → `onUnauthorized` + `fallback`;
// lỗi khác khi **chưa có** dữ liệu → `renderError`. Refetch nền lỗi (≠ 401) mà dữ liệu cũ còn thì
// vẫn hiện dữ liệu cũ (thao tác ghi đã báo lỗi qua `onError`).

export interface WorkspaceLoadError {
  message: string;
  /** Tải lại các query đang lỗi. */
  retry: () => void;
}

export interface ApiWorkspaceProviderProps {
  children: ReactNode;
  /** Khung chờ khi đang tải lần đầu, và khi phiên hết hạn (trong lúc chuyển về `/login`). */
  fallback: ReactNode;
  /** Khối lỗi khi một GET thất bại (≠ 401) và chưa có dữ liệu. */
  renderError: (error: WorkspaceLoadError) => ReactNode;
  /**
   * Thao tác ghi bị API từ chối (≠ 401): AppShell truyền `notify`. Hai callback này nên **ổn định**
   * (`useCallback` / hàm từ context): đổi tham chiếu là `actions` đổi theo và mọi nơi dùng render lại.
   */
  onError: (message: string) => void;
  /** 401 ở GET hoặc ở thao tác ghi; có thể bị gọi nhiều lần, phải idempotent (vd. `router.replace`). */
  onUnauthorized: () => void;
}

interface Callbacks {
  onError: (message: string) => void;
  onUnauthorized: () => void;
}

const W = WORKSPACE_QUERY_KEYS;

const ok = <T,>(data: T): WorkspaceActionResult<T> => ({ ok: true, data });
const fail = <T,>(message: string): WorkspaceActionResult<T> => ({ ok: false, message });

function findIn<T extends { id: string }>(client: QueryClient, key: QueryKey, id: string): T | undefined {
  return client.getQueryData<T[]>(key)?.find((item) => item.id === id);
}

/** Thao tác ghi configured; dựng lại khi `client` / callback đổi tham chiếu. */
function createApiWorkspaceActions(client: QueryClient, callbacks: Callbacks): WorkspaceActions {
  const invalidate = (kind: WorkspaceWriteKind) =>
    Promise.all(workspaceKeysToInvalidate(kind).map((queryKey) => client.invalidateQueries({ queryKey })));

  /**
   * Gửi rồi invalidate (cả khi lỗi, để khớp lại server). Chờ refetch xong mới trả kết quả: nơi gọi
   * điều hướng tới bản ghi mới thì state đã có bản ghi đó.
   */
  async function run<T>(kind: WorkspaceWriteKind, send: () => Promise<T>): Promise<WorkspaceActionResult<T>> {
    try {
      const data = await send();
      await invalidate(kind);
      return ok(data);
    } catch (error) {
      const message = workspaceErrorMessage(error);
      if (isUnauthorized(error)) callbacks.onUnauthorized();
      else callbacks.onError(message);
      await invalidate(kind);
      return fail(message);
    }
  }

  async function changeStatus(id: string, status: Task["status"]): Promise<WorkspaceActionResult<Task>> {
    await client.cancelQueries({ queryKey: W.tasks });
    const nowIso = new Date().toISOString();
    client.setQueryData<Task[]>(W.tasks, (tasks) => (tasks ? applyTaskStatus(tasks, id, status, nowIso) : tasks));
    return run("task", () => sendWorkspaceRequest(setTaskStatusRequest(id, status), taskReadSchema));
  }

  return {
    async createSpace(input) {
      const request = createSpaceRequest(input);
      if (!request) return fail(MSG.emptyName);
      return run("space", () => sendWorkspaceRequest(request, spaceReadSchema));
    },
    async updateSpace(id, changes) {
      const request = updateSpaceRequest(id, changes);
      if (!request) {
        const space = findIn<Space>(client, W.spaces, id);
        return space ? ok(space) : fail(MSG.spaceNotFound);
      }
      return run("space", () => sendWorkspaceRequest(request, spaceReadSchema));
    },
    async deleteSpace(id) {
      return run("space-delete", () => sendWorkspaceRequest(deleteSpaceRequest(id)));
    },
    async createProject(spaceId, name) {
      const request = createProjectRequest(spaceId, name);
      if (!request) return fail(MSG.emptyName);
      return run("project", () => sendWorkspaceRequest(request, projectReadSchema));
    },
    async updateProject(id, changes) {
      const request = updateProjectRequest(id, changes);
      if (!request) {
        const project = findIn<Project>(client, W.projects, id);
        return project ? ok(project) : fail(MSG.projectNotFound);
      }
      return run("project", () => sendWorkspaceRequest(request, projectReadSchema));
    },
    async deleteProject(id) {
      return run("project-delete", () => sendWorkspaceRequest(deleteProjectRequest(id)));
    },
    async createTask(input) {
      const request = createTaskRequest(input);
      if (!request) return fail(MSG.emptyName);
      return run("task", () => sendWorkspaceRequest(request, taskReadSchema));
    },
    // `message` bỏ qua: server tự ghi Activity khi tạo việc / đổi trạng thái (docs 06).
    async updateTask(id, changes) {
      const request = updateTaskRequest(id, changes);
      if (!request) {
        const task = findIn<Task>(client, W.tasks, id);
        return task ? ok(task) : fail(MSG.taskNotFound);
      }
      return run("task", () => sendWorkspaceRequest(request, taskReadSchema));
    },
    async setTaskStatus(id, status) {
      return changeStatus(id, status);
    },
    async toggleTaskDone(id) {
      const task = findIn<Task>(client, W.tasks, id);
      if (!task) return fail(MSG.taskNotFound);
      return changeStatus(id, nextToggleStatus(task));
    },
    async createDemoFile() {
      return fail(MSG.demoOnly);
    },
  };
}

export function ApiWorkspaceProvider({ children, fallback, renderError, onError, onUnauthorized }: ApiWorkspaceProviderProps) {
  const client = useQueryClient();

  const [spaces, projects, tasks, activities] = useQueries({ queries: workspaceQueryOptions() });
  const results = [spaces, projects, tasks, activities];
  const unauthorized = results.some((result) => isUnauthorized(result.error));
  const loadError = results.find((result) => result.isError && result.data === undefined);

  useEffect(() => {
    if (unauthorized) onUnauthorized();
  }, [unauthorized, onUnauthorized]);

  const actions = useMemo(
    () => createApiWorkspaceActions(client, { onError, onUnauthorized }),
    [client, onError, onUnauthorized],
  );

  const value = useMemo<WorkspaceContextValue | null>(() => {
    if (!spaces.data || !projects.data || !tasks.data || !activities.data) return null;
    const state = assembleWorkspaceState(spaces.data, projects.data, tasks.data, activities.data);
    return { state, actions, capabilities: API_CAPABILITIES };
  }, [spaces.data, projects.data, tasks.data, activities.data, actions]);

  if (unauthorized) return fallback;
  if (loadError) {
    const retry = () => {
      for (const result of results) if (result.isError) void result.refetch();
    };
    return renderError({ message: workspaceErrorMessage(loadError.error), retry });
  }
  if (!value) return fallback;
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
