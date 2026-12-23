import { InfiniteQueryObserver, QueryClient, QueryObserver, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CALENDAR_TODAY_QUERY_KEY,
  DRIVE_FILE_COUNTS_QUERY_KEY,
  driveFilesQueryKey,
  WORKSPACE_QUERY_KEYS,
  workspaceKeysToInvalidate,
  type WorkspaceWriteKind,
} from "@/shared/constants/query-keys";
import { API_READ_TIMEOUT_MS, API_WRITE_TIMEOUT_MESSAGE, DRIVE_MOVE_RELOAD_DELAYS_MS, DRIVE_RELOAD_RETRY_MS, WORKSPACE_WRITE_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { ApiWorkspaceProvider, WORKSPACE_WRITE_RECHECK_DELAY_MS } from "./workspace-api-provider";
import type { WorkspaceActionResult, WorkspaceActions } from "./workspace-context";
import { useWorkspace, useWorkspaceActions } from "./workspace-store";

// Hạn chờ của thao tác ghi configured (T066 · P8). Trang tải bằng timer thật (`findBy` của
// testing-library không đẩy được fake timers của vitest), rồi mới bật fake timers trước khi ghi.

const SPACE = { id: "s1", name: "Marketing", description: "", color: "#2563eb", tint: "#dbeafe", icon: "briefcase", driveFolderId: null };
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

const LIST_URL = {
  spaces: "/api/spaces",
  projects: "/api/projects",
  tasks: "/api/tasks",
  activities: "/api/activities?limit=200",
} as const;

/** `fetch` treo tới khi bị huỷ, như `fetch` thật. */
function hang(init: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
  });
}

function json(data: unknown): Response {
  return new Response(JSON.stringify({ data, error: null }), { status: 200, headers: { "Content-Type": "application/json" } });
}

/** GET trả dữ liệu cố định (treo khi `server.hangReads`); request ghi treo, hoặc trả `server.writeStatus` khi `server.hangWrites = false`. */
function fakeServer() {
  const lists: Record<string, unknown[]> = {
    [LIST_URL.spaces]: [SPACE],
    [LIST_URL.projects]: [PROJECT],
    [LIST_URL.tasks]: [TASK],
    [LIST_URL.activities]: [],
  };
  const server = { hangReads: false, hangWrites: true, writeStatus: 204 };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const isRead = (init.method ?? "GET") === "GET";
    if (!isRead && !server.hangWrites) return new Response(null, { status: server.writeStatus });
    if (!isRead || server.hangReads) return hang(init);
    return json(lists[String(input)]);
  });
  vi.stubGlobal("fetch", fetchMock);
  const count = (method: string, url: string) =>
    fetchMock.mock.calls.filter(([u, i]) => (i?.method ?? "GET") === method && String(u) === url).length;
  return { server, count };
}

function Probe({ onActions }: { onActions: (actions: WorkspaceActions) => void }) {
  const state = useWorkspace();
  const actions = useWorkspaceActions();
  useEffect(() => {
    onActions(actions);
  }, [onActions, actions]);
  return <p>task:{state.tasks.map((task) => task.status).join()}</p>;
}

async function setup() {
  const server = fakeServer();
  const captured: { actions?: WorkspaceActions } = {};
  const onError = vi.fn<(message: string) => void>();
  const client = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <ApiWorkspaceProvider fallback={<p>Đang tải</p>} renderError={() => <p>lỗi tải</p>} onError={onError} onUnauthorized={vi.fn()}>
        <Probe onActions={(actions) => Object.assign(captured, { actions })} />
      </ApiWorkspaceProvider>
    </QueryClientProvider>,
  );
  await screen.findByText("task:TODO");
  vi.useFakeTimers();
  const actions = () => {
    if (!captured.actions) throw new Error("Probe chưa render");
    return captured.actions;
  };
  return { ...server, actions, onError, client, unmount };
}

