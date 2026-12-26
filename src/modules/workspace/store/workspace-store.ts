"use client";

import { useContext, useSyncExternalStore } from "react";
import { createSeedState } from "../services/seed";
import { toISODate } from "@/shared/utils/dates";
import { TASK_CALENDAR_ACTIVITY_MESSAGE } from "@/shared/utils/task-update-message";
import type { Task, WorkspaceState } from "@/shared/types/types";
import { workspaceStateSchema } from "@/shared/schemas/validation";
import {
  createFile,
  createProject,
  createSpace,
  createTask,
  deleteProject,
  deleteSpace,
  deleteTask,
  setTaskStatus,
  toggleTaskDone,
  updateProject,
  updateSpace,
  updateTask,
} from "../services/workspace-actions";
import {
  actionFailure,
  actionOk,
  DEMO_CAPABILITIES,
  DUPLICATE_STATUS,
  WORKSPACE_ACTION_MESSAGE as MSG,
  WorkspaceContext,
  type WorkspaceActionResult,
  type WorkspaceActions,
  type WorkspaceCapabilities,
} from "./workspace-context";

// Store phía client cho chế độ demo: giữ state trong bộ nhớ và lưu vào localStorage.
// Từ T029, màn hình đọc qua `useWorkspace()` / ghi qua `useWorkspaceActions()`: có provider
// (`DemoWorkspaceProvider` / `ApiWorkspaceProvider`) thì đọc context, chưa có thì rơi về store này.
// `updateWorkspace(recipe)` chỉ còn dùng cho thao tác demo (`demoWorkspaceActions`) và test.
//
// Fallback khi không có provider (đọc / ghi thẳng store này) **chỉ dành cho test và chế độ demo**.
// Ở configured, mọi màn hình phải nằm trong `ApiWorkspaceProvider` (AppShell): component đặt ngoài
// provider sẽ im lặng hiện dữ liệu mẫu từ localStorage thay vì dữ liệu server (R12).

const STORAGE_KEY = "workspace-next:v1";

let state: WorkspaceState | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Đọc từ localStorage. Dữ liệu không hợp lệ được sao lưu sang key khác trước khi dùng dữ liệu mẫu. */
function load(): WorkspaceState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = workspaceStateSchema.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
      window.localStorage.setItem(`${STORAGE_KEY}:backup-${Date.now()}`, raw);
    }
  } catch {
    // localStorage bị chặn hoặc JSON hỏng: dùng dữ liệu mẫu.
  }
  return createSeedState(new Date());
}

function persist(next: WorkspaceState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Không lưu được (chế độ ẩn danh, hết dung lượng): vẫn chạy trong bộ nhớ.
  }
}

function getSnapshot(): WorkspaceState {
  if (!state) state = load();
  return state;
}

function getServerSnapshot(): null {
  return null;
}

