import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { WorkspaceFile, WorkspaceState } from "@/domain/types";
import { TASK_DESCRIPTION_MAX, TASK_TITLE_MAX } from "@/domain/validation";
import { API_CAPABILITIES, WorkspaceContext, type WorkspaceContextValue } from "@/store/workspace-context";
import { demoWorkspaceActions, useWorkspace } from "@/store/workspace-store";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell, renderSuspendedInShell, type RenderInShellOptions } from "@/test/render";
import { TaskDrawer } from "./task-drawer";
import { TaskKanban } from "./task-kanban";

// Chỗ ghi công việc ở trang /tasks (T029 · P6): drawer và kanban gọi `useWorkspaceActions()`.
// Configured (`workspace: "api"`): mỗi thao tác phải thành đúng request PATCH /api/tasks/<id>;
// lỗi ghi → `notify` (provider truyền `onError`), màn hình khớp lại server. Drawer ẩn phần tài liệu
// liên kết khi API chưa lưu được trường đó (`capabilities`), demo giữ nguyên.
//
// Công tắc lịch (T030 · P6): configured gửi PUT / DELETE /api/tasks/<id>/calendar, **không** lạc
// quan (`aria-checked` theo `Task` server trả), khoá khi chưa có hạn chót / đang gửi; chưa cấp
// `calendar.events` thì thay công tắc bằng form kết nối. Lỗi → provider `notify` đúng một lần.
//
// Tên `.hook.test.tsx` (docs/07 "Hai tầng test"): tránh trùng tên gốc với một `.test.ts` sau này.
// Store demo là state cấp module nạp localStorage một lần → gieo ở `beforeAll`.
// Đường lỗi chỉ dùng 4xx (403 / 409): 5xx bị retry, test chập chờn.

vi.mock("next/navigation", () => nextNavigationMock());
// Chặn Prisma / next/server lọt vào graph jsdom; luật scope + `redirectTo` test ở `actions.test.ts`.
vi.mock("@/server/auth/actions", () => ({ connectGoogleCalendar: vi.fn(), connectGoogleCalendarEvents: vi.fn() }));

const STORAGE_KEY = "workspace-next:v1";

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
  dueDate: null as string | null,
  completedAt: null,
  addToCalendar: false,
  linkedFileIds: [] as string[],
  createdAt: "2026-11-27T08:00:00.000Z",
  updatedAt: "2026-11-27T08:00:00.000Z",
};
const FILE: WorkspaceFile = {
  id: "f1",
  name: "Brief.docx",
  kind: "doc",
  spaceId: "s1",
  projectId: null,
  modifiedAt: "2026-11-27T08:00:00.000Z",
  url: null,
};

const DEMO_STATE = {
  version: 1,
  spaces: [SPACE],
  projects: [PROJECT],
  tasks: [TASK],
  files: [FILE],
  activities: [],
} as WorkspaceState;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

type Handler = (url: string, init: RequestInit) => Response | Promise<Response | undefined> | undefined;

