"use client";

import { hashKey, useQueries, useQueryClient, type Query, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { isApiTimeoutError } from "@/core/http/api-envelope";
import {
  CALENDAR_RANGE_QUERY_KEY,
  CALENDAR_TODAY_QUERY_KEY,
  DRIVE_FILE_COUNTS_QUERY_KEY,
  driveFileListKeys,
  WORKSPACE_QUERY_KEYS,
  workspaceKeysToInvalidate,
  type WorkspaceWriteKind,
} from "@/shared/constants/query-keys";
import { API_TIMEOUT_CODE, DRIVE_MOVE_RELOAD_DELAYS_MS, DRIVE_RELOAD_RETRY_MS } from "@/shared/constants/timeouts";
import type { Project, Space, Task } from "@/shared/types";
import { projectReadSchema, spaceReadSchema, taskReadSchema } from "@/shared/schemas";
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
  deleteTaskRequest,
  nextToggleStatus,
  setTaskCalendarRequest,
  setTaskStatusRequest,
  updateProjectRequest,
  updateSpaceRequest,
  updateTaskRequest,
  type WorkspaceRequest,
} from "../services/workspace-sync";
import { createDelayedRuns, type DelayedRuns } from "./delayed-runs";
import { createEntityWriteQueue, createInFlightWrites, type EntityWriteQueue, type InFlightWrites } from "./in-flight-writes";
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

// Provider của chế độ configured: 4 query GET (`workspaceQueryOptions`) → `WorkspaceState`, thao tác ghi gửi
// request do `modules/workspace/services/workspace-sync` dựng rồi invalidate khoá bị ảnh hưởng
// (`workspaceKeysToInvalidate`).

export interface WorkspaceLoadError {
  message: string;
  /** Tải lại các query đang lỗi. */
  retry: () => void;
}

