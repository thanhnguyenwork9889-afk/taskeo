import { tintForColor } from "@/shared/constants/labels";
import { completedAtFor } from "@/shared/utils/task-completion";
import type { Activity, Project, Space, Task, TaskStatus, WorkspaceState } from "@/shared/types/types";
import type { NewSpaceInput, NewTaskInput, ProjectChanges, SpaceChanges, TaskChanges } from "./workspace-actions";

// Hàm thuần nối `WorkspaceState` với API ở chế độ configured (T029): ghép state từ 4 danh sách GET,
// chọn nguồn dữ liệu theo người xem, dựng request cho từng thao tác ghi, cập nhật lạc quan (`apply*Changes`, `applyTaskStatus`).
// Không fetch, không React: lớp `store/` gọi các hàm này rồi tự gửi request.
//
// Quy ước của các hàm dựng request: chỉ gửi đúng các trường mà schema input của API nhận
// (`create*/update*InputSchema` ở `shared/schemas/validation.ts`, đều `.strict()`), bỏ khoá `undefined`,
// trim tên / tiêu đề. Trả `null` khi không có gì để gửi (tên trống, PATCH rỗng) — khớp hàm demo
// tương ứng ở `workspace-actions.ts` vốn trả lại state cũ trong các trường hợp đó.

/** Nguồn dữ liệu của workspace: localStorage (demo), API (configured) hay chưa đăng nhập. */
export type WorkspaceSource = "demo" | "api" | "signed-out";

/** Phần của `ViewerInfo` (`shared/components/layout/ui-context.tsx`) cần để chọn nguồn; `null` = chưa có phiên. */
export interface WorkspaceViewer {
  isDemo: boolean;
}

export type WorkspaceRequestMethod = "POST" | "PATCH" | "PUT" | "DELETE";

export interface WorkspaceRequest {
  method: WorkspaceRequestMethod;
  url: string;
  /** Body JSON; không có với DELETE và PUT lịch công việc. */
  body?: Record<string, unknown>;
}

const SPACES_PATH = "/api/spaces";
const PROJECTS_PATH = "/api/projects";
const TASKS_PATH = "/api/tasks";

const SPACE_PATCH_KEYS = ["description", "color", "icon"] as const;
const PROJECT_PATCH_KEYS = ["description", "status", "dueDate"] as const;
// `updateTaskInputSchema` không nhận `addToCalendar` / `linkedFileIds` (docs 06): bật / tắt lịch đi qua
// route riêng `PUT` / `DELETE /api/tasks/[id]/calendar` (`setTaskCalendarRequest`), file liên kết chưa có API.
const TASK_PATCH_KEYS = ["description", "status", "priority", "dueDate", "projectId"] as const;
const TASK_CREATE_KEYS = ["spaceId", "projectId", "status", "priority", "dueDate"] as const;

export function assembleWorkspaceState(
  spaces: readonly Space[],
  projects: readonly Project[],
  tasks: readonly Task[],
  activities: readonly Activity[],
): WorkspaceState {
  // File Drive ở configured đi qua các hook riêng (`use-drive-files`), không nằm trong state.
  return { version: 1, spaces: [...spaces], projects: [...projects], tasks: [...tasks], files: [], activities: [...activities] };
}

export function workspaceSourceFor(viewer: WorkspaceViewer | null): WorkspaceSource {
  if (viewer === null) return "signed-out";
  return viewer.isDemo ? "demo" : "api";
}

/** Chép các khoá trong `keys` có giá trị khác `undefined` (giữ `null`); bỏ mọi khoá khác. */
function pickDefined<T extends object>(source: T, keys: readonly (keyof T)[]): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const key of keys) {
    if (source[key] !== undefined) body[key as string] = source[key];
  }
  return body;
}

/** Thêm tên đã trim vào body nếu không trống (tên trống = không đổi tên, như hàm demo). */
function withName(body: Record<string, unknown>, key: string, value: string | undefined): Record<string, unknown> {
  const trimmed = value?.trim();
  return trimmed ? { [key]: trimmed, ...body } : body;
}

function patchOrNull(url: string, body: Record<string, unknown>): WorkspaceRequest | null {
  return Object.keys(body).length > 0 ? { method: "PATCH", url, body } : null;
}

const spaceUrl = (id: string) => `${SPACES_PATH}/${encodeURIComponent(id)}`;
const projectUrl = (id: string) => `${PROJECTS_PATH}/${encodeURIComponent(id)}`;
const taskUrl = (id: string) => `${TASKS_PATH}/${encodeURIComponent(id)}`;

export function createSpaceRequest(input: NewSpaceInput): WorkspaceRequest | null {
  const name = input.name.trim();
  if (!name) return null;
  return { method: "POST", url: SPACES_PATH, body: { name, ...pickDefined(input, SPACE_PATCH_KEYS) } };
}

export function updateSpaceRequest(id: string, changes: SpaceChanges): WorkspaceRequest | null {
  return patchOrNull(spaceUrl(id), withName(pickDefined(changes, SPACE_PATCH_KEYS), "name", changes.name));
}

