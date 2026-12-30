import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import type { DriveFileItem, TaskFileItem, WorkspaceFile, WorkspaceState } from "@/shared/types";
import { useWorkspace } from "@/modules/workspace";
import { TaskDrawer } from "@/modules/tasks/components/drawer/task-drawer";
import type { RenderInShellOptions } from "@/test/render";

export const STORAGE_KEY = "workspace-next:v1";

export const SPACE = { id: "s1", name: "Marketing", description: "", color: "#2563eb", tint: "#dbeafe", icon: "briefcase", driveFolderId: null };
export const PROJECT = { id: "p1", spaceId: "s1", name: "Ra mắt", description: "", status: "ACTIVE", dueDate: null };
export const TASK = {
  id: "t1",
  spaceId: "s1",
  projectId: null,
  title: "Viết kế hoạch",
  description: "",
  status: "TODO",
  priority: "MEDIUM",
  dueDate: null as string | null,
  completedAt: null,
  addToCalendar: false,
  linkedFileIds: [] as string[],
  createdAt: "2026-11-27T08:00:00.000Z",
  updatedAt: "2026-11-27T08:00:00.000Z",
};
export const FILE: WorkspaceFile = {
  id: "f1",
  name: "Brief.docx",
  kind: "doc",
  spaceId: "s1",
  projectId: null,
  modifiedAt: "2026-11-27T08:00:00.000Z",
  url: null,
};

export const DEMO_STATE = {
  version: 1,
  spaces: [SPACE],
  projects: [PROJECT],
  tasks: [TASK],
  files: [FILE],
  activities: [],
} as WorkspaceState;

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export type Handler = (url: string, init: RequestInit) => Response | Promise<Response | undefined> | undefined;

export const TASK_FILES_URL = "/api/tasks/t1/files";
export const LINKED: TaskFileItem = {
  driveFileId: "drivefile_0001",
  name: "Kế hoạch quý",
  kind: "doc",
  url: "https://docs.google.com/document/d/drivefile_0001/edit",
  createdAt: "2026-12-01T09:00:00.000Z",
};
export const LINKED_NO_URL: TaskFileItem = { driveFileId: "drivefile_0002", name: "Bảng ngân sách", kind: "sheet", url: null, createdAt: LINKED.createdAt };

export function driveFile(id: string, name: string): DriveFileItem {
  return {
    id,
    name,
    kind: "doc",
    url: `https://docs.google.com/document/d/${id}/edit`,
    modifiedAt: "2026-12-01T09:00:00.000Z",
    spaceId: "s1",
    projectId: null,
    spaceName: "Marketing",
    projectName: null,
    shortcut: false,
  };
}

export interface FakeDb {
  tasks: (typeof TASK)[];
  /** `GET /api/tasks/t1/files`; `taskFilesStatus` khác 200 → trả lỗi thay cho danh sách. */
  taskFiles: TaskFileItem[];
  taskFilesStatus: 200 | 403;
  /** `GET /api/files?spaceId=s1`; `driveFilesStatus` khác 200 → trả lỗi. */
  driveFiles: DriveFileItem[];
  driveFilesStatus: 200 | 403;
}

export function readRoute(db: FakeDb, url: string): Response | undefined {
  if (url === "/api/spaces") return json({ data: [SPACE], error: null });
  if (url === "/api/projects") return json({ data: [PROJECT], error: null });
  if (url === "/api/tasks") return json({ data: db.tasks, error: null });
  if (url.startsWith("/api/activities")) return json({ data: [], error: null });
  if (url === TASK_FILES_URL) {
    if (db.taskFilesStatus !== 200) return json({ data: null, error: { message: "lỗi kỹ thuật", code: "forbidden" } }, db.taskFilesStatus);
    return json({ data: { files: db.taskFiles }, error: null });
  }
  if (url.startsWith("/api/files?")) {
    if (db.driveFilesStatus !== 200) return json({ data: null, error: { message: "lỗi kỹ thuật" } }, db.driveFilesStatus);
    return json({ data: { files: db.driveFiles }, error: null });
  }
  return undefined;
}

export function taskFileWriteRoute(db: FakeDb, url: string, init: RequestInit): Response | undefined {
  if (url === TASK_FILES_URL && init.method === "POST") {
    const { driveFileId } = JSON.parse(String(init.body)) as { driveFileId: string };
    const source = db.driveFiles.find((f) => f.id === driveFileId);
    const file: TaskFileItem = { driveFileId, name: source?.name ?? driveFileId, kind: "doc", url: source?.url ?? null, createdAt: LINKED.createdAt };
    db.taskFiles = [file, ...db.taskFiles];
    db.tasks = db.tasks.map((t) => ({ ...t, linkedFileIds: [...t.linkedFileIds, driveFileId] }));
    return json({ data: { file }, error: null }, 201);
  }
  if (url.startsWith(`${TASK_FILES_URL}/`) && init.method === "DELETE") {
    const id = decodeURIComponent(url.slice(TASK_FILES_URL.length + 1));
    db.taskFiles = db.taskFiles.filter((f) => f.driveFileId !== id);
    db.tasks = db.tasks.map((t) => ({ ...t, linkedFileIds: t.linkedFileIds.filter((x) => x !== id) }));
    return new Response(null, { status: 204 });
  }
  return undefined;
}

export function fakeServer(handler: Handler) {
  const db: FakeDb = { tasks: [{ ...TASK }], taskFiles: [], taskFilesStatus: 200, driveFiles: [], driveFilesStatus: 200 };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    const read = method === "GET" ? readRoute(db, url) : undefined;
    if (read) return read;
    const response = (await handler(url, init)) ?? taskFileWriteRoute(db, url, init);
    if (response) return response;
    throw new Error(`Không có route giả cho ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const bodies = (method: string, url: string) =>
    fetchMock.mock.calls
      .filter(([u, i]) => (i?.method ?? "GET") === method && String(u) === url)
      .map(([, i]) => JSON.parse(String(i?.body)) as unknown);
  const calls = (method: string, test: (url: string) => boolean) =>
    fetchMock.mock.calls.filter(([u, i]) => (i?.method ?? "GET") === method && test(String(u)));
  return { db, fetchMock, bodies, calls };
}

export function patchOk(db: FakeDb): Handler {
  return (url, init) => {
    if (url !== "/api/tasks/t1" || init.method !== "PATCH") return undefined;
    db.tasks = db.tasks.map((t) => ({ ...t, ...(JSON.parse(String(init.body)) as object) }));
    return json({ data: db.tasks[0], error: null });
  };
}

export function Drawer({ id }: { id: string }) {
  const { tasks } = useWorkspace();
  const task = tasks.find((t) => t.id === id);
  return task ? <TaskDrawer task={task} onClose={() => {}} /> : <p>không có công việc</p>;
}

/** Tài liệu nằm ở thẻ thứ hai của cột phải, thẻ mở sẵn là Hoạt động. */
export async function openFilesTab(): Promise<void> {
  await userEvent.click(await screen.findByRole("tab", { name: /Tài liệu/ }));
}

export const SWITCH_NAME = "Đẩy hạn chót lên Google Calendar";
export const CONFIGURED: RenderInShellOptions = { isDemo: false, workspace: "api", calendarEventsConnected: true };
