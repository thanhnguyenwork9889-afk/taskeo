"use client";

import { useQueries, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { WORKSPACE_QUERY_KEYS, workspaceKeysToInvalidate, type WorkspaceWriteKind } from "@/components/layout/query-keys";
import type { Project, Space, Task } from "@/domain/types";
import { projectReadSchema, spaceReadSchema, taskReadSchema } from "@/domain/validation";
import {
  applyEntityChanges,
  applySpaceChanges,
  applyTaskChanges,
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
  type WorkspaceRequest,
} from "@/domain/workspace-sync";
import { createInFlightWrites, type InFlightWrites } from "./in-flight-writes";
import {
  isUnauthorized,
  sendWorkspaceRequest,
  workspaceErrorDetails,
  workspaceErrorMessage,
  workspaceQueryOptions,
} from "./workspace-api";
import {
  actionFailure,
  actionOk,
  API_CAPABILITIES,
  WORKSPACE_ACTION_MESSAGE as MSG,
  WorkspaceContext,
  type WorkspaceActionResult,
  type WorkspaceActions,
  type WorkspaceContextValue,
} from "./workspace-context";

// Provider của chế độ configured (T029): 4 query GET (`workspaceQueryOptions`) → `WorkspaceState`,
// thao tác ghi gửi request do `domain/workspace-sync` dựng rồi invalidate khoá bị ảnh hưởng
// (`workspaceKeysToInvalidate`). Mọi thao tác **sửa** (đổi trạng thái, tick xong, sửa công việc / dự
// án / không gian) là lạc quan (`cancelQueries` rồi `setQueryData` theo đúng body gửi đi); lỗi không
// tự hoàn tác mà invalidate để khớp lại server. Invalidate của một key hoãn tới khi lần ghi cuối
// đụng key đó kết thúc (`in-flight-writes.ts`). Thao tác tạo chờ server (id do server sinh) và trả
// bản ghi để nơi gọi điều hướng. Lỗi trả `status` / `code` của API (`WorkspaceActionFailure`).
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

type Entity = { id: string };

interface RunOptions {
  /** Lạc quan: huỷ refetch đang chạy của `key` rồi sửa cache bằng `update` trước khi gửi. */
  optimistic?: { key: QueryKey; update: (list: Entity[]) => Entity[] };
  /** Thao tác tạo: thêm bản ghi server trả về vào danh sách `key` (khi invalidate đang bị hoãn). */
  appendTo?: QueryKey;
}

/** Hàm dùng chung của các nhóm thao tác ghi configured. */
interface ApiWriter {
  client: QueryClient;
  run<T>(kind: WorkspaceWriteKind, send: () => Promise<T>, options?: RunOptions): Promise<WorkspaceActionResult<T>>;
}

function findIn<T extends Entity>(client: QueryClient, key: QueryKey, id: string): T | undefined {
  return client.getQueryData<T[]>(key)?.find((item) => item.id === id);
}

/** PATCH rỗng (không có gì để gửi): trả bản ghi đang có trong cache, như demo trả state cũ. */
function unchanged<T extends Entity>(client: QueryClient, key: QueryKey, id: string, notFound: string): WorkspaceActionResult<T> {
  const item = findIn<T>(client, key, id);
  return item ? actionOk(item) : actionFailure(notFound);
}

function upsert(list: Entity[] | undefined, item: Entity): Entity[] | undefined {
  return list && !list.some((existing) => existing.id === item.id) ? [...list, item] : list;
}

/**
 * Gửi rồi invalidate (cả khi lỗi, để khớp lại server). Mỗi key chỉ được invalidate khi **không còn**
 * lần ghi nào khác đang bay đụng tới nó (`writes`, R14): refetch của lần ghi trước không đè bản lạc
 * quan của lần ghi sau. Chờ refetch xong mới trả kết quả: nơi gọi điều hướng tới bản ghi mới thì state
 * đã có bản ghi đó (khi invalidate bị hoãn, `appendTo` thêm sẵn bản ghi vào cache).
 */
function createApiWriter(client: QueryClient, callbacks: Callbacks, writes: InFlightWrites): ApiWriter {
  const settle = (keys: QueryKey[]) =>
    Promise.all(writes.end(keys).map((queryKey) => client.invalidateQueries({ queryKey })));

  async function run<T>(kind: WorkspaceWriteKind, send: () => Promise<T>, options: RunOptions = {}) {
    const keys = workspaceKeysToInvalidate(kind);
    writes.begin(keys);
    const { optimistic, appendTo } = options;
    if (optimistic) {
      await client.cancelQueries({ queryKey: optimistic.key });
      client.setQueryData<Entity[]>(optimistic.key, (list) => (list ? optimistic.update(list) : list));
    }
    try {
      const data = await send();
      if (appendTo) client.setQueryData<Entity[]>(appendTo, (list) => upsert(list, data as Entity));
      await settle(keys);
      return actionOk(data);
    } catch (error) {
      const message = workspaceErrorMessage(error);
      if (isUnauthorized(error)) callbacks.onUnauthorized();
      else callbacks.onError(message);
      await settle(keys);
      return actionFailure<T>(message, workspaceErrorDetails(error));
    }
  }

  return { client, run };
}

function apiSpaceActions({ client, run }: ApiWriter): Pick<WorkspaceActions, "createSpace" | "updateSpace" | "deleteSpace"> {
  return {
    async createSpace(input) {
      const request = createSpaceRequest(input);
      if (!request) return actionFailure(MSG.emptyName);
      return run("space", () => sendWorkspaceRequest(request, spaceReadSchema), { appendTo: W.spaces });
    },
    async updateSpace(id, changes) {
      const request = updateSpaceRequest(id, changes);
      if (!request) return unchanged<Space>(client, W.spaces, id, MSG.spaceNotFound);
      const body = request.body ?? {};
      return run("space", () => sendWorkspaceRequest(request, spaceReadSchema), {
        optimistic: { key: W.spaces, update: (spaces) => applySpaceChanges(spaces as Space[], id, body) },
      });
    },
    async deleteSpace(id) {
      return run("space-delete", () => sendWorkspaceRequest(deleteSpaceRequest(id)));
    },
  };
}

function apiProjectActions({ client, run }: ApiWriter): Pick<WorkspaceActions, "createProject" | "updateProject" | "deleteProject"> {
  return {
    async createProject(spaceId, name) {
      const request = createProjectRequest(spaceId, name);
      if (!request) return actionFailure(MSG.emptyName);
      return run("project", () => sendWorkspaceRequest(request, projectReadSchema), { appendTo: W.projects });
    },
    async updateProject(id, changes) {
      const request = updateProjectRequest(id, changes);
      if (!request) return unchanged<Project>(client, W.projects, id, MSG.projectNotFound);
      const body = request.body ?? {};
      return run("project", () => sendWorkspaceRequest(request, projectReadSchema), {
        optimistic: { key: W.projects, update: (projects) => applyEntityChanges(projects, id, body) },
      });
    },
    async deleteProject(id) {
      return run("project-delete", () => sendWorkspaceRequest(deleteProjectRequest(id)));
    },
  };
}

type TaskActionNames = "createTask" | "updateTask" | "setTaskStatus" | "toggleTaskDone";

function apiTaskActions({ client, run }: ApiWriter): Pick<WorkspaceActions, TaskActionNames> {
  /** PATCH công việc lạc quan: cache đổi theo đúng `body` sẽ gửi (trạng thái → `completedAt`). */
  function patchTask(id: string, request: WorkspaceRequest): Promise<WorkspaceActionResult<Task>> {
    const body = request.body ?? {};
    const nowIso = new Date().toISOString();
    const projects = client.getQueryData<Project[]>(W.projects) ?? [];
    const update = (tasks: Entity[]) => applyTaskChanges(tasks as Task[], id, body, nowIso, projects);
    return run("task", () => sendWorkspaceRequest(request, taskReadSchema), { optimistic: { key: W.tasks, update } });
  }

  return {
    async createTask(input) {
      const request = createTaskRequest(input);
      if (!request) return actionFailure(MSG.emptyName);
      return run("task", () => sendWorkspaceRequest(request, taskReadSchema), { appendTo: W.tasks });
    },
    // `message` bỏ qua: server tự ghi Activity khi tạo việc / đổi trạng thái (docs 06).
    async updateTask(id, changes) {
      const request = updateTaskRequest(id, changes);
      if (!request) return unchanged<Task>(client, W.tasks, id, MSG.taskNotFound);
      return patchTask(id, request);
    },
    async setTaskStatus(id, status) {
      return patchTask(id, setTaskStatusRequest(id, status));
    },
    async toggleTaskDone(id) {
      const task = findIn<Task>(client, W.tasks, id);
      if (!task) return actionFailure(MSG.taskNotFound);
      return patchTask(id, setTaskStatusRequest(id, nextToggleStatus(task)));
    },
  };
}

/** Thao tác ghi configured; dựng lại khi `client` / callback đổi tham chiếu (`writes` giữ nguyên). */
function createApiWorkspaceActions(client: QueryClient, callbacks: Callbacks, writes: InFlightWrites): WorkspaceActions {
  const writer = createApiWriter(client, callbacks, writes);
  return {
    ...apiSpaceActions(writer),
    ...apiProjectActions(writer),
    ...apiTaskActions(writer),
    async createDemoFile() {
      return actionFailure(MSG.demoOnly);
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

  // Bộ đếm ghi đang bay sống cùng provider: đổi callback dựng lại `actions` nhưng không mất bộ đếm.
  const [writes] = useState(createInFlightWrites);
  const actions = useMemo(
    () => createApiWorkspaceActions(client, { onError, onUnauthorized }, writes),
    [client, onError, onUnauthorized, writes],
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
