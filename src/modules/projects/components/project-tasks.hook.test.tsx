import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API_WRITE_TIMEOUT_MESSAGE, WORKSPACE_WRITE_TIMEOUT_MS } from "@/shared/constants/timeouts";
import type { Project } from "@/shared/types/types";
import { useWorkspace } from "@/modules/workspace/store/workspace-store";
import { expireAtOnce, hangUntilAbort } from "@/test/expire-at-once";
import { renderInShell } from "@/test/render";
import { ProjectTasks } from "./project-tasks";

// Ô "Thêm công việc mới" theo nhóm trạng thái của trang dự án ở configured (T029 · P6): POST
// /api/tasks mang `projectId` + `status` của nhóm; ô nhập chỉ xoá khi thành công. Đổi trạng thái ở
// dòng (`TaskListRow editableStatus`) gửi PATCH { status }. Đường lỗi chỉ dùng 4xx.

const SPACE = { id: "s1", name: "Marketing", description: "", color: "#2563eb", tint: "#dbeafe", icon: "briefcase", driveFolderId: null };
const PROJECT: Project = { id: "p1", spaceId: "s1", name: "Ra mắt", description: "", status: "ACTIVE", dueDate: null };
const TASK = {
  id: "t1",
  spaceId: "s1",
  projectId: "p1",
  title: "Viết thông cáo",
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function fakeServer(writeStatus: number | "hang") {
  const tasks: (typeof TASK)[] = [TASK];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    if (method === "GET" && url === "/api/spaces") return json({ data: [SPACE], error: null });
    if (method === "GET" && url === "/api/projects") return json({ data: [PROJECT], error: null });
    if (method === "GET" && url === "/api/tasks") return json({ data: tasks, error: null });
    if (method === "GET") return json({ data: [], error: null });
    if (writeStatus === "hang") return hangUntilAbort(init);
    if (writeStatus >= 400) return json({ data: null, error: { message: "Không có quyền" } }, writeStatus);
    const body = JSON.parse(String(init.body)) as Partial<typeof TASK>;
    const saved = method === "POST" ? { ...TASK, ...body, id: "t-new" } : { ...tasks[0], ...body };
    if (method === "POST") tasks.push(saved);
    else tasks[0] = saved;
    return json({ data: saved, error: null }, method === "POST" ? 201 : 200);
  });
  vi.stubGlobal("fetch", fetchMock);
  const bodies = (method: string, url: string) =>
    fetchMock.mock.calls.filter(([u, i]) => i?.method === method && String(u) === url).map(([, i]) => JSON.parse(String(i?.body)) as unknown);
  return { bodies };
}

function Harness() {
  const { tasks } = useWorkspace();
  return <ProjectTasks project={PROJECT} tasks={tasks.filter((t) => t.projectId === PROJECT.id)} />;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ProjectTasks · configured", () => {
  it("thêm vào nhóm Đang làm gửi POST { title, spaceId, projectId, status }, rồi xoá ô nhập", async () => {
    const server = fakeServer(201);
    renderInShell(<Harness />, { isDemo: false, workspace: "api" });

    const input = await screen.findByLabelText("Thêm nhanh công việc đang tiến hành");
    await userEvent.type(input, "Đặt lịch họp báo{Enter}");

    await waitFor(() => expect(input).toHaveValue(""));
    expect(server.bodies("POST", "/api/tasks")).toEqual([{ title: "Đặt lịch họp báo", spaceId: "s1", projectId: "p1", status: "IN_PROGRESS" }]);
    expect(await screen.findByText("Đặt lịch họp báo")).toBeInTheDocument();
  });

  it("đổi trạng thái ở dòng gửi PATCH { status }", async () => {
    const server = fakeServer(200);
    renderInShell(<Harness />, { isDemo: false, workspace: "api" });

    await userEvent.selectOptions(await screen.findByLabelText("Trạng thái Viết thông cáo"), "DONE");

    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ status: "DONE" }]));
  });

  it("POST 403 → notify, ô nhập giữ nguyên chữ", async () => {
    fakeServer(403);
    const { notify } = renderInShell(<Harness />, { isDemo: false, workspace: "api" });

    const input = await screen.findByLabelText("Thêm nhanh công việc chưa bắt đầu");
    await userEvent.type(input, "Việc mới{Enter}");

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền"));
    expect(input).toHaveValue("Việc mới");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("chỉ gõ khoảng trắng rồi Enter → báo lỗi đúng ô của nhóm, không gửi (T130)", async () => {
    const server = fakeServer(201);
    renderInShell(<Harness />, { isDemo: false, workspace: "api" });

    const input = await screen.findByLabelText("Thêm nhanh công việc đang tiến hành");
    await userEvent.type(input, "   {Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("Tên không được để trống.");
    expect(input).toBeInvalid();
    expect(screen.getByLabelText("Thêm nhanh công việc chưa bắt đầu")).toBeValid();
    expect(server.bodies("POST", "/api/tasks")).toEqual([]);
  });

  it("POST quá hạn → dòng lỗi ở đúng nhóm, còn sau khi thu gọn, mất khi sửa đúng ô đó", async () => {
    fakeServer("hang");
    renderInShell(<Harness />, { isDemo: false, workspace: "api" });
    const input = await screen.findByLabelText("Thêm nhanh công việc đang tiến hành");
    const other = screen.getByLabelText("Thêm nhanh công việc chưa bắt đầu");
    expireAtOnce(WORKSPACE_WRITE_TIMEOUT_MS);

    await userEvent.type(input, "Đặt lịch họp báo{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(API_WRITE_TIMEOUT_MESSAGE);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(input).toHaveAccessibleDescription(API_WRITE_TIMEOUT_MESSAGE);
    expect(other).not.toHaveAccessibleDescription();
    expect(input).toHaveValue("Đặt lịch họp báo");

    await userEvent.type(other, "Việc khác");
    expect(screen.getByRole("alert")).toBeInTheDocument();

    const header = screen.getByRole("button", { name: /Đang tiến hành/i });
    await userEvent.click(header);
    await userEvent.click(header);
    const reopened = screen.getByLabelText("Thêm nhanh công việc đang tiến hành");
    expect(reopened).toHaveValue("Đặt lịch họp báo");
    expect(screen.getByRole("alert")).toBeInTheDocument();

    await userEvent.type(reopened, "!");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