/** Gọi thao tác ghi; `outcome.result` có giá trị khi thao tác đã xong. */
async function start(write: () => Promise<WorkspaceActionResult<unknown>>) {
  const outcome: { result?: WorkspaceActionResult<unknown> } = {};
  await act(async () => {
    void write().then((result) => {
      outcome.result = result;
    });
    await vi.advanceTimersByTimeAsync(0);
  });
  return outcome;
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const TIMED_OUT = { ok: false, message: API_WRITE_TIMEOUT_MESSAGE, status: 0, code: "timeout" };

type WriteCase = [string, WorkspaceWriteKind, string, string, (actions: WorkspaceActions) => Promise<WorkspaceActionResult<unknown>>];

const WRITES: WriteCase[] = [
  ["createSpace", "space", "POST", "/api/spaces", (a) => a.createSpace({ name: "Mới" })],
  ["updateSpace", "space", "PATCH", "/api/spaces/s1", (a) => a.updateSpace("s1", { name: "Đổi" })],
  ["deleteSpace", "space-delete", "DELETE", "/api/spaces/s1", (a) => a.deleteSpace("s1")],
  ["createProject", "project", "POST", "/api/spaces/s1/projects", (a) => a.createProject("s1", "Mới")],
  ["updateProject", "project", "PATCH", "/api/projects/p1", (a) => a.updateProject("p1", { name: "Đổi" })],
  ["deleteProject", "project-delete", "DELETE", "/api/projects/p1", (a) => a.deleteProject("p1")],
  ["createTask", "task", "POST", "/api/tasks", (a) => a.createTask({ title: "Mới", spaceId: "s1" })],
  ["updateTask", "task", "PATCH", "/api/tasks/t1", (a) => a.updateTask("t1", { priority: "HIGH" }, "Đổi ưu tiên")],
  ["setTaskStatus", "task", "PATCH", "/api/tasks/t1", (a) => a.setTaskStatus("t1", "DONE")],
  ["toggleTaskDone", "task", "PATCH", "/api/tasks/t1", (a) => a.toggleTaskDone("t1")],
  ["deleteTask", "task", "DELETE", "/api/tasks/t1", (a) => a.deleteTask("t1")],
  ["setTaskCalendar(true)", "task", "PUT", "/api/tasks/t1/calendar", (a) => a.setTaskCalendar("t1", true)],
  ["setTaskCalendar(false)", "task", "DELETE", "/api/tasks/t1/calendar", (a) => a.setTaskCalendar("t1", false)],
];

afterEach(() => {
  vi.useRealTimers();
});

/** `true` khi trình duyệt sẽ hỏi lại trước khi tải lại / đóng tab. */
function blocksUnload(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("ApiWorkspaceProvider: rời trang khi đang lưu (T129 · lỗi 1)", () => {
  it("chỉ chặn rời trang trong lúc còn lần ghi chưa xong, kể cả lần còn xếp hàng", async () => {
    const { actions } = await setup();
    expect(blocksUnload()).toBe(false);

    await start(() => actions().updateTask("t1", { priority: "HIGH" }, "Đổi ưu tiên"));
    await start(() => actions().setTaskStatus("t1", "DONE"));
    expect(blocksUnload()).toBe(true);

    // Lần đầu quá hạn, lần xếp hàng mới được gửi: vẫn phải chặn.
    await advance(WORKSPACE_WRITE_TIMEOUT_MS);
    expect(blocksUnload()).toBe(true);
    await advance(WORKSPACE_WRITE_TIMEOUT_MS);
    expect(blocksUnload()).toBe(false);
  });

  it("gỡ listener khi provider unmount", async () => {
    const { actions, unmount } = await setup();
    await start(() => actions().createSpace({ name: "Mới" }));
    unmount();
    expect(blocksUnload()).toBe(false);
  });
});

describe("ApiWorkspaceProvider: xoá công việc (T129)", () => {
  it("DELETE xếp sau lần PATCH đang chờ của cùng công việc", async () => {
    const { actions, count } = await setup();
    await start(() => actions().updateTask("t1", { priority: "HIGH" }, "Đổi ưu tiên"));
    await start(() => actions().deleteTask("t1"));
    expect(count("DELETE", "/api/tasks/t1")).toBe(0);
    await advance(WORKSPACE_WRITE_TIMEOUT_MS);
    expect(count("DELETE", "/api/tasks/t1")).toBe(1);
  });

  it("bỏ công việc khỏi danh sách ngay, dù một lần ghi khác còn đang bay", async () => {
    const { actions } = await setup();
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init: RequestInit = {}) =>
        init.method === "DELETE" ? Promise.resolve(new Response(null, { status: 204 })) : hang(init),
      ),
    );
    await start(() => actions().createSpace({ name: "Mới" }));
    await start(() => actions().updateTask("t2", { priority: "HIGH" }, "Đổi ưu tiên"));
    await start(() => actions().createTask({ title: "Mới", spaceId: "s1" }));

    const outcome = await start(() => actions().deleteTask("t1"));
    await advance(1);

    expect(outcome.result).toMatchObject({ ok: true });
    expect(screen.getByText("task:")).toBeInTheDocument();
  });

  it("GET công việc bắt đầu trước lúc xoá không đưa công việc đã xoá trở lại", async () => {
    const { actions, client } = await setup();
    let answerOldRead: () => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
        if (init.method === "DELETE") return Promise.resolve(new Response(null, { status: 204 }));
        if (init.method) return hang(init);
        return new Promise<Response>((resolve) => {
          if (String(input) === LIST_URL.tasks) answerOldRead = () => resolve(json([TASK]));
        });
      }),
    );
    // Một lần ghi khác còn bay nên lượt tải lại sau khi xoá bị hoãn.
    await start(() => actions().updateTask("t2", { priority: "HIGH" }, "Đổi ưu tiên"));
    await act(async () => void client.refetchQueries({ queryKey: WORKSPACE_QUERY_KEYS.tasks }));

    await start(() => actions().deleteTask("t1"));
    await act(async () => answerOldRead());
    await advance(1);

    expect(screen.getByText("task:")).toBeInTheDocument();
  });

  it("lịch Google tải chậm không giữ thao tác ghi chờ", async () => {
    const { actions, client } = await setup();
    // Đã có dữ liệu, lượt tải lại thì treo.
    const queryFn = vi.fn<() => Promise<string>>(() => new Promise(() => {})).mockResolvedValueOnce("cũ");
    const unsubscribe = new QueryObserver(client, { queryKey: [...CALENDAR_TODAY_QUERY_KEY], queryFn }).subscribe(() => {});
    await advance(1);
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init: RequestInit = {}) =>
        Promise.resolve(init.method === "DELETE" ? new Response(null, { status: 204 }) : json([])),
      ),
    );

    const outcome = await start(() => actions().deleteTask("t1"));
    await advance(1);

    expect(outcome.result).toMatchObject({ ok: true });
    expect(queryFn).toHaveBeenCalledTimes(2);
    unsubscribe();
  });
});