interface ApiWorkspaceProviderProps {
  children: ReactNode;
  /** Khung chờ khi đang tải lần đầu, và khi phiên hết hạn (trong lúc chuyển về `/login`). */
  fallback: ReactNode;
  /** Khối lỗi khi một GET thất bại (≠ 401) và chưa có dữ liệu. */
  renderError: (error: WorkspaceLoadError) => ReactNode;
  /**
   * Thao tác ghi bị API từ chối (≠ 401): AppShell truyền `notify`. Hai callback này nên ổn định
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

/** Ghi quá hạn: server có thể commit sau lượt tải lại đầu → tải lại thêm một lần sau khoảng này. */
export const WORKSPACE_WRITE_RECHECK_DELAY_MS = 10_000;

type Entity = { id: string };

interface RunOptions {
  /** Lạc quan: huỷ refetch đang chạy của `key` rồi sửa cache bằng `update` ngay lúc gọi. */
  optimistic?: { key: QueryKey; update: (list: Entity[]) => Entity[] };
  /** Thao tác tạo: thêm bản ghi server trả về vào danh sách `key` (khi invalidate đang bị hoãn). */
  appendTo?: QueryKey;
  /** Xoá thành công thì bỏ bản ghi `id` khỏi danh sách `key`. */
  removeFrom?: { key: QueryKey; id: string };
  /**
   * PATCH / DELETE một thực thể có sẵn: request gửi sau lần ghi trước của cùng khoá (`task:<id>` /
   * `project:<id>` / `space:<id>`). Thao tác tạo chưa có id nên không cần.
   */
  serialKey?: string;
}

/** Trạng thái ghi sống cùng provider (không mất khi `actions` dựng lại vì đổi callback). */
interface WriteState {
  writes: InFlightWrites;
  queue: EntityWriteQueue;
  rechecks: DelayedRuns;
}

/** Hàm dùng chung của các nhóm thao tác ghi configured. */
interface ApiWriter {
  client: QueryClient;
  rechecks: DelayedRuns;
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

/** Huỷ refetch đang chạy của `key` rồi áp bản lạc quan vào cache. */
async function applyOptimistic(client: QueryClient, { key, update }: NonNullable<RunOptions["optimistic"]>) {
  await client.cancelQueries({ queryKey: key });
  client.setQueryData<Entity[]>(key, (list) => (list ? update(list) : list));
}

/** Key (đã băm) được làm mới mà không chờ kết quả. */
const BACKGROUND_RELOADS: ReadonlySet<string> = new Set(
  [CALENDAR_TODAY_QUERY_KEY, CALENDAR_RANGE_QUERY_KEY, DRIVE_FILE_COUNTS_QUERY_KEY].map((key) => hashKey(key)),
);

/** Đang tải trang kế tiếp ("Tải thêm"). `fetchMeta` còn lại sau khi tải xong nên phải xem cả `fetchStatus`. */
function isLoadingMore(query: Query): boolean {
  return query.state.fetchStatus === "fetching" && Boolean(query.state.fetchMeta?.fetchMore);
}

/**
 * Huỷ GET đang bay trước, như `invalidateDriveFileLists` của module docs: nó có thể được gửi trước khi server
 * chuyển xong file.
 */
function reloadDriveFiles(client: QueryClient, rechecks: DelayedRuns): void {
  const queryKeys = driveFileListKeys();
  if (queryKeys.some((queryKey) => client.isFetching({ queryKey, predicate: isLoadingMore }) > 0)) {
    rechecks.schedule(() => reloadDriveFiles(client, rechecks), DRIVE_RELOAD_RETRY_MS);
  }
  for (const queryKey of queryKeys) {
    const filters = { queryKey, predicate: (query: Query) => !isLoadingMore(query) };
    void client.cancelQueries(filters).then(() => client.invalidateQueries(filters));
  }
}

function createApiWriter(client: QueryClient, callbacks: Callbacks, { writes, queue, rechecks }: WriteState): ApiWriter {
  const settle = (keys: QueryKey[]) =>
    Promise.all(
      writes.end(keys).map((queryKey) => {
        if (BACKGROUND_RELOADS.has(hashKey(queryKey))) {
          void client.cancelQueries({ queryKey }).then(() => client.invalidateQueries({ queryKey }));
          return undefined;
        }
        return client.invalidateQueries({ queryKey });
      }),
    );
  const recheck = (keys: QueryKey[]) => {
    writes.begin(keys);
    void settle(keys);
  };

  async function run<T>(kind: WorkspaceWriteKind, send: () => Promise<T>, options: RunOptions = {}) {
    const keys = workspaceKeysToInvalidate(kind);
    const { optimistic, appendTo, removeFrom, serialKey } = options;
    let timedOut = false;
    try {
      writes.begin(keys);
      const ready = optimistic ? applyOptimistic(client, optimistic) : Promise.resolve();
      // Lỗi của bước lạc quan được báo qua `await ready` bên dưới; `catch` này chỉ để không thành unhandled
      // rejection khi lần ghi còn xếp hàng sau lần ghi trước.
      ready.catch(() => undefined);
      const sendWhenReady = async () => {
        await ready;
        return send();
      };
      const data = await (serialKey ? queue.run(serialKey, sendWhenReady) : sendWhenReady());
      if (appendTo) client.setQueryData<Entity[]>(appendTo, (list) => upsert(list, data as Entity));
      if (removeFrom) {
        // Huỷ GET đang bay trước, nếu không nó đưa bản ghi vừa xoá trở lại; `settle` tải lại sau.
        await client.cancelQueries({ queryKey: removeFrom.key });
        client.setQueryData<Entity[]>(removeFrom.key, (list) => list?.filter((item) => item.id !== removeFrom.id));
      }
      return actionOk(data);
    } catch (error) {
      const message = workspaceErrorMessage(error);
      timedOut = isApiTimeoutError(error);
      if (isUnauthorized(error)) callbacks.onUnauthorized();
      else callbacks.onError(message);
      return actionFailure<T>(message, workspaceErrorDetails(error));
    } finally {
      await settle(keys);
      if (timedOut) rechecks.schedule(() => recheck(keys), WORKSPACE_WRITE_RECHECK_DELAY_MS);
    }
  }

  return { client, run, rechecks };
}

function apiSpaceActions({ client, run }: ApiWriter): Pick<WorkspaceActions, "createSpace" | "updateSpace" | "deleteSpace"> {
  return {
    async createSpace(input) {
      const request = createSpaceRequest(input);
      if (!request) return actionFailure(MSG.emptyName);
      return run("space-create", () => sendWorkspaceRequest(request, spaceReadSchema), { appendTo: W.spaces });
    },
    async updateSpace(id, changes) {
      const request = updateSpaceRequest(id, changes);
      if (!request) return unchanged<Space>(client, W.spaces, id, MSG.spaceNotFound);
      const body = request.body ?? {};
      return run("space", () => sendWorkspaceRequest(request, spaceReadSchema), {
        optimistic: { key: W.spaces, update: (spaces) => applySpaceChanges(spaces as Space[], id, body) },
        serialKey: `space:${id}`,
      });
    },
    async deleteSpace(id) {
      return run("space-delete", () => sendWorkspaceRequest(deleteSpaceRequest(id)), { serialKey: `space:${id}` });
    },
  };
}

function apiProjectActions({ client, run, rechecks }: ApiWriter): Pick<WorkspaceActions, "createProject" | "updateProject" | "deleteProject"> {
  return {
    async createProject(spaceId, name) {
      const request = createProjectRequest(spaceId, name);
      if (!request) return actionFailure(MSG.emptyName);
      return run("project-create", () => sendWorkspaceRequest(request, projectReadSchema), { appendTo: W.projects });
    },
    async updateProject(id, changes) {
      const request = updateProjectRequest(id, changes);
      if (!request) return unchanged<Project>(client, W.projects, id, MSG.projectNotFound);
      const body = request.body ?? {};
      return run("project", () => sendWorkspaceRequest(request, projectReadSchema), {
        optimistic: { key: W.projects, update: (projects) => applyEntityChanges(projects, id, body) },
        serialKey: `project:${id}`,
      });
    },
    async deleteProject(id) {
      const result = await run("project-delete", () => sendWorkspaceRequest(deleteProjectRequest(id)), { serialKey: `project:${id}` });
      if (result.ok || result.code === API_TIMEOUT_CODE) {
        DRIVE_MOVE_RELOAD_DELAYS_MS.forEach((delayMs) => rechecks.schedule(() => reloadDriveFiles(client, rechecks), delayMs));
      }
      return result;
    },
  };
}

type TaskActionNames = "createTask" | "updateTask" | "setTaskStatus" | "toggleTaskDone" | "deleteTask" | "setTaskCalendar";

function apiTaskActions({ client, run }: ApiWriter): Pick<WorkspaceActions, TaskActionNames> {
  /** PATCH công việc lạc quan: cache đổi theo đúng `body` sẽ gửi (trạng thái → `completedAt`). */
  function patchTask(id: string, request: WorkspaceRequest): Promise<WorkspaceActionResult<Task>> {
    const body = request.body ?? {};
    const nowIso = new Date().toISOString();
    const projects = client.getQueryData<Project[]>(W.projects) ?? [];
    const update = (tasks: Entity[]) => applyTaskChanges(tasks as Task[], id, body, nowIso, projects);
    return run("task", () => sendWorkspaceRequest(request, taskReadSchema), {
      optimistic: { key: W.tasks, update },
      serialKey: `task:${id}`,
    });
  }

  return {
    async createTask(input) {
      const request = createTaskRequest(input);
      if (!request) return actionFailure(MSG.emptyName);
      return run("task", () => sendWorkspaceRequest(request, taskReadSchema), { appendTo: W.tasks });
    },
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
    async deleteTask(id) {
      return run("task", () => sendWorkspaceRequest(deleteTaskRequest(id)), {
        removeFrom: { key: W.tasks, id },
        serialKey: `task:${id}`,
      });
    },
    // Không lạc quan: `addToCalendar` chỉ đổi khi server đã tạo / xoá sự kiện (lỗi 409 / 403 / 502 thì công
    // tắc giữ nguyên).
    async setTaskCalendar(id, enabled) {
      return run("task", () => sendWorkspaceRequest(setTaskCalendarRequest(id, enabled), taskReadSchema), {
        serialKey: `task:${id}`,
      });
    },
  };
}

/** Thao tác ghi configured; dựng lại khi `client` / callback đổi tham chiếu (`state` giữ nguyên). */
function createApiWorkspaceActions(client: QueryClient, callbacks: Callbacks, state: WriteState): WorkspaceActions {
  const writer = createApiWriter(client, callbacks, state);
  return {
    ...apiSpaceActions(writer),
    ...apiProjectActions(writer),
    ...apiTaskActions(writer),
    async createDemoFile() {
      return actionFailure(MSG.demoOnly);
    },
    readDescription: (owner, id) =>
      owner === "task" ? findIn<Task>(client, W.tasks, id)?.description : findIn<Project>(client, W.projects, id)?.description,
  };
}

/** Tải lại / đóng tab khi còn lần ghi chưa gửi xong thì lần đang xếp hàng mất im lặng → trình duyệt hỏi lại. */
function useUnloadGuard(writes: InFlightWrites) {
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (!writes.pending()) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [writes]);
}

export function ApiWorkspaceProvider({ children, fallback, renderError, onError, onUnauthorized }: ApiWorkspaceProviderProps) {
  const client = useQueryClient();

  const [writes] = useState<WriteState>(() => ({
    writes: createInFlightWrites(),
    queue: createEntityWriteQueue(),
    rechecks: createDelayedRuns(),
  }));

  const [spaces, projects, tasks, activities] = useQueries({
    queries: workspaceQueryOptions(() => !writes.writes.pending()),
  });
  const results = [spaces, projects, tasks, activities];
  const unauthorized = results.some((result) => isUnauthorized(result.error));
  const loadError = results.find((result) => result.isError && result.data === undefined);

  useEffect(() => {
    if (unauthorized) onUnauthorized();
  }, [unauthorized, onUnauthorized]);

  useEffect(() => writes.rechecks.activate(), [writes]);
  useUnloadGuard(writes.writes);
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