/** Server giả: 4 route GET đọc `db.tasks` (handler ghi có thể sửa), request ghi đi qua `handler`. */
function fakeServer(handler: Handler) {
  const db = { tasks: [{ ...TASK }] as (typeof TASK)[] };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    if (method === "GET") {
      if (url === "/api/spaces") return json({ data: [SPACE], error: null });
      if (url === "/api/projects") return json({ data: [PROJECT], error: null });
      if (url === "/api/tasks") return json({ data: db.tasks, error: null });
      if (url.startsWith("/api/activities")) return json({ data: [], error: null });
    }
    const response = await handler(url, init);
    if (response) return response;
    throw new Error(`Không có route giả cho ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const bodies = (method: string, url: string) =>
    fetchMock.mock.calls
      .filter(([u, i]) => (i?.method ?? "GET") === method && String(u) === url)
      .map(([, i]) => JSON.parse(String(i?.body)) as unknown);
  return { db, fetchMock, bodies };
}

/** PATCH /api/tasks/t1 thành công: gộp body vào `db.tasks` rồi trả bản ghi mới. */
function patchOk(db: { tasks: (typeof TASK)[] }): Handler {
  return (url, init) => {
    if (url !== "/api/tasks/t1" || init.method !== "PATCH") return undefined;
    db.tasks = db.tasks.map((t) => ({ ...t, ...(JSON.parse(String(init.body)) as object) }));
    return json({ data: db.tasks[0], error: null });
  };
}

function Drawer({ id }: { id: string }) {
  const { tasks } = useWorkspace();
  const task = tasks.find((t) => t.id === id);
  return task ? <TaskDrawer task={task} onClose={() => {}} /> : <p>không có công việc</p>;
}

function Kanban() {
  const { tasks, spaces, projects } = useWorkspace();
  return <TaskKanban tasks={tasks} spaces={spaces} projects={projects} selectedId={null} onOpen={() => {}} onCreate={() => {}} />;
}

beforeAll(() => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEMO_STATE));
});

describe("TaskDrawer · configured", () => {
  it("đổi trạng thái gửi PATCH /api/tasks/<id> với body { status }", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const select = await screen.findByLabelText("Trạng thái");
    await userEvent.selectOptions(select, "IN_PROGRESS");

    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ status: "IN_PROGRESS" }]));
    await waitFor(() => expect(screen.getByLabelText("Trạng thái")).toHaveValue("IN_PROGRESS"));
  });

  it("sửa tên rồi rời ô gửi PATCH { title }; đổi ưu tiên gửi PATCH { priority }", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const title = await screen.findByLabelText("Tên công việc");
    await userEvent.clear(title);
    await userEvent.type(title, "Kế hoạch quý 1");
    await userEvent.tab();
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ title: "Kế hoạch quý 1" }]));

    await userEvent.selectOptions(screen.getByLabelText("Ưu tiên"), "HIGH");
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toHaveLength(2));
    expect(server.bodies("PATCH", "/api/tasks/t1")[1]).toEqual({ priority: "HIGH" });
  });

  it("PATCH 409 → notify thông điệp API, ô trạng thái khớp lại server", async () => {
    fakeServer((url, init) =>
      url === "/api/tasks/t1" && init.method === "PATCH"
        ? json({ data: null, error: { message: "Công việc đã bị sửa ở nơi khác", code: "conflict" } }, 409)
        : undefined,
    );
    const { notify } = renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    await userEvent.selectOptions(await screen.findByLabelText("Trạng thái"), "DONE");

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Công việc đã bị sửa ở nơi khác"));
    await waitFor(() => expect(screen.getByLabelText("Trạng thái")).toHaveValue("TODO"));
  });

  it("PATCH 403 khi sửa mô tả → notify", async () => {
    fakeServer((url, init) =>
      url === "/api/tasks/t1" && init.method === "PATCH" ? json({ data: null, error: { message: "Không có quyền" } }, 403) : undefined,
    );
    const { notify } = renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    await userEvent.type(await screen.findByLabelText("Mô tả"), "Ghi chú");
    await userEvent.tab();

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền"));
  });

  it("PATCH tên bị 403 → ô Tên về lại giá trị server, rời ô lần nữa không gửi lại", async () => {
    const server = fakeServer((url, init) =>
      url === "/api/tasks/t1" && init.method === "PATCH" ? json({ data: null, error: { message: "Không có quyền" } }, 403) : undefined,
    );
    const { notify } = renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const title = await screen.findByLabelText("Tên công việc");
    await userEvent.clear(title);
    await userEvent.type(title, "Tên bị từ chối");
    await userEvent.tab();

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền"));
    await waitFor(() => expect(screen.getByLabelText("Tên công việc")).toHaveValue("Viết kế hoạch"));
    await userEvent.click(screen.getByLabelText("Tên công việc"));
    await userEvent.tab();
    expect(server.bodies("PATCH", "/api/tasks/t1")).toHaveLength(1);
  });

  it("gõ tiếp vào ô Tên trong lúc PATCH đang chờ → kết quả về không đè chữ mới (R20)", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const server = fakeServer((url, init) => {
      if (url !== "/api/tasks/t1" || init.method !== "PATCH") return undefined;
      return gate.then(() => json({ data: null, error: { message: "Không có quyền" } }, 403));
    });
    const { notify } = renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const title = await screen.findByLabelText("Tên công việc");
    await userEvent.clear(title);
    await userEvent.type(title, "Bản một");
    await userEvent.tab();
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ title: "Bản một" }]));
    await userEvent.type(screen.getByLabelText("Tên công việc"), " sửa tiếp");

    release();
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền"));
    // `saveAndCheck` trả kết quả sau refetch: chờ thêm để `saveText` chạy xong phần sau `await`.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByLabelText("Tên công việc")).toHaveValue("Bản một sửa tiếp");
  });

  it("tên / mô tả chỉ khác khoảng trắng → không PATCH; ô có maxLength theo validation", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const title = await screen.findByLabelText("Tên công việc");
    await userEvent.type(title, "   ");
    await userEvent.tab();
    await userEvent.type(screen.getByLabelText("Mô tả"), "  ");
    await userEvent.tab();

    expect(title).toHaveValue("Viết kế hoạch");
    expect(title).toHaveAttribute("maxLength", String(TASK_TITLE_MAX));
    expect(screen.getByLabelText("Mô tả")).toHaveAttribute("maxLength", String(TASK_DESCRIPTION_MAX));
    expect(server.fetchMock.mock.calls.filter(([, i]) => i?.method === "PATCH")).toHaveLength(0);
  });

  it("gõ năm từng phím (0002 → 0020 → 0202) không PATCH; ngày đầy đủ hợp lệ gửi đúng một PATCH", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const due = await screen.findByLabelText("Hạn chót");
    // Chuỗi `onChange` mà Chrome phát khi gõ năm bằng bàn phím vào ô date đã có ngày / tháng.
    for (const value of ["0002-05-01", "0020-05-01", "0202-05-01"]) fireEvent.change(due, { target: { value } });
    expect(due).toHaveValue("0202-05-01");
    fireEvent.change(due, { target: { value: "2026-05-01" } });

    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ dueDate: "2026-05-01" }]));
    fireEvent.blur(due);
    await waitFor(() => expect(screen.getByLabelText("Hạn chót")).toHaveValue("2026-05-01"));
    expect(server.bodies("PATCH", "/api/tasks/t1")).toHaveLength(1);
  });

  it("rời ô ngày khi năm còn dở → không PATCH, ô về giá trị đang lưu; xoá ngày gửi { dueDate: null }", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    server.db.tasks = [{ ...TASK, dueDate: "2026-04-30" }];
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const due = await screen.findByLabelText("Hạn chót");
    await waitFor(() => expect(due).toHaveValue("2026-04-30"));
    fireEvent.change(due, { target: { value: "0020-04-30" } });
    fireEvent.blur(due);
    expect(due).toHaveValue("2026-04-30");
    expect(server.fetchMock.mock.calls.filter(([, i]) => i?.method === "PATCH")).toHaveLength(0);

    fireEvent.change(due, { target: { value: "" } });
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ dueDate: null }]));
  });

  it("hiện công tắc lịch, vẫn ẩn phần tài liệu liên kết", async () => {
    const server = fakeServer(() => undefined);
    server.db.tasks = [{ ...TASK, dueDate: "2026-12-15" }];
    renderInShell(<Drawer id="t1" />, CONFIGURED);

    expect(await screen.findByRole("switch", { name: SWITCH_NAME })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Tài liệu liên kết/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Liên kết tài liệu trong không gian")).not.toBeInTheDocument();
  });
});

const SWITCH_NAME = "Đẩy hạn chót lên Google Calendar";
const CALENDAR_URL = "/api/tasks/t1/calendar";
const CONFIGURED: RenderInShellOptions = { isDemo: false, workspace: "api", calendarEventsConnected: true };

/** PUT / DELETE lịch thành công: đặt `addToCalendar` theo method rồi trả bản ghi mới. */
function calendarOk(db: { tasks: (typeof TASK)[] }, gate: Promise<void> = Promise.resolve()): Handler {
  return async (url, init) => {
    if (url !== CALENDAR_URL || (init.method !== "PUT" && init.method !== "DELETE")) return undefined;
    await gate;
    db.tasks = db.tasks.map((t) => ({ ...t, addToCalendar: init.method === "PUT" }));
    return json({ data: db.tasks[0], error: null });
  };
}

function calendarCalls(fetchMock: ReturnType<typeof fakeServer>["fetchMock"]) {
  return fetchMock.mock.calls.filter(([u]) => String(u) === CALENDAR_URL).map(([, i]) => ({ method: i?.method, body: i?.body }));
}

describe("TaskDrawer · configured · lịch", () => {
  it("chưa cấp calendar.events → form kết nối, không có công tắc", async () => {
    const server = fakeServer(() => undefined);
    server.db.tasks = [{ ...TASK, dueDate: "2026-12-15" }];
    renderInShell(<Drawer id="t1" />, { ...CONFIGURED, calendarEventsConnected: false });

    const connect = await screen.findByRole("button", { name: "Kết nối Google Calendar" });
    expect(screen.queryByRole("switch", { name: SWITCH_NAME })).not.toBeInTheDocument();
    expect(screen.getByText(/sự kiện cả ngày vào hạn chót/)).toBeInTheDocument();
    expect(screen.queryByText(/không tạo/)).not.toBeInTheDocument();
    const form = connect.closest("form");
    expect(form?.querySelector('input[type="hidden"][name="redirectTo"]')).toHaveValue("/");
  });

  it("chưa có hạn chót → công tắc bị khoá kèm câu Đặt hạn chót trước, bấm không gửi gì", async () => {
    const server = fakeServer(() => undefined);
    renderInShell(<Drawer id="t1" />, CONFIGURED);

    const toggle = await screen.findByRole("switch", { name: SWITCH_NAME });
    expect(toggle).toBeDisabled();
    expect(screen.getByText(/Đặt hạn chót trước/)).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(calendarCalls(server.fetchMock)).toEqual([]);
  });

  it("bật gửi PUT, công tắc khoá và giữ trạng thái server trong lúc chờ; tắt gửi DELETE", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const server = fakeServer((url, init) => calendarOk(server.db, gate)(url, init));
    server.db.tasks = [{ ...TASK, dueDate: "2026-12-15" }];
    renderInShell(<Drawer id="t1" />, CONFIGURED);

    const toggle = await screen.findByRole("switch", { name: SWITCH_NAME });
    expect(screen.getByText("Tạo sự kiện cả ngày vào hạn chót trên lịch chính.")).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-checked", "false");
    await userEvent.click(toggle);

    await waitFor(() => expect(calendarCalls(server.fetchMock)).toEqual([{ method: "PUT", body: undefined }]));
    expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeDisabled();
    expect(screen.getByRole("switch", { name: SWITCH_NAME })).toHaveAttribute("aria-checked", "false");

    release();
    await waitFor(() => expect(screen.getByRole("switch", { name: SWITCH_NAME })).toHaveAttribute("aria-checked", "true"));
    await waitFor(() => expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeEnabled());

    await userEvent.click(screen.getByRole("switch", { name: SWITCH_NAME }));
    await waitFor(() => expect(calendarCalls(server.fetchMock).map((c) => c.method)).toEqual(["PUT", "DELETE"]));
    await waitFor(() => expect(screen.getByRole("switch", { name: SWITCH_NAME })).toHaveAttribute("aria-checked", "false"));
  });

  it("PUT 409 no_due_date → toast đúng một lần, công tắc theo server, không refresh", async () => {
    const server = fakeServer((url, init) =>
      url === CALENDAR_URL && init.method === "PUT"
        ? json({ data: null, error: { message: "Công việc chưa có hạn chót", code: "no_due_date" } }, 409)
        : undefined,
    );
    server.db.tasks = [{ ...TASK, dueDate: "2026-12-15" }];
    const { notify, router } = renderInShell(<Drawer id="t1" />, CONFIGURED);

    await userEvent.click(await screen.findByRole("switch", { name: SWITCH_NAME }));

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Công việc chưa có hạn chót"));
    await waitFor(() => expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeEnabled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(notify).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("switch", { name: SWITCH_NAME })).toHaveAttribute("aria-checked", "false");
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("PUT 403 calendar_events_not_connected → toast một lần và router.refresh để cập nhật cờ quyền", async () => {
    const server = fakeServer((url, init) =>
      url === CALENDAR_URL && init.method === "PUT"
        ? json({ data: null, error: { message: "Chưa cấp quyền ghi lịch", code: "calendar_events_not_connected" } }, 403)
        : undefined,
    );
    server.db.tasks = [{ ...TASK, dueDate: "2026-12-15" }];
    const { notify, router } = renderInShell(<Drawer id="t1" />, CONFIGURED);

    await userEvent.click(await screen.findByRole("switch", { name: SWITCH_NAME }));

    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("Chưa cấp quyền ghi lịch");
    expect(screen.getByRole("switch", { name: SWITCH_NAME })).toHaveAttribute("aria-checked", "false");
  });

  it("action setTaskCalendar ném → công tắc hết khoá, lỗi vẫn lan ra không bị nuốt (R7)", async () => {
    const error = new Error("setTaskCalendar ném");
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const setTaskCalendar = vi.fn(() => gate.then(() => Promise.reject(error)));
    const value: WorkspaceContextValue = {
      state: { ...DEMO_STATE, tasks: [{ ...TASK, dueDate: "2026-12-15" }] } as WorkspaceState,
      actions: { ...demoWorkspaceActions, setTaskCalendar },
      capabilities: API_CAPABILITIES,
    };
    // `void toggle()` → lỗi lan thành unhandled rejection; tạm thay listener của vitest để bắt đúng lỗi này.
    const vitestListeners = process.listeners("unhandledRejection");
    const rejections: unknown[] = [];
    process.removeAllListeners("unhandledRejection");
    process.on("unhandledRejection", (reason) => rejections.push(reason));
    try {
      const ui = (
        <WorkspaceContext.Provider value={value}>
          <Drawer id="t1" />
        </WorkspaceContext.Provider>
      );
      // Dữ liệu có sẵn → công tắc treo ở `useViewer()` ngay lượt đầu: cần `act` được await.
      await renderSuspendedInShell(ui, { ...CONFIGURED, workspace: "none" });
      await userEvent.click(await screen.findByRole("switch", { name: SWITCH_NAME }));
      await waitFor(() => expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeDisabled());

      release();
      await waitFor(() => expect(rejections).toEqual([error]));
      await waitFor(() => expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeEnabled());
      expect(setTaskCalendar).toHaveBeenCalledTimes(1);
    } finally {
      process.removeAllListeners("unhandledRejection");
      for (const listener of vitestListeners) process.on("unhandledRejection", listener);
    }
  });
});

describe("TaskDrawer · demo", () => {
  it("vẫn có công tắc lịch và phần tài liệu liên kết, không gọi API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    // Công tắc lịch gọi `useViewer()` → treo ngay lượt đầu khi store demo đã sẵn: cần `act` được await.
    await renderSuspendedInShell(<Drawer id="t1" />);

    expect(await screen.findByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Tài liệu liên kết/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Liên kết tài liệu trong không gian")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("công tắc lịch không khoá dù chưa có hạn chót, bật / tắt chỉ đổi cờ cục bộ, chú thích nói rõ demo", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    // Công tắc lịch gọi `useViewer()` → treo ngay lượt đầu khi store demo đã sẵn: cần `act` được await.
    await renderSuspendedInShell(<Drawer id="t1" />);

    const toggle = await screen.findByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" });
    expect(screen.getByText("Chế độ demo: chỉ lưu cờ, không tạo sự kiện thật.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Kết nối Google Calendar" })).not.toBeInTheDocument();
    expect(toggle).toBeEnabled();
    const before = toggle.getAttribute("aria-checked");
    await userEvent.click(toggle);
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" })).toHaveAttribute(
        "aria-checked",
        before === "true" ? "false" : "true",
      ),
    );
    await userEvent.click(screen.getByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" }));
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" })).toHaveAttribute("aria-checked", String(before)),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("TaskKanban · configured", () => {
  it("thả thẻ vào cột Xong gửi PATCH { status: DONE }", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Kanban />, { isDemo: false, workspace: "api" });

    await screen.findByRole("button", { name: "Viết kế hoạch" });
    fireEvent.drop(screen.getByRole("region", { name: "Cột Xong" }), { dataTransfer: { getData: () => "t1" } });

    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ status: "DONE" }]));
  });
});