describe("ApiWorkspaceProvider: ghi quá hạn", () => {
  it.each(WRITES)("%s: báo 'có thể đã được lưu', tải lại dữ liệu, lần ghi sau được gửi", async (_name, kind, method, url, write) => {
    const { actions, count, onError, client } = await setup();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const keys = workspaceKeysToInvalidate(kind);
    const reloaded = keys.filter((key) => key[0] === "workspace").map((key) => LIST_URL[key[1] as keyof typeof LIST_URL]);
    const readsBefore = reloaded.map((list) => count("GET", list));

    const first = await start(() => write(actions()));
    const second = await start(() => write(actions()));
    await advance(WORKSPACE_WRITE_TIMEOUT_MS - 1);
    expect(first.result).toBeUndefined();
    expect(onError).not.toHaveBeenCalled();

    await advance(1);
    expect(onError).toHaveBeenCalledWith(API_WRITE_TIMEOUT_MESSAGE);
    // Ghi cùng thực thể đi tuần tự: lần sau giờ mới được gửi. Thao tác tạo không xếp hàng.
    expect(count(method, url)).toBe(2);

    // Lần sau cũng quá hạn (tạo: cùng lúc; còn lại: sau thêm một hạn) → cả hai xong, dữ liệu tải lại.
    await advance(WORKSPACE_WRITE_TIMEOUT_MS);
    expect(first.result).toEqual(TIMED_OUT);
    expect(second.result).toEqual(TIMED_OUT);
    keys.forEach((queryKey) => expect(invalidate).toHaveBeenCalledWith({ queryKey }));
    reloaded.forEach((list, index) => expect(count("GET", list)).toBeGreaterThan(readsBefore[index]));
  });

  it("một lần ghi quá hạn → thao tác kết thúc ngay sau khi tải lại", async () => {
    const { actions, count } = await setup();
    const outcome = await start(() => actions().createTask({ title: "Mới", spaceId: "s1" }));
    await advance(WORKSPACE_WRITE_TIMEOUT_MS);
    expect(outcome.result).toEqual(TIMED_OUT);
    expect(count("GET", LIST_URL.tasks)).toBe(2);
  });

  it("tải lại cũng treo → thao tác vẫn kết thúc sau hạn đọc, không tự thử lại", async () => {
    const { server, actions, count } = await setup();
    server.hangReads = true;
    const outcome = await start(() => actions().createSpace({ name: "Mới" }));
    await advance(WORKSPACE_WRITE_TIMEOUT_MS + API_READ_TIMEOUT_MS - 1);
    expect(outcome.result).toBeUndefined();
    await advance(1);
    expect(outcome.result).toEqual(TIMED_OUT);
    await advance(WORKSPACE_WRITE_TIMEOUT_MS);
    // Lượt tải lại đầu + một lượt kiểm lại sau hạn hoãn, không hơn.
    expect(count("GET", LIST_URL.spaces)).toBe(3);
  });

  it("tải lại lần hai đúng một lần sau hạn hoãn (server có thể commit muộn)", async () => {
    const { actions, count } = await setup();
    await start(() => actions().createTask({ title: "Mới", spaceId: "s1" }));
    await advance(WORKSPACE_WRITE_TIMEOUT_MS);
    expect(count("GET", LIST_URL.tasks)).toBe(2);

    await advance(WORKSPACE_WRITE_RECHECK_DELAY_MS - 1);
    expect(count("GET", LIST_URL.tasks)).toBe(2);
    await advance(1);
    expect(count("GET", LIST_URL.tasks)).toBe(3);
    await advance(WORKSPACE_WRITE_RECHECK_DELAY_MS * 3);
    expect(count("GET", LIST_URL.tasks)).toBe(3);
  });

  describe("xoá dự án: server chuyển file Drive ở nền → tải lại file ở các mốc hẹn (T130)", () => {
    const [FIRST_MS, LAST_MS] = DRIVE_MOVE_RELOAD_DELAYS_MS;

    /** Query số file đang hiện; `read` đếm số lần tải. */
    function observeCounts(client: QueryClient, read: () => Promise<unknown>) {
      const queryFn = vi.fn(read);
      const unsubscribe = new QueryObserver(client, { queryKey: [...DRIVE_FILE_COUNTS_QUERY_KEY], queryFn }).subscribe(() => {});
      return { queryFn, unsubscribe };
    }

    it("không tải ngay (giữ số đang có), tải lại đúng một lần ở mỗi mốc", async () => {
      const { actions, client, server } = await setup();
      server.hangWrites = false;
      const { queryFn, unsubscribe } = observeCounts(client, () => Promise.resolve(1));
      await advance(1);

      const outcome = await start(() => actions().deleteProject("p1"));
      expect(outcome.result).toMatchObject({ ok: true });
      await advance(FIRST_MS - 1);
      expect(queryFn).toHaveBeenCalledTimes(1);
      await advance(1);
      expect(queryFn).toHaveBeenCalledTimes(2);
      await advance(LAST_MS);
      expect(queryFn).toHaveBeenCalledTimes(3);
      unsubscribe();
    });

    it("GET lần đầu còn đang bay ở mốc hẹn → bỏ, gửi GET mới", async () => {
      const { actions, client, server } = await setup();
      server.hangWrites = false;
      await start(() => actions().deleteProject("p1"));
      const { queryFn, unsubscribe } = observeCounts(client, () => new Promise(() => {}));
      await advance(FIRST_MS);
      expect(queryFn).toHaveBeenCalledTimes(2);
      unsubscribe();
    });

    /** Danh sách hai trang; trang sau tải mất `nextPageMs`. */
    function observePages(client: QueryClient, nextPageMs: number) {
      const queryFn = vi.fn(({ pageParam }: { pageParam: number }) =>
        pageParam === 0 ? Promise.resolve(0) : new Promise<number>((resolve) => setTimeout(() => resolve(pageParam), nextPageMs)),
      );
      const observer = new InfiniteQueryObserver(client, {
        queryKey: [...driveFilesQueryKey({ pages: true })],
        queryFn,
        initialPageParam: 0,
        getNextPageParam: (last: number) => last + 1,
      });
      const unsubscribe = observer.subscribe(() => {});
      const firstPageLoads = () => queryFn.mock.calls.filter(([{ pageParam }]) => pageParam === 0).length;
      return { observer, unsubscribe, firstPageLoads };
    }

    it("đang tải trang kế tiếp ở mốc hẹn → không huỷ trang đó, tải lại sau khi xong", async () => {
      const { actions, client, server } = await setup();
      server.hangWrites = false;
      const { observer, unsubscribe, firstPageLoads } = observePages(client, FIRST_MS + 1);
      await advance(1);

      await start(() => actions().deleteProject("p1"));
      void observer.fetchNextPage();
      await advance(FIRST_MS + 1);
      expect(observer.getCurrentResult().data?.pages).toEqual([0, 1]);
      expect(firstPageLoads()).toBe(1);
      await advance(DRIVE_RELOAD_RETRY_MS);
      expect(firstPageLoads()).toBe(2);
      unsubscribe();
    });

    it("đã tải thêm trang xong từ trước → vẫn được tải lại ở mốc hẹn", async () => {
      const { actions, client, server } = await setup();
      server.hangWrites = false;
      const { observer, unsubscribe, firstPageLoads } = observePages(client, 1);
      await advance(1);
      void observer.fetchNextPage();
      await advance(1);
      expect(observer.getCurrentResult().data?.pages).toEqual([0, 1]);

      await start(() => actions().deleteProject("p1"));
      await advance(FIRST_MS);
      expect(firstPageLoads()).toBe(2);
      unsubscribe();
    });

    it("quá hạn chờ (server có thể đã xoá) → vẫn hẹn tải lại", async () => {
      const { actions, client } = await setup();
      const outcome = await start(() => actions().deleteProject("p1"));
      await advance(WORKSPACE_WRITE_TIMEOUT_MS);
      expect(outcome.result).toEqual(TIMED_OUT);
      const { queryFn, unsubscribe } = observeCounts(client, () => Promise.resolve(1));
      await advance(LAST_MS);
      expect(queryFn).toHaveBeenCalledTimes(3);
      unsubscribe();
    });

    it.each<[string, number, (actions: WorkspaceActions) => Promise<WorkspaceActionResult<unknown>>]>([
      ["xoá dự án bị từ chối", 404, (a) => a.deleteProject("p1")],
      ["xoá công việc", 204, (a) => a.deleteTask("t1")],
    ])("%s → không tải lại file Drive", async (_name, status, write) => {
      const { actions, client, server } = await setup();
      Object.assign(server, { hangWrites: false, writeStatus: status });
      const { queryFn, unsubscribe } = observeCounts(client, () => Promise.resolve(1));
      const outcome = await start(() => write(actions()));
      expect(outcome.result?.ok).toBe(status === 204);
      await advance(LAST_MS);
      expect(queryFn).toHaveBeenCalledTimes(1);
      unsubscribe();
    });
  });

  it("unmount trước hạn hoãn → huỷ hẹn giờ, không invalidate thêm", async () => {
    const { actions, client, unmount } = await setup();
    await start(() => actions().createTask({ title: "Mới", spaceId: "s1" }));
    await advance(WORKSPACE_WRITE_TIMEOUT_MS);
    const invalidate = vi.spyOn(client, "invalidateQueries");

    unmount();
    await advance(WORKSPACE_WRITE_RECHECK_DELAY_MS);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("unmount khi lần ghi còn đang chờ → quá hạn sau đó không hẹn tải lại", async () => {
    const { actions, client, unmount } = await setup();
    await start(() => actions().createTask({ title: "Mới", spaceId: "s1" }));
    unmount();
    await advance(WORKSPACE_WRITE_TIMEOUT_MS);
    const invalidate = vi.spyOn(client, "invalidateQueries");

    await advance(WORKSPACE_WRITE_RECHECK_DELAY_MS);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("đến hạn hoãn mà còn lần ghi khác đang bay → không tải lại đè bản lạc quan", async () => {
    const { actions, count } = await setup();
    await start(() => actions().createTask({ title: "Mới", spaceId: "s1" }));
    await advance(WORKSPACE_WRITE_TIMEOUT_MS);
    await advance(1);
    await start(() => actions().updateTask("t1", { priority: "HIGH" }, "Đổi ưu tiên"));

    await advance(WORKSPACE_WRITE_RECHECK_DELAY_MS);
    expect(count("GET", LIST_URL.tasks)).toBe(2);
  });
});