/** Tab khác ghi dữ liệu thì nạp lại, tránh hai tab ghi đè lên nhau. */
function onStorage(event: StorageEvent) {
  if (event.key !== STORAGE_KEY || !event.newValue) return;
  try {
    const parsed = workspaceStateSchema.safeParse(JSON.parse(event.newValue));
    if (!parsed.success) return;
    state = parsed.data;
    emit();
  } catch {
    // Bỏ qua dữ liệu hỏng từ tab khác.
  }
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export function updateWorkspace(recipe: (current: WorkspaceState) => WorkspaceState) {
  const next = recipe(getSnapshot());
  if (next === state) return;
  state = next;
  persist(next);
  emit();
}

/** null khi đang render phía server / hydrate; sau đó là state thật. */
export function useWorkspaceState(): WorkspaceState | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

const subscribeNothing = () => () => {};
const getNull = (): null => null;

/**
 * Store toàn cục chỉ khi `enabled`; tắt thì không đăng ký, không đọc localStorage (configured có
 * provider API thì không được nạp dữ liệu mẫu vào bộ nhớ).
 */
function useGlobalWorkspaceState(enabled: boolean): WorkspaceState | null {
  return useSyncExternalStore(enabled ? subscribe : subscribeNothing, enabled ? getSnapshot : getNull, getServerSnapshot);
}

/** State workspace: từ provider nếu có, không thì từ store demo toàn cục. Dùng sau khi dữ liệu đã sẵn sàng. */
export function useWorkspace(): WorkspaceState {
  const context = useContext(WorkspaceContext);
  const global = useGlobalWorkspaceState(context === null);
  const current = context ? context.state : global;
  if (!current) throw new Error("useWorkspace phải được dùng bên trong AppShell sau khi dữ liệu sẵn sàng");
  return current;
}

/** Thao tác ghi của provider đang mount; chưa có provider thì là thao tác demo trên store toàn cục. */
export function useWorkspaceActions(): WorkspaceActions {
  return useContext(WorkspaceContext)?.actions ?? demoWorkspaceActions;
}

/** Phần giao diện bật / tắt theo chế độ; chưa có provider thì như demo. */
export function useWorkspaceCapabilities(): WorkspaceCapabilities {
  return useContext(WorkspaceContext)?.capabilities ?? DEMO_CAPABILITIES;
}

// ---------- Thao tác ghi ở chế độ demo: recipe của modules/workspace/services/workspace-actions chạy trên store ----------

const ok = actionOk;
const fail = actionFailure;

/** Chạy recipe qua `updateWorkspace` và trả state trước / sau để tìm bản ghi bị đổi. */
function applyDemo(recipe: (current: WorkspaceState) => WorkspaceState): { before: WorkspaceState; after: WorkspaceState } {
  let before = getSnapshot();
  let after = before;
  updateWorkspace((current) => {
    before = current;
    after = recipe(current);
    return after;
  });
  return { before, after };
}

/** Bản ghi mới: các hàm create* thêm vào **cuối** mảng; mảng không dài ra = không tạo gì. */
function appended<T>(before: readonly T[], after: readonly T[]): T | undefined {
  return after.length > before.length ? after[after.length - 1] : undefined;
}

function demoTaskResult(id: string, recipe: (current: WorkspaceState) => WorkspaceState): WorkspaceActionResult<Task> {
  const task = applyDemo(recipe).after.tasks.find((t) => t.id === id);
  return task ? ok(task) : fail(MSG.taskNotFound);
}

const duplicateProject = <T>() => fail<T>(MSG.duplicateProject, { status: DUPLICATE_STATUS });

const demoSpaceActions: Pick<WorkspaceActions, "createSpace" | "updateSpace" | "deleteSpace"> = {
  async createSpace(input) {
    if (!input.name.trim()) return fail(MSG.emptyName);
    const { before, after } = applyDemo((s) => createSpace(s, input));
    const space = appended(before.spaces, after.spaces);
    return space ? ok(space) : fail(MSG.emptyName);
  },
  async updateSpace(id, changes) {
    const space = applyDemo((s) => updateSpace(s, id, changes)).after.spaces.find((s) => s.id === id);
    return space ? ok(space) : fail(MSG.spaceNotFound);
  },
  async deleteSpace(id) {
    applyDemo((s) => deleteSpace(s, id));
    return ok(undefined);
  },
};

const demoProjectActions: Pick<WorkspaceActions, "createProject" | "updateProject" | "deleteProject"> = {
  async createProject(spaceId, name) {
    if (!name.trim()) return fail(MSG.emptyName);
    const { before, after } = applyDemo((s) => createProject(s, spaceId, name, new Date()));
    const project = appended(before.projects, after.projects);
    return project ? ok(project) : duplicateProject();
  },
  async updateProject(id, changes) {
    const { before, after } = applyDemo((s) => updateProject(s, id, changes));
    const project = after.projects.find((p) => p.id === id);
    if (!project) return fail(MSG.projectNotFound);
    // `updateProject` trả lại đúng state cũ khi tên mới trùng dự án khác cùng không gian.
    return after === before ? duplicateProject() : ok(project);
  },
  async deleteProject(id) {
    applyDemo((s) => deleteProject(s, id));
    return ok(undefined);
  },
};

type DemoTaskActionNames = "createTask" | "updateTask" | "setTaskStatus" | "toggleTaskDone" | "deleteTask" | "setTaskCalendar" | "createDemoFile";

const demoTaskAndFileActions: Pick<WorkspaceActions, DemoTaskActionNames> = {
  async createTask(input) {
    if (!input.title.trim()) return fail(MSG.emptyName);
    const { before, after } = applyDemo((s) => createTask(s, input, new Date()));
    const task = appended(before.tasks, after.tasks);
    return task ? ok(task) : fail(MSG.emptyName);
  },
  async updateTask(id, changes, message) {
    return demoTaskResult(id, (s) => updateTask(s, id, changes, message, new Date()));
  },
  async setTaskStatus(id, status) {
    return demoTaskResult(id, (s) => setTaskStatus(s, id, status, new Date()));
  },
  async toggleTaskDone(id) {
    return demoTaskResult(id, (s) => toggleTaskDone(s, id, new Date()));
  },
  async deleteTask(id) {
    applyDemo((s) => deleteTask(s, id));
    return ok(undefined);
  },
  // Demo không gọi Google: chỉ lưu cờ, không đòi hạn chót (khoá "chưa có hạn chót" chỉ ở configured).
  async setTaskCalendar(id, enabled) {
    const message = enabled ? TASK_CALENDAR_ACTIVITY_MESSAGE.enabled : TASK_CALENDAR_ACTIVITY_MESSAGE.disabled;
    return demoTaskResult(id, (s) => updateTask(s, id, { addToCalendar: enabled }, message, new Date()));
  },
  async createDemoFile(input) {
    if (!input.name.trim()) return fail(MSG.emptyName);
    const { before, after } = applyDemo((s) => createFile(s, input, new Date()));
    const file = appended(before.files, after.files);
    return file ? ok(file) : fail(MSG.emptyName);
  },
};

/**
 * Thao tác của chế độ demo, ràng vào store toàn cục (một object cố định → tham chiếu ổn định).
 * `new Date()` lấy ở lúc gọi, như các chỗ gọi `updateWorkspace` trước T029. Tên dự án trùng trả
 * `status: 409` như API.
 */
export const demoWorkspaceActions: WorkspaceActions = { ...demoSpaceActions, ...demoProjectActions, ...demoTaskAndFileActions };

// ---------- "Bây giờ" của phiên: cố định để render ổn định, tự cập nhật lúc nửa đêm ----------

let sessionNow: Date | null = null;
const clockListeners = new Set<() => void>();
let midnightTimer: ReturnType<typeof setTimeout> | undefined;

function msUntilNextMidnight(from: Date): number {
  const next = new Date(from);
  next.setHours(24, 0, 1, 0);
  return next.getTime() - from.getTime();
}

function scheduleMidnight() {
  clearTimeout(midnightTimer);
  midnightTimer = setTimeout(refreshClock, msUntilNextMidnight(new Date()));
}

function refreshClock() {
  sessionNow = new Date();
  clockListeners.forEach((listener) => listener());
  scheduleMidnight();
}

/** Máy ngủ qua đêm thì hẹn giờ nửa đêm có thể nổ trễ: quay lại tab mà đã sang ngày khác thì cập nhật ngay (T132). */
function refreshClockIfNewDay() {
  if (document.visibilityState !== "visible" || !sessionNow) return;
  if (toISODate(sessionNow) !== toISODate(new Date())) refreshClock();
}

function subscribeClock(listener: () => void) {
  if (clockListeners.size === 0) {
    scheduleMidnight();
    document.addEventListener("visibilitychange", refreshClockIfNewDay);
  }
  clockListeners.add(listener);
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size > 0) return;
    clearTimeout(midnightTimer);
    document.removeEventListener("visibilitychange", refreshClockIfNewDay);
  };
}

function getSessionNow(): Date {
  if (!sessionNow) sessionNow = new Date();
  return sessionNow;
}

/** null phía server; ở trình duyệt là thời điểm mở app (làm mới sau mỗi nửa đêm). */
export function useSessionStart(): Date | null {
  return useSyncExternalStore(subscribeClock, getSessionNow, getServerSnapshot);
}
