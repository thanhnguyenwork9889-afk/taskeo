import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { DriveFileItem, TaskFileItem, WorkspaceFile, WorkspaceState } from "@/shared/types/types";
import { TASK_DESCRIPTION_MAX, TASK_TITLE_MAX } from "@/shared/schemas/validation";
import { actionOk, API_CAPABILITIES, DEMO_CAPABILITIES, WorkspaceContext, type WorkspaceContextValue } from "@/modules/workspace/store/workspace-context";
import { demoWorkspaceActions, useWorkspace } from "@/modules/workspace/store/workspace-store";
import { PICKER_TOKEN_PATH } from "@/modules/docs/services/attach-doc-api";
import { deferred, PICKER_TOKEN_BODY, resetFakePicker } from "@/test/fake-picker";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell, renderSuspendedInShell, type RenderInShellOptions } from "@/test/render";
import { clearTaskDrafts } from "../services/text-drafts";
import { TaskDrawer } from "./task-drawer";
import { API_READ_TIMEOUT_MS, WORKSPACE_WRITE_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { TaskKanban } from "./task-kanban";

// Chỗ ghi công việc ở trang /tasks (T029 · P6): drawer và kanban gọi `useWorkspaceActions()`.
// Configured (`workspace: "api"`): mỗi thao tác phải thành đúng request PATCH /api/tasks/<id>;
// lỗi ghi → `notify` (provider truyền `onError`), màn hình khớp lại server. Drawer ẩn phần tài liệu
// liên kết cũ (lưu `linkedFileIds`) khi `capabilities.taskFileLinks` tắt, thay bằng `TaskFilesSection`
// (T033 · P7: GET / POST / DELETE /api/tasks/<id>/files, ô chọn file Drive của không gian), demo giữ nguyên.
//
// Công tắc lịch (T030 · P6): configured gửi PUT / DELETE /api/tasks/<id>/calendar, **không** lạc
// quan (`aria-checked` theo `Task` server trả), khoá khi chưa có hạn chót / đang gửi; chưa cấp
// `calendar.events` thì thay công tắc bằng form kết nối. Lỗi → provider `notify` đúng một lần.
//
// Tên `.hook.test.tsx` (docs/07 "Hai tầng test"): tránh trùng tên gốc với một `.test.ts` sau này.
// Store demo là state cấp module nạp localStorage một lần → gieo ở `beforeAll`.
// Đường lỗi chỉ dùng 4xx (403 / 409): 5xx bị retry, test chập chờn.

vi.mock("next/navigation", () => nextNavigationMock());
// Picker giả (T033 · R1): nạp script resolve ngay, `openPicker` giữ callback; token đi qua `fakeServer`.
vi.mock("@/modules/docs/services/google-picker", async (importActual) => {
  const { fakeGooglePickerModule } = await import("@/test/fake-picker");
  return fakeGooglePickerModule(await importActual());
});
// Chặn Prisma / next/server lọt vào graph jsdom; luật scope + `redirectTo` test ở `actions.test.ts`.
vi.mock("@/modules/auth/services/actions", () => ({
  connectGoogleCalendar: vi.fn(),
  connectGoogleCalendarEvents: vi.fn(),
  connectGoogleDrive: vi.fn(),
}));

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

const TASK_FILES_URL = "/api/tasks/t1/files";
const LINKED: TaskFileItem = {
  driveFileId: "drivefile_0001",
  name: "Kế hoạch quý",
  kind: "doc",
  url: "https://docs.google.com/document/d/drivefile_0001/edit",
  createdAt: "2026-12-01T09:00:00.000Z",
};
const LINKED_NO_URL: TaskFileItem = { driveFileId: "drivefile_0002", name: "Bảng ngân sách", kind: "sheet", url: null, createdAt: LINKED.createdAt };

function driveFile(id: string, name: string): DriveFileItem {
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

interface FakeDb {
  tasks: (typeof TASK)[];
  /** `GET /api/tasks/t1/files`; `taskFilesStatus` khác 200 → trả lỗi thay cho danh sách. */
  taskFiles: TaskFileItem[];
  taskFilesStatus: 200 | 403;
  /** `GET /api/files?spaceId=s1`; `driveFilesStatus` khác 200 → trả lỗi. */
  driveFiles: DriveFileItem[];
  driveFilesStatus: 200 | 403;
}

function readRoute(db: FakeDb, url: string): Response | undefined {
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

/** POST / DELETE /api/tasks/t1/files: sửa `db.taskFiles` và `linkedFileIds` như server thật. */
function taskFileWriteRoute(db: FakeDb, url: string, init: RequestInit): Response | undefined {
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

/**
 * Server giả: các route GET đọc `db` (workspace, file của công việc, file Drive của không gian), POST / DELETE
 * file của công việc sửa `db`; request ghi khác đi qua `handler`.
 */
function fakeServer(handler: Handler) {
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

/** PATCH /api/tasks/t1 thành công: gộp body vào `db.tasks` rồi trả bản ghi mới. */
function patchOk(db: FakeDb): Handler {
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

// Kho bản nháp sống ngoài component: dọn để test sau không thừa hưởng chữ chưa lưu.
afterEach(clearTaskDrafts);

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

  // Mất mạng thật: cả PATCH lẫn GET tải lại đều hỏng, nên cache vẫn mang bản lạc quan của chữ chưa lưu.
  function offlineServer() {
    const network = { offline: false };
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    // Chặn ngay ở `fetch`: `fakeServer` trả GET trước khi gọi handler.
    const respond = server.fetchMock.getMockImplementation();
    if (!respond) throw new Error("fakeServer không có fetch giả");
    server.fetchMock.mockImplementation(async (url, init) => {
      if (network.offline) throw new TypeError("Failed to fetch");
      return respond(url, init);
    });
    return { server, network };
  }

  it("mất mạng khi sửa mô tả → giữ chữ, báo dưới ô; đóng ngăn mở lại vẫn còn; Thử lại gửi đúng chữ đó một lần (TC43)", async () => {
    const { server, network } = offlineServer();
    const user = userEvent.setup();
    const view = renderInShell(<Drawer id="t1" />, CONFIGURED);

    const input = await screen.findByLabelText("Mô tả");
    network.offline = true;
    await user.type(input, "Ghi chú dài");
    await user.tab();
    expect(await screen.findByText(/Chưa lưu được/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(input).toHaveValue("Ghi chú dài");
    expect(input).toHaveAttribute("aria-invalid", "true");

    network.offline = false;
    view.unmount();
    renderInShell(<Drawer id="t1" />, CONFIGURED);
    expect(await screen.findByLabelText("Mô tả")).toHaveValue("Ghi chú dài");

    // Chỉ bấm vào rồi rời ô thì không gửi: có thể đè giá trị mới hơn từ thiết bị khác.
    const before = server.bodies("PATCH", "/api/tasks/t1").length;
    await user.click(screen.getByLabelText("Mô tả"));
    await user.tab();
    expect(server.bodies("PATCH", "/api/tasks/t1")).toHaveLength(before);

    await user.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1").slice(before)).toEqual([{ description: "Ghi chú dài" }]));
    await waitFor(() => expect(screen.queryByText(/Chưa lưu được/)).not.toBeInTheDocument());
    expect(screen.getByLabelText("Mô tả")).toHaveValue("Ghi chú dài");
    expect(screen.getByLabelText("Mô tả")).toHaveFocus();
  });

  it.each([
    ["chuột", false],
    ["bàn phím", true],
  ])("bản nháp hỏng mà server có giá trị khác → Dùng bản đã lưu (%s) bỏ bản nháp, không gửi gì (TC43)", async (_how, byKeyboard) => {
    const { server, network } = offlineServer();
    const user = userEvent.setup();
    const view = renderInShell(<Drawer id="t1" />, CONFIGURED);

    const input = await screen.findByLabelText("Mô tả");
    const saved = (input as HTMLTextAreaElement).value;
    network.offline = true;
    await user.type(input, "Bản nháp cũ");
    await user.tab();
    await screen.findByText(/Chưa lưu được/, {}, { timeout: 4000 });
    // Còn offline: chưa biết server đang có gì nên không mời "dùng bản đã lưu".
    expect(screen.queryByRole("button", { name: "Dùng bản đã lưu" })).not.toBeInTheDocument();

    network.offline = false;
    view.unmount();
    renderInShell(<Drawer id="t1" />, CONFIGURED);
    const before = server.bodies("PATCH", "/api/tasks/t1").length;
    // Gõ thêm rồi mới bấm: rời ô sang nút không được lưu chữ đang gõ đè lên bản của server.
    const discard = await screen.findByRole("button", { name: "Dùng bản đã lưu" });
    await user.type(screen.getByLabelText("Mô tả"), " sửa thêm");
    if (byKeyboard) {
      await user.tab();
      await user.tab();
      expect(discard).toHaveFocus();
      await user.keyboard("{Enter}");
    } else {
      await user.click(discard);
    }

    expect(screen.getByLabelText("Mô tả")).toHaveValue(saved);
    expect(screen.queryByText(/Chưa lưu được/)).not.toBeInTheDocument();
    expect(server.bodies("PATCH", "/api/tasks/t1")).toHaveLength(before);
  });

  it("gõ tiếp khi lần lưu đang hỏng → vẫn báo, giữ chữ mới; rời ô gửi chữ mới (TC43)", async () => {
    const { server, network } = offlineServer();
    const user = userEvent.setup();
    renderInShell(<Drawer id="t1" />, CONFIGURED);

    const input = await screen.findByLabelText("Mô tả");
    network.offline = true;
    await user.type(input, "Một");
    await user.tab();
    await user.type(input, " hai");
    expect(await screen.findByText(/Chưa lưu được/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(input).toHaveValue("Một hai");

    network.offline = false;
    // Sang nút Thử lại thì chưa gửi; rời hẳn khỏi ô và nút mới gửi.
    await user.tab();
    expect(within(screen.getByText(/Chưa lưu được/)).getByRole("button", { name: "Thử lại" })).toHaveFocus();
    expect(input).toHaveValue("Một hai");
    await user.tab();
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1").at(-1)).toEqual({ description: "Một hai" }));
    await waitFor(() => expect(screen.queryByText(/Chưa lưu được/)).not.toBeInTheDocument());
    expect(input).toHaveValue("Một hai");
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

  it("hiện công tắc lịch và phần tài liệu liên kết theo API (không phải ô của demo)", async () => {
    const server = fakeServer(() => undefined);
    server.db.tasks = [{ ...TASK, dueDate: "2026-12-15" }];
    renderInShell(<Drawer id="t1" />, CONFIGURED);

    expect(await screen.findByRole("switch", { name: SWITCH_NAME })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /Tài liệu liên kết/ })).toBeInTheDocument();
    expect(await screen.findByText("Chưa gắn tài liệu nào.")).toBeInTheDocument();
    // Store demo có "Brief.docx" chưa gắn: ô của `LinkedFiles` không được lọt vào configured.
    expect(screen.queryByRole("option", { name: "Brief.docx" })).not.toBeInTheDocument();
    expect(server.calls("GET", (u) => u === TASK_FILES_URL)).toHaveLength(1);
  });
});

const DRIVE_READY: RenderInShellOptions = { isDemo: false, workspace: "api", driveConnected: true };
const SELECT_NAME = "Liên kết tài liệu trong không gian";
const DRIVE_FILES_URL = (u: string) => u.startsWith("/api/files");

describe("TaskDrawer · configured · tài liệu liên kết", () => {
  it("hiện đủ file đã gắn: có url → liên kết mở tab mới an toàn, url null → chỉ chữ; ô chọn bỏ file đã gắn", async () => {
    const server = fakeServer(() => undefined);
    server.db.taskFiles = [LINKED, LINKED_NO_URL];
    server.db.driveFiles = [driveFile(LINKED.driveFileId, LINKED.name), driveFile("drivefile_0003", "Lịch nội dung")];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);

    const link = await screen.findByRole("link", { name: LINKED.name });
    expect(link).toHaveAttribute("href", LINKED.url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(LINKED_NO_URL.name)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: LINKED_NO_URL.name })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Tài liệu liên kết/ })).toHaveTextContent("2");

    await screen.findByRole("option", { name: "Lịch nội dung" });
    const options = within(screen.getByLabelText(SELECT_NAME)).getAllByRole("option").map((o) => o.textContent);
    expect(options).not.toContain(LINKED.name);
    expect(server.calls("GET", (u) => u === "/api/files?spaceId=s1")).toHaveLength(1);
  });

  it("chọn file trong ô → đúng một POST { driveFileId }, file chuyển sang danh sách và rời ô chọn", async () => {
    const server = fakeServer(() => undefined);
    server.db.driveFiles = [driveFile("drivefile_0003", "Lịch nội dung")];
    const { notify } = renderInShell(<Drawer id="t1" />, DRIVE_READY);

    await screen.findByRole("option", { name: "Lịch nội dung" });
    await userEvent.selectOptions(screen.getByLabelText(SELECT_NAME), "drivefile_0003");

    await waitFor(() => expect(server.bodies("POST", TASK_FILES_URL)).toEqual([{ driveFileId: "drivefile_0003" }]));
    expect(await screen.findByRole("link", { name: "Lịch nội dung" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("option", { name: "Lịch nội dung" })).not.toBeInTheDocument());
    expect(notify).toHaveBeenCalledWith("Đã gắn “Lịch nội dung”");
    expect(server.bodies("POST", TASK_FILES_URL)).toHaveLength(1);
  });

  it("file đã gắn có lối tắt tới nó đã mất file gốc trong danh sách không gian → nhãn File gốc đã bị xoá, không còn liên kết (T083)", async () => {
    const server = fakeServer(() => undefined);
    server.db.taskFiles = [LINKED, LINKED_NO_URL];
    server.db.driveFiles = [
      { ...driveFile("shortcut_0009", "Lối tắt tới file đã xoá"), shortcut: true, url: LINKED.url, targetMissing: true },
    ];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);

    await screen.findByText(LINKED.name);
    await screen.findByText("File gốc đã bị xoá");
    expect(screen.queryByRole("link", { name: LINKED.name })).not.toBeInTheDocument();
    expect(screen.getAllByText("File gốc đã bị xoá")).toHaveLength(1);
    // Vẫn bỏ gắn được để dọn.
    expect(screen.getByRole("button", { name: `Bỏ liên kết ${LINKED.name}` })).toBeEnabled();
  });

  it("lối tắt không suy được id đích vẫn có trong ô chọn; chọn thì POST bằng id của chính lối tắt (T079 R13)", async () => {
    const server = fakeServer(() => undefined);
    // Lối tắt có url hỏng nên `driveTargetId` trả null: UI không loại, quyết định thuộc về server.
    server.db.driveFiles = [{ ...driveFile("shortcut_0007", "Lối tắt lạ"), shortcut: true, url: "https://example.invalid/x" }];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);

    await screen.findByRole("option", { name: "Lối tắt lạ" });
    await userEvent.selectOptions(screen.getByLabelText(SELECT_NAME), "shortcut_0007");

    await waitFor(() => expect(server.bodies("POST", TASK_FILES_URL)).toEqual([{ driveFileId: "shortcut_0007" }]));
  });

  it("bấm X → đúng một DELETE /api/tasks/t1/files/<id file đích>, file biến khỏi danh sách", async () => {
    const server = fakeServer(() => undefined);
    server.db.taskFiles = [LINKED];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);

    await userEvent.click(await screen.findByRole("button", { name: `Bỏ liên kết ${LINKED.name}` }));

    await waitFor(() => expect(screen.queryByRole("link", { name: LINKED.name })).not.toBeInTheDocument());
    expect(server.calls("DELETE", () => true).map(([u]) => String(u))).toEqual([`${TASK_FILES_URL}/${LINKED.driveFileId}`]);
  });

  it("chưa kết nối Drive: vẫn xem và bỏ gắn được, có lời mời kết nối, không gọi GET /api/files", async () => {
    const server = fakeServer(() => undefined);
    server.db.taskFiles = [LINKED];
    renderInShell(<Drawer id="t1" />, { ...DRIVE_READY, driveConnected: false });

    expect(await screen.findByRole("link", { name: LINKED.name })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kết nối Google Drive" })).toBeInTheDocument();
    expect(screen.queryByLabelText(SELECT_NAME)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Chọn từ Google Drive" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: `Bỏ liên kết ${LINKED.name}` }));
    await waitFor(() => expect(screen.queryByRole("link", { name: LINKED.name })).not.toBeInTheDocument());
    expect(server.calls("DELETE", () => true)).toHaveLength(1);
    expect(server.calls("GET", DRIVE_FILES_URL)).toHaveLength(0);
  });

  it("GET file của công việc 403 → khối lỗi tiếng Việt, Thử lại tải lại và hiện danh sách", async () => {
    const server = fakeServer(() => undefined);
    server.db.taskFilesStatus = 403;
    renderInShell(<Drawer id="t1" />, DRIVE_READY);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Taskeo chưa có quyền với Google Drive");
    expect(alert).not.toHaveTextContent("lỗi kỹ thuật");

    server.db.taskFilesStatus = 200;
    server.db.taskFiles = [LINKED];
    await userEvent.click(within(alert).getByRole("button", { name: "Thử lại" }));

    expect(await screen.findByRole("link", { name: LINKED.name })).toBeInTheDocument();
    expect(server.calls("GET", (u) => u === TASK_FILES_URL)).toHaveLength(2);
  });

  it("GET file của công việc treo → quá hạn hiện khối lỗi + Thử lại, không kẹt khung chờ (T042 · P4)", async () => {
    // Chỉ hẹn giờ của hạn đọc chạy ngay; mọi `setTimeout` khác giữ nguyên độ trễ.
    const original = globalThis.setTimeout;
    const timeoutSpy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, ms?: number) =>
      original(run, ms === API_READ_TIMEOUT_MS ? 0 : ms)) as typeof setTimeout);
    try {
      const server = fakeServer(() => undefined);
      // GET danh sách treo tới khi signal abort rồi reject bằng lý do của signal; request khác qua server giả.
      const hanging = vi.fn((init: RequestInit) => {
        const { signal } = init;
        return new Promise<Response>((_, reject) => {
          if (!signal) return;
          if (signal.aborted) return reject(signal.reason);
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      });
      vi.stubGlobal("fetch", (input: RequestInfo | URL, init: RequestInit = {}) =>
        String(input) === TASK_FILES_URL && (init.method ?? "GET") === "GET" ? hanging(init) : server.fetchMock(input, init),
      );
      renderInShell(<Drawer id="t1" />, { ...DRIVE_READY, driveConnected: false });

      // Quá hạn phía client không thử lại (T042 · P6) → khối lỗi hiện ngay sau lần gọi đầu.
      const retry = await screen.findByRole("button", { name: "Thử lại" }, { timeout: 3000 });
      const alert = retry.closest("[role=alert]");
      expect(alert).toHaveTextContent("Tải tài liệu liên kết quá lâu. Thử lại sau giây lát.");
      expect(screen.queryByRole("status", { name: "Đang tải tài liệu" })).not.toBeInTheDocument();
      expect(hanging).toHaveBeenCalledTimes(1);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it("Picker đang nạp / đang chọn → ô chọn và nút X khoá, section aria-busy (R1)", async () => {
    resetFakePicker();
    vi.stubGlobal("google", { picker: {} });
    const token = deferred<Response>();
    const server = fakeServer((url) => (url.startsWith(PICKER_TOKEN_PATH) ? token.promise : undefined));
    server.db.taskFiles = [LINKED];
    server.db.driveFiles = [driveFile("drivefile_0003", "Lịch nội dung")];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);

    await screen.findByRole("option", { name: "Lịch nội dung" });
    const section = screen.getByRole("heading", { name: /Tài liệu liên kết/ }).closest("section");
    expect(section).not.toHaveAttribute("aria-busy");
    await userEvent.click(screen.getByRole("button", { name: "Chọn từ Google Drive" }));

    expect(await screen.findByRole("button", { name: "Đang mở Google Drive…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Hủy" })).toBeEnabled();
    expect(screen.getByLabelText(SELECT_NAME)).toBeDisabled();
    expect(screen.getByRole("button", { name: `Bỏ liên kết ${LINKED.name}` })).toBeDisabled();
    expect(section).toHaveAttribute("aria-busy", "true");

    token.resolve(json(PICKER_TOKEN_BODY));
    expect(await screen.findByRole("button", { name: "Đang chọn file trên Google Drive…" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Hủy" })).not.toBeInTheDocument();
    expect(screen.getByLabelText(SELECT_NAME)).toBeDisabled();
    expect(screen.getByRole("button", { name: `Bỏ liên kết ${LINKED.name}` })).toBeDisabled();
    expect(section).toHaveAttribute("aria-busy", "true");
  });

  it("đang gắn từ ô chọn → nút Chọn từ Google Drive khoá đến khi xong (R1)", async () => {
    const post = deferred<Response>();
    const server = fakeServer((url, init) => (url === TASK_FILES_URL && init.method === "POST" ? post.promise : undefined));
    server.db.driveFiles = [driveFile("drivefile_0003", "Lịch nội dung")];
    renderInShell(<Drawer id="t1" />, DRIVE_READY);

    await screen.findByRole("option", { name: "Lịch nội dung" });
    await userEvent.selectOptions(screen.getByLabelText(SELECT_NAME), "drivefile_0003");

    await waitFor(() => expect(screen.getByRole("button", { name: "Chọn từ Google Drive" })).toBeDisabled());
    expect(screen.getByRole("heading", { name: /Tài liệu liên kết/ }).closest("section")).toHaveAttribute("aria-busy", "true");
    post.resolve(json({ data: { file: { ...LINKED, driveFileId: "drivefile_0003", name: "Lịch nội dung" } }, error: null }, 201));
    await waitFor(() => expect(screen.getByRole("button", { name: "Chọn từ Google Drive" })).toBeEnabled());
  });

  it("GET /api/files 403 → câu ngắn thay ô chọn, nút Chọn từ Google Drive vẫn bấm được", async () => {
    const server = fakeServer(() => undefined);
    server.db.driveFilesStatus = 403;
    renderInShell(<Drawer id="t1" />, DRIVE_READY);

    expect(await screen.findByText(/Không tải được danh sách tài liệu của không gian/)).toBeInTheDocument();
    expect(screen.queryByLabelText(SELECT_NAME)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chọn từ Google Drive" })).toBeEnabled();
    expect(screen.queryByText(/lỗi kỹ thuật/)).not.toBeInTheDocument();
  });
});

const SWITCH_NAME = "Đẩy hạn chót lên Google Calendar";
const CALENDAR_URL = "/api/tasks/t1/calendar";
const CONFIGURED: RenderInShellOptions = { isDemo: false, workspace: "api", calendarEventsConnected: true };

/** PUT / DELETE lịch thành công: đặt `addToCalendar` theo method rồi trả bản ghi mới. */
function calendarOk(db: FakeDb, gate: Promise<void> = Promise.resolve()): Handler {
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

// F1 (T041 · P2): hai section anh em (lịch / tài liệu) từng cùng `key={task.id}` → React báo
// "Encountered two children with the same key" mỗi lần drawer render ở configured.
// TASK_2 phải có dueDate: không có hạn thì công tắc lịch luôn khoá, `waitFor(toBeEnabled)` ở ca 2 sẽ không bao giờ qua.
const TASK_2 = { ...TASK, id: "t2", title: "Chốt ngân sách", dueDate: "2026-12-20" };
const LINKED_T2: TaskFileItem = { ...LINKED, driveFileId: "drivefile_0009", name: "Ngân sách 2027", url: null };

describe("TaskDrawer · configured · key của section (T041 · F1)", () => {
  it("render drawer configured không có console.error nào (gồm cảnh báo trùng key)", async () => {
    const errors = vi.spyOn(console, "error");
    try {
      const server = fakeServer(() => undefined);
      server.db.taskFiles = [LINKED];
      renderInShell(<Drawer id="t1" />, { ...CONFIGURED, driveConnected: true });

      expect(await screen.findByRole("link", { name: LINKED.name })).toBeInTheDocument();
      expect(await screen.findByRole("switch", { name: SWITCH_NAME })).toBeInTheDocument();
      // Không dò câu chữ của React (đổi câu thì test xanh giả, T126 · R7): mọi `console.error` đều là lỗi ở drawer này.
      expect(errors.mock.calls).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });

  it("đổi công việc → section lịch remount (công tắc không kẹt theo PUT cũ), section tài liệu hiện file của việc mới", async () => {
    const errors = vi.spyOn(console, "error");
    try {
      // Cố ý treo PUT lịch của t1 mãi để công tắc t1 kẹt ở "đang gửi"; RTL unmount + unstubGlobals dọn sau test.
      const gate = new Promise<void>(() => {});
      const server = fakeServer((url, init) => {
        if (url === "/api/tasks/t2/files" && (init.method ?? "GET") === "GET") return json({ data: { files: [LINKED_T2] }, error: null });
        return calendarOk(server.db, gate)(url, init);
      });
      server.db.tasks = [{ ...TASK, dueDate: "2026-12-15" }, TASK_2];
      server.db.taskFiles = [LINKED];
      const { rerender } = renderInShell(<Drawer id="t1" />, { ...CONFIGURED, driveConnected: true });

      await screen.findByRole("link", { name: LINKED.name });
      await userEvent.click(await screen.findByRole("switch", { name: SWITCH_NAME }));
      await waitFor(() => expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeDisabled());

      rerender(<Drawer id="t2" />);

      expect(await screen.findByText(LINKED_T2.name)).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: LINKED.name })).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeEnabled());
      expect(screen.getByLabelText("Tên công việc")).toHaveValue("Chốt ngân sách");
      // Không dò câu chữ của React (đổi câu thì test xanh giả, T126 · R7): mọi `console.error` đều là lỗi ở drawer này.
      expect(errors.mock.calls).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });
});

describe("TaskDrawer · demo", () => {
  it("vẫn có công tắc lịch và phần tài liệu liên kết cũ, không gọi API (không có /api/tasks/*/files)", async () => {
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

describe("TaskDrawer · câu mô tả gửi updateTask (T040 · P3)", () => {
  it("đổi dự án / bỏ dự án / ưu tiên gửi đúng câu taskUpdateMessage như trước", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const updateTask = vi.fn(async () => actionOk({ ...TASK } as WorkspaceState["tasks"][number]));
    const value: WorkspaceContextValue = {
      state: { ...DEMO_STATE, tasks: [{ ...TASK, projectId: "p1" }] } as WorkspaceState,
      actions: { ...demoWorkspaceActions, updateTask },
      capabilities: DEMO_CAPABILITIES,
    };
    const ui = (
      <WorkspaceContext.Provider value={value}>
        <Drawer id="t1" />
      </WorkspaceContext.Provider>
    );
    await renderSuspendedInShell(ui, { workspace: "none" });

    const project = await screen.findByLabelText("Dự án");
    fireEvent.change(project, { target: { value: "" } });
    fireEvent.change(project, { target: { value: "p1" } });
    fireEvent.change(screen.getByLabelText("Ưu tiên"), { target: { value: "URGENT" } });

    expect(updateTask.mock.calls).toEqual([
      ["t1", { projectId: null }, "Bỏ gắn dự án"],
      ["t1", { projectId: "p1" }, "Chuyển đến dự án Ra mắt"],
      ["t1", { priority: "URGENT" }, "Đặt ưu tiên: Khẩn cấp"],
    ]);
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

describe("TaskDrawer · xoá công việc (T129 · lỗi 3)", () => {
  function deleteOk(db: FakeDb, status = 204): Handler {
    return (url, init) => {
      if (url !== "/api/tasks/t1" || init.method !== "DELETE") return undefined;
      if (status !== 204) return json({ data: null, error: { message: "lỗi kỹ thuật", code: "forbidden" } }, status);
      db.tasks = [];
      return new Response(null, { status: 204 });
    };
  }

  async function openDialog() {
    await userEvent.click(await screen.findByRole("button", { name: "Xoá công việc" }));
    return screen.getByRole("dialog", { name: "Xoá công việc?" });
  }

  it("xác nhận thì gửi DELETE /api/tasks/<id>, bỏ công việc và báo đã xoá", async () => {
    const server = fakeServer((url, init) => deleteOk(server.db)(url, init));
    const { notify } = renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const dialog = await openDialog();
    expect(dialog).not.toHaveTextContent("Google Calendar");
    // Ngoài `aside` `sticky`, nếu không sidebar / thanh đáy đè lên hộp thoại.
    expect(screen.getByRole("complementary", { name: "Chi tiết công việc" })).not.toContainElement(dialog);
    expect(dialog).toHaveTextContent("Viết kế hoạch");
    expect(server.calls("DELETE", (url) => url === "/api/tasks/t1")).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole("button", { name: "Xoá công việc" }));

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Đã xoá công việc “Viết kế hoạch”."));
    expect(server.calls("DELETE", (url) => url === "/api/tasks/t1")).toHaveLength(1);
    expect(await screen.findByText("không có công việc")).toBeInTheDocument();
  });

  it("công việc đang đẩy lên lịch thì hộp thoại báo sự kiện cũng bị xoá", async () => {
    const server = fakeServer(() => undefined);
    server.db.tasks = [{ ...TASK, dueDate: "2026-12-05", addToCalendar: true }];
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    expect(await openDialog()).toHaveTextContent("Sự kiện trên Google Calendar của công việc này cũng sẽ được xoá.");
  });

  it("bấm Hủy thì không gửi gì", async () => {
    const server = fakeServer(() => undefined);
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("button", { name: "Hủy" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(server.calls("DELETE", () => true)).toHaveLength(0);
  });

  it("server từ chối thì giữ công việc, giữ hộp thoại, không đóng ngăn", async () => {
    const server = fakeServer((url, init) => deleteOk(server.db, 403)(url, init));
    const { notify } = renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("button", { name: "Xoá công việc" }));

    await waitFor(() => expect(notify).toHaveBeenCalled());
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Xoá công việc" })).toBeEnabled());
    expect(dialog).toBeInTheDocument();
    expect(screen.getByLabelText("Tên công việc")).toHaveValue("Viết kế hoạch");
  });

  it("quá hạn phía client thì hiện câu báo ngay trong hộp thoại", async () => {
    // Server không trả lời: chỉ huỷ khi hạn ghi của client hết.
    fakeServer((url, init) =>
      init.method === "DELETE"
        ? new Promise<Response>((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)))
        : undefined,
    );
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });
    const dialog = await openDialog();

    vi.useFakeTimers();
    try {
      fireEvent.click(within(dialog).getByRole("button", { name: "Xoá công việc" }));
      await act(() => vi.advanceTimersByTimeAsync(WORKSPACE_WRITE_TIMEOUT_MS + 1_000));
      expect(within(dialog).getByRole("alert")).toHaveTextContent("Máy chủ phản hồi quá lâu");
    } finally {
      vi.useRealTimers();
    }
  });

  it("demo: xác nhận thì công việc biến khỏi store", async () => {
    renderInShell(<Drawer id="t1" />);

    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("button", { name: "Xoá công việc" }));

    expect(await screen.findByText("không có công việc")).toBeInTheDocument();
  });
});
