import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { WorkspaceFile, WorkspaceState } from "@/domain/types";
import { useWorkspace } from "@/store/workspace-store";
import { renderInShell } from "@/test/render";
import { TaskDrawer } from "./task-drawer";
import { TaskKanban } from "./task-kanban";

// Chỗ ghi công việc ở trang /tasks (T029 · P6): drawer và kanban gọi `useWorkspaceActions()`.
// Configured (`workspace: "api"`): mỗi thao tác phải thành đúng request PATCH /api/tasks/<id>;
// lỗi ghi → `notify` (provider truyền `onError`), màn hình khớp lại server. Drawer ẩn công tắc lịch
// và phần tài liệu liên kết khi API chưa lưu được hai trường đó (`capabilities`), demo giữ nguyên.
//
// Tên `.hook.test.tsx` (docs/07 "Hai tầng test"): tránh trùng tên gốc với một `.test.ts` sau này.
// Store demo là state cấp module nạp localStorage một lần → gieo ở `beforeAll`.
// Đường lỗi chỉ dùng 4xx (403 / 409): 5xx bị retry, test chập chờn.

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
  dueDate: null,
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

type Handler = (url: string, init: RequestInit) => Response | Promise<Response> | undefined;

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

  it("ẩn công tắc lịch và phần tài liệu liên kết", async () => {
    fakeServer(() => undefined);
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    await screen.findByLabelText("Trạng thái");
    expect(screen.queryByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Tài liệu liên kết/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Liên kết tài liệu trong không gian")).not.toBeInTheDocument();
  });
});

describe("TaskDrawer · demo", () => {
  it("vẫn có công tắc lịch và phần tài liệu liên kết, không gọi API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderInShell(<Drawer id="t1" />);

    expect(await screen.findByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Tài liệu liên kết/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Liên kết tài liệu trong không gian")).toBeInTheDocument();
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
