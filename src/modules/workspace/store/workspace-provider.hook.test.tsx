import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DRIVE_FILE_COUNTS_QUERY_KEY } from "@/shared/constants/query-keys";
import type { WorkspaceState } from "@/shared/types/types";
import { ApiWorkspaceProvider } from "./workspace-api-provider";
import type { WorkspaceActions, WorkspaceCapabilities } from "./workspace-context";
import { DemoWorkspaceProvider } from "./demo-workspace-provider";
import { demoWorkspaceActions, useWorkspace, useWorkspaceActions, useWorkspaceCapabilities } from "./workspace-store";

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
      {state.tasks.map((task) => (
        <li key={`${task.id}-priority`}>
          priority:{task.id}:{task.priority}
        </li>
      ))}
      {state.tasks.map((task) => (
        <li key={`${task.id}-calendar`}>
          calendar:{task.id}:{String(task.addToCalendar)}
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
    expect(captured.capabilities).toEqual({ taskFileLinks: true, demoFiles: true });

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

describe("demoWorkspaceActions", () => {
  it("tên dự án trùng → ok:false với status 409, như configured", async () => {
    const first = await demoWorkspaceActions.createProject("s-demo", "Dự án trùng");
    expect(first.ok).toBe(true);
    const duplicate = await demoWorkspaceActions.createProject("s-demo", "Dự án trùng");
    expect(duplicate).toMatchObject({ ok: false, status: 409 });
    const other = await demoWorkspaceActions.createProject("s-demo", "Dự án khác");
    if (!other.ok) throw new Error("createProject phải thành công");
    const renamed = await demoWorkspaceActions.updateProject(other.data.id, { name: "Dự án trùng" });
    expect(renamed).toMatchObject({ ok: false, status: 409 });
  });

  it("setTaskCalendar đổi cờ addToCalendar + ghi nhật ký, không fetch (kể cả chưa có hạn chót)", async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchSpy);
    const created = await demoWorkspaceActions.createTask({ title: "Việc lịch demo", spaceId: "s-demo" });
    if (!created.ok) throw new Error("createTask phải thành công");
    expect(created.data.dueDate).toBeNull();

    const on = await demoWorkspaceActions.setTaskCalendar(created.data.id, true);
    expect(on).toMatchObject({ ok: true, data: { id: created.data.id, addToCalendar: true } });
    const off = await demoWorkspaceActions.setTaskCalendar(created.data.id, false);
    expect(off).toMatchObject({ ok: true, data: { id: created.data.id, addToCalendar: false } });

    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as WorkspaceState;
    const messages = stored.activities.filter((a) => a.entityId === created.data.id).map((a) => a.message);
    expect(messages).toEqual(expect.arrayContaining(["Bật đồng bộ lịch", "Tắt đồng bộ lịch"]));
    expect(stored.tasks.find((t) => t.id === created.data.id)?.addToCalendar).toBe(false);

    expect(await demoWorkspaceActions.setTaskCalendar("khong-co", true)).toMatchObject({ ok: false });
    expect(fetchSpy).not.toHaveBeenCalled();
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
    expect(captured.capabilities).toEqual({ taskFileLinks: false, demoFiles: false });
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

  it.each(["space", "project"] as const)("tạo %s → số file Drive được tải lại, không giữ thao tác tạo chờ (T130)", async (kind) => {
    const created = kind === "space" ? { ...SPACE, id: "s2", name: "Mới" } : { ...PROJECT, id: "p2", name: "Mới" };
    const { captured, client } = renderApi({
      handler: (_url, init) => (init.method === "POST" ? json({ data: created, error: null }, 201) : undefined),
    });
    await screen.findByText("space:Marketing");
    const loadCounts = vi.fn(() => (loadCounts.mock.calls.length > 1 ? new Promise<object>(() => {}) : Promise.resolve({})));
    const observer = new QueryObserver(client, { queryKey: DRIVE_FILE_COUNTS_QUERY_KEY, queryFn: loadCounts });
    const stop = observer.subscribe(() => {});
    await waitFor(() => expect(observer.getCurrentResult().isSuccess).toBe(true));

    // Lượt tải lại số đếm treo mãi mà thao tác tạo vẫn xong.
    await act(async () => {
      const actions = actionsOf(captured);
      const result = await (kind === "space" ? actions.createSpace({ name: "Mới" }) : actions.createProject("s1", "Mới"));
      expect(result.ok).toBe(true);
    });

    await waitFor(() => expect(loadCounts).toHaveBeenCalledTimes(2));
    stop();
  });

  it("tạo không gian khi số file Drive còn tải lần đầu → bỏ lượt cũ, tải lại (T130 · R1)", async () => {
    const { captured, client } = renderApi({
      handler: (_url, init) => (init.method === "POST" ? json({ data: { ...SPACE, id: "s2" }, error: null }, 201) : undefined),
    });
    await screen.findByText("space:Marketing");
    const finish: ((value: string) => void)[] = [];
    const loadCounts = vi.fn(() => new Promise<string>((resolve) => finish.push(resolve)));
    const observer = new QueryObserver(client, { queryKey: DRIVE_FILE_COUNTS_QUERY_KEY, queryFn: loadCounts });
    const stop = observer.subscribe(() => {});
    await waitFor(() => expect(loadCounts).toHaveBeenCalledTimes(1));

    await act(async () => {
      await actionsOf(captured).createSpace({ name: "Mới" });
    });

    await waitFor(() => expect(loadCounts).toHaveBeenCalledTimes(2));
    finish[0]("cũ");
    finish[1]("mới");
    await waitFor(() => expect(observer.getCurrentResult().data).toBe("mới"));
    stop();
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

  it("updateProject 409 → onError, ok:false kèm status / code, cache khớp lại server", async () => {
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

    expect(result).toEqual({ ok: false, message: "Tên dự án đã tồn tại", status: 409, code: "conflict" });
    expect(onError).toHaveBeenCalledWith("Tên dự án đã tồn tại");
    expect(onUnauthorized).not.toHaveBeenCalled();
    await waitFor(() => expect(calls("GET", "/api/projects")).toHaveLength(2));
    // Bản lạc quan ("Trùng") bị thay bằng dữ liệu server sau khi invalidate.
    expect(await screen.findByText("project:Ra mắt")).toBeInTheDocument();
    expect(screen.queryByText("project:Trùng")).not.toBeInTheDocument();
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
    expect(result).toEqual({ ok: false, message: "Hết phiên", status: 401 });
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

  it("updateTask lạc quan: ưu tiên mới hiện trước khi PATCH trả về, rồi lấy giá trị server", async () => {
    let resolvePatch: (response: Response) => void = () => {};
    const { db, calls, captured } = renderApi({
      handler: (url, init) => {
        if (url !== "/api/tasks/t1" || init.method !== "PATCH") return undefined;
        return new Promise<Response>((resolve) => {
          resolvePatch = resolve;
        });
      },
    });
    await screen.findByText("priority:t1:MEDIUM");

    let pending: ReturnType<WorkspaceActions["updateTask"]> | undefined;
    await act(async () => {
      pending = actionsOf(captured).updateTask("t1", { priority: "HIGH" }, "Đổi ưu tiên");
    });
    expect(await screen.findByText("priority:t1:HIGH")).toBeInTheDocument();
    await waitFor(() => expect(calls("PATCH", "/api/tasks/t1")).toHaveLength(1));
    expect(JSON.parse(String(calls("PATCH", "/api/tasks/t1")[0][1]?.body))).toEqual({ priority: "HIGH" });
    expect(calls("GET", "/api/tasks")).toHaveLength(1);

    // Server lưu giá trị khác (vd. quy tắc phía server): màn hình phải theo server sau refetch.
    const saved = { ...TASK, priority: "URGENT" };
    db.tasks = [saved];
    let result: Awaited<ReturnType<WorkspaceActions["updateTask"]>> | undefined;
    await act(async () => {
      resolvePatch(json({ data: saved, error: null }));
      result = await pending;
    });
    expect(result).toEqual({ ok: true, data: saved });
    expect(calls("GET", "/api/tasks")).toHaveLength(2);
    expect(await screen.findByText("priority:t1:URGENT")).toBeInTheDocument();
  });

  it("hai lần setTaskStatus liền nhau: PATCH thứ hai chờ PATCH đầu, refetch của lần đầu không đè lựa chọn sau", async () => {
    const resolvers: ((response: Response) => void)[] = [];
    const { db, calls, captured } = renderApi({
      handler: (url, init) => {
        if (url !== "/api/tasks/t1" || init.method !== "PATCH") return undefined;
        return new Promise<Response>((resolve) => {
          resolvers.push(resolve);
        });
      },
    });
    await screen.findByText("task:Viết kế hoạch:TODO");

    let first: ReturnType<WorkspaceActions["setTaskStatus"]> | undefined;
    let second: ReturnType<WorkspaceActions["setTaskStatus"]> | undefined;
    await act(async () => {
      first = actionsOf(captured).setTaskStatus("t1", "DONE");
    });
    await waitFor(() => expect(resolvers).toHaveLength(1));
    await act(async () => {
      second = actionsOf(captured).setTaskStatus("t1", "IN_PROGRESS");
    });
    // Bản lạc quan áp ngay, nhưng PATCH thứ hai chưa được gửi khi PATCH đầu còn treo (R18).
    expect(await screen.findByText("task:Viết kế hoạch:IN_PROGRESS")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls("PATCH", "/api/tasks/t1")).toHaveLength(1);

    // PATCH đầu trả về khi server mới thấy DONE: không được refetch (sẽ hiện DONE) vì lần sau còn bay.
    const done = { ...TASK, status: "DONE", completedAt: "2026-12-02T08:00:00.000Z" };
    db.tasks = [done];
    await act(async () => {
      resolvers[0](json({ data: done, error: null }));
      await first;
    });
    expect(calls("GET", "/api/tasks")).toHaveLength(1);
    expect(screen.getByText("task:Viết kế hoạch:IN_PROGRESS")).toBeInTheDocument();
    await waitFor(() => expect(resolvers).toHaveLength(2));
    const bodies = calls("PATCH", "/api/tasks/t1").map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies).toEqual([{ status: "DONE" }, { status: "IN_PROGRESS" }]);

    const inProgress = { ...TASK, status: "IN_PROGRESS" };
    db.tasks = [inProgress];
    let result: Awaited<ReturnType<WorkspaceActions["setTaskStatus"]>> | undefined;
    await act(async () => {
      resolvers[1](json({ data: inProgress, error: null }));
      result = await second;
    });
    expect(result).toEqual({ ok: true, data: inProgress });
    expect(calls("GET", "/api/tasks")).toHaveLength(2);
    expect(screen.getByText("task:Viết kế hoạch:IN_PROGRESS")).toBeInTheDocument();
    expect(screen.queryByText("task:Viết kế hoạch:DONE")).not.toBeInTheDocument();
  });

  it("PATCH đầu lỗi không chặn PATCH sau cùng thực thể; gửi đúng thứ tự gọi", async () => {
    const resolvers: ((response: Response) => void)[] = [];
    const { db, calls, captured, onError } = renderApi({
      handler: (url, init) => {
        if (url !== "/api/tasks/t1" || init.method !== "PATCH") return undefined;
        return new Promise<Response>((resolve) => {
          resolvers.push(resolve);
        });
      },
    });
    await screen.findByText("priority:t1:MEDIUM");

    let first: ReturnType<WorkspaceActions["updateTask"]> | undefined;
    let second: ReturnType<WorkspaceActions["updateTask"]> | undefined;
    await act(async () => {
      first = actionsOf(captured).updateTask("t1", { priority: "HIGH" }, "Đổi ưu tiên");
      second = actionsOf(captured).updateTask("t1", { priority: "LOW" }, "Đổi ưu tiên");
    });
    await waitFor(() => expect(resolvers).toHaveLength(1));
    expect(await screen.findByText("priority:t1:LOW")).toBeInTheDocument();

    let firstResult: Awaited<ReturnType<WorkspaceActions["updateTask"]>> | undefined;
    await act(async () => {
      resolvers[0](json({ data: null, error: { message: "Xung đột", code: "conflict" } }, 409));
      firstResult = await first;
    });
    expect(firstResult).toMatchObject({ ok: false, status: 409 });
    expect(onError).toHaveBeenCalledWith("Xung đột");
    await waitFor(() => expect(resolvers).toHaveLength(2));

    const saved = { ...TASK, priority: "LOW" };
    db.tasks = [saved];
    let secondResult: Awaited<ReturnType<WorkspaceActions["updateTask"]>> | undefined;
    await act(async () => {
      resolvers[1](json({ data: saved, error: null }));
      secondResult = await second;
    });
    expect(secondResult).toEqual({ ok: true, data: saved });
    const bodies = calls("PATCH", "/api/tasks/t1").map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies).toEqual([{ priority: "HIGH" }, { priority: "LOW" }]);
    expect(calls("GET", "/api/tasks")).toHaveLength(2);
    expect(await screen.findByText("priority:t1:LOW")).toBeInTheDocument();
  });

  it("bước lạc quan ném lỗi: ok:false, không gửi PATCH, bộ đếm về 0 (key vẫn được invalidate)", async () => {
    const { db, calls, captured, client, onError } = renderApi({
      handler: (url, init) =>
        url === "/api/tasks/t1" && init.method === "PATCH" ? json({ data: { ...TASK, status: "DONE" }, error: null }) : undefined,
    });
    await screen.findByText("task:Viết kế hoạch:TODO");

    const spy = vi.spyOn(client, "setQueryData").mockImplementationOnce(() => {
      throw new Error("cache hỏng");
    });
    let result: Awaited<ReturnType<WorkspaceActions["setTaskStatus"]>> | undefined;
    await act(async () => {
      result = await actionsOf(captured).setTaskStatus("t1", "DONE");
    });
    spy.mockRestore();
    expect(result?.ok).toBe(false);
    expect(onError).toHaveBeenCalled();
    expect(calls("PATCH", "/api/tasks/t1")).toHaveLength(0);
    expect(calls("GET", "/api/tasks")).toHaveLength(2);

    // Bộ đếm không kẹt ở 1: lần ghi sau invalidate ngay khi xong.
    db.tasks = [{ ...TASK, status: "DONE" }];
    await act(async () => {
      result = await actionsOf(captured).setTaskStatus("t1", "DONE");
    });
    expect(result?.ok).toBe(true);
    expect(calls("GET", "/api/tasks")).toHaveLength(3);
  });

  it("thao tác tạo khi một lần ghi khác còn bay: bản ghi mới có ngay trong state", async () => {
    const resolvers: ((response: Response) => void)[] = [];
    const created = { ...TASK, id: "t2", title: "Việc mới" };
    const { calls, captured } = renderApi({
      handler: (url, init) => {
        if (url === "/api/tasks/t1" && init.method === "PATCH") {
          return new Promise<Response>((resolve) => {
            resolvers.push(resolve);
          });
        }
        if (url === "/api/tasks" && init.method === "POST") return json({ data: created, error: null }, 201);
        return undefined;
      },
    });
    await screen.findByText("task:Viết kế hoạch:TODO");
    let pending: ReturnType<WorkspaceActions["setTaskStatus"]> | undefined;
    await act(async () => {
      pending = actionsOf(captured).setTaskStatus("t1", "DONE");
    });
    await waitFor(() => expect(resolvers).toHaveLength(1));

    let result: Awaited<ReturnType<WorkspaceActions["createTask"]>> | undefined;
    await act(async () => {
      result = await actionsOf(captured).createTask({ title: "Việc mới", spaceId: "s1" });
    });
    expect(result).toEqual({ ok: true, data: created });
    expect(calls("GET", "/api/tasks")).toHaveLength(1);
    expect(await screen.findByText("task:Việc mới:TODO")).toBeInTheDocument();
    expect(screen.getByText("task:Viết kế hoạch:DONE")).toBeInTheDocument();

    await act(async () => {
      resolvers[0](json({ data: { ...TASK, status: "DONE" }, error: null }));
      await pending;
    });
    expect(calls("GET", "/api/tasks")).toHaveLength(2);
  });

  it("setTaskCalendar(true) → PUT không body, không lạc quan, trả Task server rồi tải lại tasks", async () => {
    let resolvePut: (response: Response) => void = () => {};
    const { db, calls, captured, onError } = renderApi({
      handler: (url, init) => {
        if (url !== "/api/tasks/t1/calendar" || init.method !== "PUT") return undefined;
        return new Promise<Response>((resolve) => {
          resolvePut = resolve;
        });
      },
    });
    await screen.findByText("calendar:t1:false");

    let pending: ReturnType<WorkspaceActions["setTaskCalendar"]> | undefined;
    await act(async () => {
      pending = actionsOf(captured).setTaskCalendar("t1", true);
    });
    await waitFor(() => expect(calls("PUT", "/api/tasks/t1/calendar")).toHaveLength(1));
    const [, init] = calls("PUT", "/api/tasks/t1/calendar")[0];
    expect(init?.body).toBeUndefined();
    expect(new Headers(init?.headers).has("Content-Type")).toBe(false);
    // Công tắc theo server: PUT còn treo thì cache chưa đổi.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByText("calendar:t1:false")).toBeInTheDocument();

    const enabled = { ...TASK, dueDate: "2026-12-20", addToCalendar: true };
    db.tasks = [enabled];
    let result: Awaited<ReturnType<WorkspaceActions["setTaskCalendar"]>> | undefined;
    await act(async () => {
      resolvePut(json({ data: enabled, error: null }));
      result = await pending;
    });
    expect(result).toEqual({ ok: true, data: enabled });
    expect(calls("GET", "/api/tasks")).toHaveLength(2);
    expect(await screen.findByText("calendar:t1:true")).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
  });

  it("setTaskCalendar(false) → DELETE /calendar, trả Task", async () => {
    const disabled = { ...TASK, addToCalendar: false };
    const { calls, captured } = renderApi({
      handler: (url, init) =>
        url === "/api/tasks/t1/calendar" && init.method === "DELETE" ? json({ data: disabled, error: null }) : undefined,
    });
    await screen.findByText("calendar:t1:false");
    let result: Awaited<ReturnType<WorkspaceActions["setTaskCalendar"]>> | undefined;
    await act(async () => {
      result = await actionsOf(captured).setTaskCalendar("t1", false);
    });
    expect(result).toEqual({ ok: true, data: disabled });
    expect(calls("DELETE", "/api/tasks/t1/calendar")).toHaveLength(1);
    expect(calls("PUT", "/api/tasks/t1/calendar")).toHaveLength(0);
    expect(calls("DELETE", "/api/tasks/t1/calendar")[0][1]?.body).toBeUndefined();
  });

  it("setTaskCalendar 409 no_due_date → ok:false kèm status / code, onError đúng một lần", async () => {
    const { captured, onError, onUnauthorized } = renderApi({
      handler: (url, init) =>
        url === "/api/tasks/t1/calendar" && init.method === "PUT"
          ? json({ data: null, error: { message: "Công việc chưa có hạn chót", code: "no_due_date" } }, 409)
          : undefined,
    });
    await screen.findByText("calendar:t1:false");
    let result: Awaited<ReturnType<WorkspaceActions["setTaskCalendar"]>> | undefined;
    await act(async () => {
      result = await actionsOf(captured).setTaskCalendar("t1", true);
    });
    expect(result).toEqual({ ok: false, message: "Công việc chưa có hạn chót", status: 409, code: "no_due_date" });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith("Công việc chưa có hạn chót");
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(screen.getByText("calendar:t1:false")).toBeInTheDocument();
  });

  it("setTaskCalendar xếp hàng sau PATCH đang bay của cùng công việc", async () => {
    const patchResolvers: ((response: Response) => void)[] = [];
    const enabled = { ...TASK, dueDate: "2026-12-20", addToCalendar: true };
    const { db, calls, captured, fetchMock } = renderApi({
      handler: (url, init) => {
        if (url === "/api/tasks/t1" && init.method === "PATCH") {
          return new Promise<Response>((resolve) => {
            patchResolvers.push(resolve);
          });
        }
        if (url === "/api/tasks/t1/calendar" && init.method === "PUT") return json({ data: enabled, error: null });
        return undefined;
      },
    });
    await screen.findByText("calendar:t1:false");

    let patch: ReturnType<WorkspaceActions["updateTask"]> | undefined;
    let put: ReturnType<WorkspaceActions["setTaskCalendar"]> | undefined;
    await act(async () => {
      patch = actionsOf(captured).updateTask("t1", { dueDate: "2026-12-20" }, "Đổi hạn chót");
      put = actionsOf(captured).setTaskCalendar("t1", true);
    });
    await waitFor(() => expect(patchResolvers).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls("PUT", "/api/tasks/t1/calendar")).toHaveLength(0);

    // PUT chạy ngay sau khi PATCH trả về: server lúc đó đã có cả hạn chót lẫn sự kiện.
    db.tasks = [enabled];
    await act(async () => {
      patchResolvers[0](json({ data: { ...TASK, dueDate: "2026-12-20" }, error: null }));
      await patch;
    });
    let result: Awaited<ReturnType<WorkspaceActions["setTaskCalendar"]>> | undefined;
    await act(async () => {
      result = await put;
    });
    expect(result).toEqual({ ok: true, data: enabled });
    expect(calls("PUT", "/api/tasks/t1/calendar")).toHaveLength(1);
    const writes = fetchMock.mock.calls.map(([, i]) => i?.method ?? "GET").filter((method) => method !== "GET");
    expect(writes).toEqual(["PATCH", "PUT"]);
    expect(await screen.findByText("calendar:t1:true")).toBeInTheDocument();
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
