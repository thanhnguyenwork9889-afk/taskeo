import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { WorkspaceState } from "@/domain/types";
import { ApiWorkspaceProvider } from "./workspace-api-provider";
import type { WorkspaceActions, WorkspaceCapabilities } from "./workspace-context";
import { DemoWorkspaceProvider } from "./demo-workspace-provider";
import { useWorkspace, useWorkspaceActions, useWorkspaceCapabilities } from "./workspace-store";

// Hook test của lớp workspace (T029 · P4). Tên `.hook.test.tsx` để không trùng tên gốc với một
// `.test.ts` sau này (bẫy thứ tự ưu tiên đuôi file, docs/07 "Hai tầng test").
//
// Store demo là state **cấp module**: nạp localStorage một lần ở lần đọc đầu tiên rồi giữ trong
// bộ nhớ suốt file. Vì vậy localStorage được gieo ở `beforeAll`, trước bất kỳ render nào; các ca
// API không bao giờ chạm store demo (fallback của `useWorkspace` tắt khi có provider).
// Đường lỗi chỉ dùng 401 / 403 / 409: query đặt `retry: shouldRetryApiQuery` ở từng query nên
// 5xx sẽ bị thử lại và test chập chờn.

const STORAGE_KEY = "workspace-next:v1";

const DEMO_STATE: WorkspaceState = {
  version: 1,
  spaces: [
    {
      id: "s-demo",
      name: "Không gian demo",
      description: "",
      color: "#2563eb",
      tint: "#dbeafe",
      icon: "briefcase",
      driveFolderId: null,
    },
  ],
  projects: [],
  tasks: [],
  files: [],
  activities: [],
};

const SPACE = {
  id: "s1",
  name: "Marketing",
  description: "Nhóm marketing",
  color: "#2563eb",
  tint: "#dbeafe",
  icon: "briefcase",
  driveFolderId: null,
};
const PROJECT = { id: "p1", spaceId: "s1", name: "Ra mắt", description: "", status: "ACTIVE", dueDate: null };
const TASK = {
  id: "t1",
  spaceId: "s1",
  projectId: null,
  title: "Viết kế hoạch",
  description: "",
  status: "TODO",
  priority: "MEDIUM",
  dueDate: null,
  completedAt: null,
  addToCalendar: false,
  linkedFileIds: [],
  createdAt: "2026-11-27T08:00:00.000Z",
  updatedAt: "2026-11-27T08:00:00.000Z",
};
const ACTIVITY = { id: "a1", type: "task_created", entityId: "t1", message: "Tạo công việc", createdAt: "2026-11-27T08:00:00.000Z" };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

type Handler = (url: string, init: RequestInit) => Response | Promise<Response> | undefined;

