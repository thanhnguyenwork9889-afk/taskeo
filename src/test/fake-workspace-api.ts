import { vi } from "vitest";

// Đường lỗi chỉ dùng 4xx (docs/07 "Hai tầng test").

export const API_SPACE = {
  id: "s1",
  name: "Marketing",
  description: "Nhóm marketing",
  color: "#2563eb",
  tint: "#dbeafe",
  icon: "briefcase",
  driveFolderId: null,
};

export const API_PROJECT = { id: "p1", spaceId: "s1", name: "Ra mắt", description: "", status: "ACTIVE", dueDate: null };

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export function apiError(message: string, status: number): Response {
  return json({ data: null, error: { message, code: "error" } }, status);
}

export interface FakeDb {
  spaces: unknown[];
  projects: unknown[];
  tasks: unknown[];
  activities: unknown[];
}

type Handler = (url: string, init: RequestInit, db: FakeDb) => Response | Promise<Response> | undefined;

export function fakeWorkspaceApi(handler: Handler = () => undefined) {
  const db: FakeDb = { spaces: [API_SPACE], projects: [API_PROJECT], tasks: [], activities: [] };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    if (method === "GET") {
      if (url === "/api/spaces") return json({ data: db.spaces, error: null });
      if (url === "/api/projects") return json({ data: db.projects, error: null });
      if (url === "/api/tasks") return json({ data: db.tasks, error: null });
      if (url.startsWith("/api/activities")) return json({ data: db.activities, error: null });
    }
    const response = await handler(url, init, db);
    if (response) return response;
    throw new Error(`Không có route giả cho ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const calls = (method: string, url: string) =>
    fetchMock.mock.calls
      .filter(([u, i]) => (i?.method ?? "GET") === method && String(u) === url)
      .map(([, i]) => (typeof i?.body === "string" ? (JSON.parse(i.body) as unknown) : undefined));
  return { db, fetchMock, calls };
}