export function deleteSpaceRequest(id: string): WorkspaceRequest {
  return { method: "DELETE", url: spaceUrl(id) };
}

export function createProjectRequest(spaceId: string, name: string): WorkspaceRequest | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  return { method: "POST", url: `${spaceUrl(spaceId)}/projects`, body: { name: trimmed } };
}

export function updateProjectRequest(id: string, changes: ProjectChanges): WorkspaceRequest | null {
  return patchOrNull(projectUrl(id), withName(pickDefined(changes, PROJECT_PATCH_KEYS), "name", changes.name));
}

export function deleteProjectRequest(id: string): WorkspaceRequest {
  return { method: "DELETE", url: projectUrl(id) };
}

export function createTaskRequest(input: NewTaskInput): WorkspaceRequest | null {
  const title = input.title.trim();
  if (!title) return null;
  return { method: "POST", url: TASKS_PATH, body: { title, ...pickDefined(input, TASK_CREATE_KEYS) } };
}

/** PATCH công việc: bỏ `addToCalendar`, `linkedFileIds` và mọi khoá API không nhận. */
export function updateTaskRequest(id: string, changes: TaskChanges): WorkspaceRequest | null {
  return patchOrNull(taskUrl(id), withName(pickDefined(changes, TASK_PATCH_KEYS), "title", changes.title));
}

export function deleteTaskRequest(id: string): WorkspaceRequest {
  return { method: "DELETE", url: taskUrl(id) };
}

export function setTaskStatusRequest(id: string, status: TaskStatus): WorkspaceRequest {
  return { method: "PATCH", url: taskUrl(id), body: { status } };
}

/** Bật (`PUT`) / tắt (`DELETE`) sự kiện lịch của công việc; không có body, server trả `Task`. */
export function setTaskCalendarRequest(id: string, enabled: boolean): WorkspaceRequest {
  return { method: enabled ? "PUT" : "DELETE", url: `${taskUrl(id)}/calendar` };
}

/**
 * Thay đổi lạc quan: chỉ các khoá **có trong** `changes` (khác `undefined`, giữ `null`) được gộp vào
 * bản ghi `id`. Truyền đúng `request.body` đã gửi (đã lọc / trim bởi hàm dựng request) để màn hình
 * hiện đúng cái server sẽ nhận. Khoá `id` bị bỏ qua. Không thấy `id` → mảng sao chép, không đổi gì.
 */
export function applyEntityChanges<T extends { id: string }>(
  list: readonly T[],
  id: string,
  changes: Readonly<Record<string, unknown>>,
): T[] {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(changes)) {
    if (key !== "id" && value !== undefined) patch[key] = value;
  }
  return list.map((item) => (item.id === id ? { ...item, ...patch } : item));
}

/** Như `applyEntityChanges`; đổi `color` thì tính lại `tint` (như `updateSpace` của demo). */
export function applySpaceChanges(spaces: readonly Space[], id: string, changes: Readonly<Record<string, unknown>>): Space[] {
  const color = changes.color;
  const withTint = typeof color === "string" ? { ...changes, tint: tintForColor(color) } : changes;
  return applyEntityChanges(spaces, id, withTint);
}

/**
 * Như `applyEntityChanges` cho công việc, thêm: `completedAt` theo `completedAtFor` khi có `status`,
 * `updatedAt` = `nowIso`, gắn vào dự án thì `spaceId` theo dự án (server ép task về space của
 * project) nếu dự án có trong `projects`, và bỏ hạn chót (`dueDate: null`) thì `addToCalendar = false`
 * (server xoá sự kiện lịch cùng lúc, T030).
 */
export function applyTaskChanges(
  tasks: readonly Task[],
  id: string,
  changes: Readonly<Record<string, unknown>>,
  nowIso: string,
  projects: readonly Pick<Project, "id" | "spaceId">[] = [],
): Task[] {
  return tasks.map((task) => {
    if (task.id !== id) return task;
    const [merged] = applyEntityChanges([task], id, changes);
    const status = typeof changes.status === "string" ? (changes.status as TaskStatus) : undefined;
    const projectId = typeof changes.projectId === "string" ? changes.projectId : undefined;
    const spaceId = projects.find((project) => project.id === projectId)?.spaceId ?? merged.spaceId;
    const completedAt = completedAtFor(task.status, task.completedAt, status, nowIso);
    const addToCalendar = changes.dueDate === null ? false : merged.addToCalendar;
    return { ...merged, spaceId, completedAt, addToCalendar, updatedAt: nowIso };
  });
}

/** Đổi trạng thái một công việc (bản lạc quan): `completedAt` theo `completedAtFor`, `updatedAt` = `nowIso`. */
export function applyTaskStatus(tasks: readonly Task[], id: string, status: TaskStatus, nowIso: string): Task[] {
  return applyTaskChanges(tasks, id, { status }, nowIso);
}

/** Trạng thái sau khi tick: DONE → TODO, còn lại → DONE (như `toggleTaskDone`). */
export function nextToggleStatus(task: Pick<Task, "status">): TaskStatus {
  return task.status === "DONE" ? "TODO" : "DONE";
}