/** Server giả: 4 route GET đọc từ `db` (đổi được giữa chừng); `handler` xử lý request ghi. */
function fakeServer(handler: Handler = () => undefined) {
  const db = {
    spaces: [SPACE] as unknown[],
    projects: [PROJECT] as unknown[],
    tasks: [TASK] as unknown[],
    activities: [ACTIVITY] as unknown[],
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    if (method === "GET") {
      if (url === "/api/spaces") return json({ data: db.spaces, error: null });
      if (url === "/api/projects") return json({ data: db.projects, error: null });
      if (url === "/api/tasks") return json({ data: db.tasks, error: null });
      if (url.startsWith("/api/activities")) return json({ data: db.activities, error: null });
    }
    const response = await handler(url, init);
    if (response) return response;
    throw new Error(`Không có route giả cho ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const calls = (method: string, url: string) =>
    fetchMock.mock.calls.filter(([u, i]) => (i?.method ?? "GET") === method && String(u) === url);
  return { db, fetchMock, calls };
}

function createClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
}

interface Captured {
  actions: WorkspaceActions | null;
  capabilities: WorkspaceCapabilities | null;
}

/** Hiện state ra DOM và giữ lại actions để test gọi (qua effect: lint cấm sửa prop lúc render). */
function Probe({ captured }: { captured: Captured }) {
  const state = useWorkspace();
  const actions = useWorkspaceActions();
  const capabilities = useWorkspaceCapabilities();
  useEffect(() => {
    capture(captured, actions, capabilities);
  }, [captured, actions, capabilities]);
  return (
    <ul>
      {state.spaces.map((space) => (
        <li key={space.id}>space:{space.name}</li>
      ))}
      {state.projects.map((project) => (
        <li key={project.id}>project:{project.name}</li>
      ))}
      {state.tasks.map((task) => (
        <li key={task.id}>
          task:{task.title}:{task.status}
        </li>
      ))}
    </ul>
  );
}

function capture(target: Captured, actions: WorkspaceActions, capabilities: WorkspaceCapabilities) {
  target.actions = actions;
  target.capabilities = capabilities;
}

function newCaptured(): Captured {
  return { actions: null, capabilities: null };
}

function actionsOf(captured: Captured): WorkspaceActions {
  if (!captured.actions) throw new Error("Probe chưa render");
  return captured.actions;
}

function renderApi(options: { handler?: Handler; getStatus?: number } = {}) {
  const server = fakeServer(options.handler);
  const captured = newCaptured();
  const onError = vi.fn<(message: string) => void>();
  const onUnauthorized = vi.fn<() => void>();
  const renderError = vi.fn(({ message, retry }: { message: string; retry: () => void }) => (
    <div>
      <p>lỗi:{message}</p>
      <button type="button" onClick={retry}>
        Thử lại
      </button>
    </div>
  ));
  const client = createClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const result = render(
    <ApiWorkspaceProvider
      fallback={<p>Đang tải workspace</p>}
      renderError={renderError}
      onError={onError}
      onUnauthorized={onUnauthorized}
    >
      <Probe captured={captured} />
    </ApiWorkspaceProvider>,
    { wrapper },
  );
  return { ...result, ...server, captured, onError, onUnauthorized, renderError, client };
}

beforeAll(() => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEMO_STATE));
});

describe("DemoWorkspaceProvider", () => {
  it("đọc state từ localStorage, createTask ghi localStorage, trả công việc vừa tạo, không fetch", async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchSpy);
    const captured = newCaptured();
    render(
      <DemoWorkspaceProvider fallback={<p>Đang tải demo</p>}>
        <Probe captured={captured} />
      </DemoWorkspaceProvider>,
    );

    expect(await screen.findByText("space:Không gian demo")).toBeInTheDocument();
    expect(captured.capabilities).toEqual({ taskCalendar: true, taskFileLinks: true, demoFiles: true });

    let result: Awaited<ReturnType<WorkspaceActions["createTask"]>> | undefined;
    await act(async () => {
      result = await actionsOf(captured).createTask({ title: "  Việc demo  ", spaceId: "s-demo" });
    });

    expect(result?.ok).toBe(true);
    if (!result?.ok) throw new Error("createTask phải thành công");
    expect(result.data).toMatchObject({ title: "Việc demo", spaceId: "s-demo", status: "TODO" });
    expect(result.data.id).toMatch(/^task-/);
    expect(screen.getByText("task:Việc demo:TODO")).toBeInTheDocument();

    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as WorkspaceState;
    expect(stored.tasks.map((task) => task.id)).toContain(result.data.id);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("createDemoFile chạy được ở demo; tên trống → ok:false, không đổi state", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>());
    const captured = newCaptured();
    render(
      <DemoWorkspaceProvider fallback={<p>Đang tải demo</p>}>
        <Probe captured={captured} />
      </DemoWorkspaceProvider>,
    );
    await screen.findByText("space:Không gian demo");
    const file = await actionsOf(captured).createDemoFile({ name: "Kế hoạch", kind: "doc", spaceId: "s-demo", projectId: null });
    expect(file).toMatchObject({ ok: true, data: { name: "Kế hoạch", spaceId: "s-demo" } });
    const empty = await actionsOf(captured).createSpace({ name: "   " });
    expect(empty.ok).toBe(false);
  });
});

describe("ApiWorkspaceProvider: tải", () => {
  it("đang tải hiện fallback, rồi gọi đủ 4 GET và hiện state ghép", async () => {
    const { calls, captured, renderError } = renderApi();
    expect(screen.getByText("Đang tải workspace")).toBeInTheDocument();

    expect(await screen.findByText("space:Marketing")).toBeInTheDocument();
    expect(screen.getByText("project:Ra mắt")).toBeInTheDocument();
    expect(screen.getByText("task:Viết kế hoạch:TODO")).toBeInTheDocument();
    expect(screen.queryByText("Đang tải workspace")).not.toBeInTheDocument();

    expect(calls("GET", "/api/spaces")).toHaveLength(1);
    expect(calls("GET", "/api/projects")).toHaveLength(1);
    expect(calls("GET", "/api/tasks")).toHaveLength(1);
    expect(calls("GET", "/api/activities?limit=200")).toHaveLength(1);
    expect(renderError).not.toHaveBeenCalled();
    expect(captured.capabilities).toEqual({ taskCalendar: false, taskFileLinks: false, demoFiles: false });
  });

  it("GET 401 → gọi onUnauthorized, hiện fallback, không hiện khối lỗi", async () => {
    const server = fakeServer();
    server.fetchMock.mockImplementation(async (input) =>
      String(input) === "/api/spaces" ? json({ data: null, error: { message: "Chưa đăng nhập" } }, 401) : json({ data: [] }),
    );
    const onUnauthorized = vi.fn<() => void>();
    const renderError = vi.fn(() => <p>lỗi</p>);
    render(
      <QueryClientProvider client={createClient()}>
        <ApiWorkspaceProvider fallback={<p>Đang tải workspace</p>} renderError={renderError} onError={vi.fn()} onUnauthorized={onUnauthorized}>
          <p>nội dung</p>
        </ApiWorkspaceProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(onUnauthorized).toHaveBeenCalled());
    expect(screen.getByText("Đang tải workspace")).toBeInTheDocument();
    expect(renderError).not.toHaveBeenCalled();
    expect(screen.queryByText("nội dung")).not.toBeInTheDocument();
  });

  it("GET 403 → renderError với thông điệp API; retry tải lại query lỗi", async () => {
    const server = fakeServer();
    let failSpaces = true;
    const base = server.fetchMock.getMockImplementation();
    server.fetchMock.mockImplementation(async (input, init) => {
      if (String(input) === "/api/spaces" && failSpaces) return json({ data: null, error: { message: "Không có quyền" } }, 403);
      if (!base) throw new Error("thiếu route giả");
      return base(input, init);
    });
    const onUnauthorized = vi.fn<() => void>();
    render(
      <QueryClientProvider client={createClient()}>
        <ApiWorkspaceProvider
          fallback={<p>Đang tải workspace</p>}
          renderError={({ message, retry }) => (
            <button type="button" onClick={retry}>
              lỗi:{message}
            </button>
          )}
          onError={vi.fn()}
          onUnauthorized={onUnauthorized}
        >
          <Probe captured={newCaptured()} />
        </ApiWorkspaceProvider>
      </QueryClientProvider>,
    );
    const button = await screen.findByRole("button", { name: "lỗi:Không có quyền" });
    failSpaces = false;
    act(() => button.click());
    expect(await screen.findByText("space:Marketing")).toBeInTheDocument();
    expect(server.calls("GET", "/api/spaces")).toHaveLength(2);
    expect(server.calls("GET", "/api/tasks")).toHaveLength(1);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe("ApiWorkspaceProvider: ghi", () => {
  it("createSpace POST → ok, trả bản ghi server, invalidate tải lại spaces", async () => {
    const created = { ...SPACE, id: "s2", name: "Bán hàng" };
    const { db, calls, captured, onError } = renderApi({
      handler: (url, init) => {
        if (url === "/api/spaces" && init.method === "POST") {
          db.spaces = [SPACE, created];
          return json({ data: created, error: null }, 201);
        }
        return undefined;
      },
    });
    await screen.findByText("space:Marketing");

    let result: Awaited<ReturnType<WorkspaceActions["createSpace"]>> | undefined;
    await act(async () => {
      result = await actionsOf(captured).createSpace({ name: " Bán hàng " });
    });

    expect(result).toEqual({ ok: true, data: created });
    const [post] = calls("POST", "/api/spaces");
    expect(JSON.parse(String(post[1]?.body))).toEqual({ name: "Bán hàng" });
    expect(calls("GET", "/api/spaces")).toHaveLength(2);
    expect(await screen.findByText("space:Bán hàng")).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
  });

  it("createSpace tên trống → ok:false, không gửi request", async () => {
    const { fetchMock, captured, onError } = renderApi();
    await screen.findByText("space:Marketing");
    const before = fetchMock.mock.calls.length;
    const result = await actionsOf(captured).createSpace({ name: "  " });
    expect(result.ok).toBe(false);
    expect(fetchMock.mock.calls.length).toBe(before);
    expect(onError).not.toHaveBeenCalled();
  });

  it("updateProject 409 → onError với thông điệp API, ok:false, tải lại projects để khớp server", async () => {
    const { calls, captured, onError, onUnauthorized } = renderApi({
      handler: (url, init) =>
        url === "/api/projects/p1" && init.method === "PATCH"
          ? json({ data: null, error: { message: "Tên dự án đã tồn tại", code: "conflict" } }, 409)
          : undefined,
    });
    await screen.findByText("project:Ra mắt");

    let result: Awaited<ReturnType<WorkspaceActions["updateProject"]>> | undefined;
    await act(async () => {
      result = await actionsOf(captured).updateProject("p1", { name: "Trùng" });
    });

    expect(result).toEqual({ ok: false, message: "Tên dự án đã tồn tại" });
    expect(onError).toHaveBeenCalledWith("Tên dự án đã tồn tại");
    expect(onUnauthorized).not.toHaveBeenCalled();
    await waitFor(() => expect(calls("GET", "/api/projects")).toHaveLength(2));
    expect(screen.getByText("project:Ra mắt")).toBeInTheDocument();
  });

  it("ghi bị 401 → onUnauthorized, không onError", async () => {
    const { captured, onError, onUnauthorized } = renderApi({
      handler: (url, init) =>
        url === "/api/spaces/s1" && init.method === "DELETE" ? json({ data: null, error: { message: "Hết phiên" } }, 401) : undefined,
    });
    await screen.findByText("space:Marketing");
    let result: Awaited<ReturnType<WorkspaceActions["deleteSpace"]>> | undefined;
    await act(async () => {
      result = await actionsOf(captured).deleteSpace("s1");
    });
    expect(result).toEqual({ ok: false, message: "Hết phiên" });
    expect(onUnauthorized).toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("setTaskStatus lạc quan: màn hình đổi trước khi PATCH trả về, rồi khớp server", async () => {
    let resolvePatch: (response: Response) => void = () => {};
    const { db, calls, captured } = renderApi({
      handler: (url, init) => {
        if (url !== "/api/tasks/t1" || init.method !== "PATCH") return undefined;
        return new Promise<Response>((resolve) => {
          resolvePatch = resolve;
        });
      },
    });
    await screen.findByText("task:Viết kế hoạch:TODO");

    let pending: ReturnType<WorkspaceActions["setTaskStatus"]> | undefined;
    await act(async () => {
      pending = actionsOf(captured).setTaskStatus("t1", "DONE");
    });

    // PATCH còn treo (chưa gọi `resolvePatch`), nên DONE ở đây chỉ có thể là bản lạc quan.
    // `findBy`, không `getBy`: notifyManager của TanStack đẩy cập nhật qua `setTimeout(0)`, `act` không xả.
    expect(await screen.findByText("task:Viết kế hoạch:DONE")).toBeInTheDocument();
    await waitFor(() => expect(calls("PATCH", "/api/tasks/t1")).toHaveLength(1));
    expect(calls("GET", "/api/tasks")).toHaveLength(1);
    expect(JSON.parse(String(calls("PATCH", "/api/tasks/t1")[0][1]?.body))).toEqual({ status: "DONE" });

    const done = { ...TASK, status: "DONE", completedAt: "2026-12-02T08:00:00.000Z" };
    db.tasks = [done];
    let result: Awaited<ReturnType<WorkspaceActions["setTaskStatus"]>> | undefined;
    await act(async () => {
      resolvePatch(json({ data: done, error: null }));
      result = await pending;
    });
    expect(result).toEqual({ ok: true, data: done });
    expect(calls("GET", "/api/tasks")).toHaveLength(2);
    expect(screen.getByText("task:Viết kế hoạch:DONE")).toBeInTheDocument();
  });

  it("createDemoFile ở configured → ok:false, không gửi request", async () => {
    const { fetchMock, captured } = renderApi();
    await screen.findByText("space:Marketing");
    const before = fetchMock.mock.calls.length;
    const result = await actionsOf(captured).createDemoFile({ name: "x", kind: "doc", spaceId: "s1", projectId: null });
    expect(result.ok).toBe(false);
    expect(fetchMock.mock.calls.length).toBe(before);
  });
});

describe("Không có provider", () => {
  it("useWorkspace / useWorkspaceActions dùng store toàn cục như trước", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>());
    const captured = newCaptured();
    render(<Probe captured={captured} />);
    expect(await screen.findByText("space:Không gian demo")).toBeInTheDocument();

    let result: Awaited<ReturnType<WorkspaceActions["createSpace"]>> | undefined;
    await act(async () => {
      result = await actionsOf(captured).createSpace({ name: "Không gian thứ hai" });
    });
    expect(result?.ok).toBe(true);
    expect(screen.getByText("space:Không gian thứ hai")).toBeInTheDocument();
    expect(captured.capabilities?.demoFiles).toBe(true);
  });
});
