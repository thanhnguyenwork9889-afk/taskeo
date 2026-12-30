import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderSuspendedInShell } from "@/test/render";
import { TasksView } from "../../views/tasks-view";

const location = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", async () => {
  const { nextNavigationMock: mock } = await import("@/test/next-navigation");
  return { ...mock(), useSearchParams: () => new URLSearchParams(location.search) };
});
vi.mock("@/modules/auth/services/actions", () => ({
  connectGoogleCalendar: vi.fn(),
  connectGoogleCalendarEvents: vi.fn(),
  connectGoogleDrive: vi.fn(),
}));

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

const SPACE = { id: "s1", name: "Marketing", description: "", color: "#2563eb", tint: "#dbeafe", icon: "briefcase", driveFolderId: null };

const json = (data: unknown) => new Response(JSON.stringify({ data, error: null }), { headers: { "Content-Type": "application/json" } });

const OTHER = { ...TASK, id: "t2", title: "Gửi báo giá" };

function stubServer({ tasks: initial = [TASK], holdActivitiesAfterDelete = false, deleteStatus = 204 } = {}) {
  let tasks = initial;
  let deleted = false;
  let holdTasks = false;
  const held: (() => void)[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input);
      if (init.method === "DELETE") {
        deleted = true;
        tasks = tasks.filter((t) => url !== `/api/tasks/${t.id}`);
        if (deleteStatus === 204) return new Response(null, { status: 204 });
        return new Response(JSON.stringify({ data: null, error: { message: "không thấy" } }), { status: deleteStatus });
      }
      if (init.method === "PATCH") {
        tasks = tasks.filter((t) => url !== `/api/tasks/${t.id}`);
        holdTasks = true;
        return new Response(JSON.stringify({ data: null, error: { message: "không thấy" } }), { status: 404 });
      }
      if (url === "/api/spaces") return json([SPACE]);
      if (url === "/api/tasks") {
        if (holdTasks) await new Promise<void>((resolve) => held.push(resolve));
        return json(tasks);
      }
      if (url.startsWith("/api/tasks/")) return json({ files: [] });
      if (url.startsWith("/api/activities") && deleted && holdActivitiesAfterDelete) {
        await new Promise<void>((resolve) => held.push(resolve));
      }
      return json([]);
    }),
  );
  return {
    release: async () => {
      await act(async () => held.splice(0).forEach((resolve) => resolve()));
    },
  };
}

beforeAll(() => {
  window.localStorage.setItem("workspace-next:v1", JSON.stringify({ version: 1, spaces: [SPACE], projects: [], tasks: [TASK], files: [], activities: [] }));
});

async function deleteOpenTask() {
  await userEvent.click(screen.getByRole("button", { name: "Xoá công việc" }));
  await userEvent.click(within(screen.getByRole("dialog", { name: "Xoá công việc?" })).getByRole("button", { name: "Xoá công việc" }));
}

const drawer = () => screen.queryByRole("dialog", { name: "Chi tiết công việc" });

beforeEach(() => {
  location.search = "";
});

describe("TasksView · xoá công việc", () => {
  it.each([
    ["configured", { isDemo: false, workspace: "api" as const }],
    ["demo", {}],
  ])("%s: đóng ngăn chi tiết và trả focus về tiêu đề trang", async (_mode, options) => {
    stubServer();
    await renderSuspendedInShell(<TasksView />, options);

    await userEvent.click(await screen.findByRole("button", { name: TASK.title }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá công việc" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Xoá công việc?" })).getByRole("button", { name: "Xoá công việc" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Chi tiết công việc" })).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog", { name: "Xoá công việc?" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Công việc" })).toHaveFocus();
  });

  it("nhật ký tải chậm: mở công việc khác trong lúc đó thì không bị đóng theo", async () => {
    const activities = stubServer({ tasks: [TASK, OTHER], holdActivitiesAfterDelete: true });
    await renderSuspendedInShell(<TasksView />, { isDemo: false, workspace: "api" });

    await userEvent.click(await screen.findByRole("button", { name: TASK.title }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá công việc" }));
    await userEvent.click(within(screen.getByRole("dialog", { name: "Xoá công việc?" })).getByRole("button", { name: "Xoá công việc" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: TASK.title })).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: OTHER.title }));
    await activities.release();

    expect(screen.getByRole("dialog", { name: "Chi tiết công việc" })).toBeInTheDocument();
    expect(screen.getByLabelText("Tên công việc")).toHaveValue(OTHER.title);
  });

  it("mở bằng ?task= rồi xoá thì bỏ tham số khỏi URL", async () => {
    stubServer();
    location.search = "task=t1";
    const replaceState = vi.spyOn(window.history, "replaceState");
    await renderSuspendedInShell(<TasksView />, { isDemo: false, workspace: "api" });
    await screen.findByRole("dialog", { name: "Chi tiết công việc" });

    await deleteOpenTask();

    await waitFor(() => expect(replaceState).toHaveBeenCalledWith(null, "", "/"));
    expect(drawer()).not.toBeInTheDocument();
  });

  it("đóng ngăn mở bằng ?task= chỉ đổi URL, không điều hướng qua server (mất mạng thì Next tải lại cả trang)", async () => {
    stubServer();
    location.search = "task=t1&due=overdue";
    const replaceState = vi.spyOn(window.history, "replaceState");
    const { router } = await renderSuspendedInShell(<TasksView />, { isDemo: false, workspace: "api" });
    await screen.findByRole("dialog", { name: "Chi tiết công việc" });

    await userEvent.click(screen.getByRole("button", { name: "Đóng chi tiết" }));

    await waitFor(() => expect(replaceState).toHaveBeenCalledWith(null, "", "/?due=overdue"));
    expect(router.replace).not.toHaveBeenCalled();
    expect(drawer()).not.toBeInTheDocument();
  });

  it("DELETE báo 404 nhưng công việc đã mất: vẫn đóng ngăn và trả focus về tiêu đề", async () => {
    stubServer({ deleteStatus: 404 });
    await renderSuspendedInShell(<TasksView />, { isDemo: false, workspace: "api" });
    await userEvent.click(await screen.findByRole("button", { name: TASK.title }));

    await deleteOpenTask();

    await waitFor(() => expect(drawer()).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { level: 1, name: "Công việc" })).toHaveFocus();
  });

  it("công việc biến mất khi focus đang ở nơi khác (hộp thoại mở đè lên ngăn) thì không giật focus", async () => {
    const server = stubServer({ tasks: [TASK, OTHER] });
    await renderSuspendedInShell(<TasksView />, { isDemo: false, workspace: "api" });
    await userEvent.click(await screen.findByRole("button", { name: TASK.title }));
    await userEvent.selectOptions(screen.getByLabelText("Ưu tiên"), "HIGH");
    const search = screen.getByPlaceholderText("Tìm công việc...");
    // Lớp phủ chặn chuột nên đặt focus thẳng, thay cho một hộp thoại đang giữ focus.
    act(() => search.focus());

    await server.release();

    await waitFor(() => expect(drawer()).not.toBeInTheDocument());
    expect(search).toHaveFocus();
  });

  it("đổi sang công việc khác thì hộp xác nhận xoá không đi theo", async () => {
    stubServer({ tasks: [TASK, OTHER] });
    const view = await renderSuspendedInShell(<TasksView />, { isDemo: false, workspace: "api" });
    await userEvent.click(await screen.findByRole("button", { name: TASK.title }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá công việc" }));

    // Nút tiến / lùi của trình duyệt đổi `?task=` khi hộp xác nhận còn mở.
    location.search = "task=t2";
    view.rerender(<TasksView />);

    expect(screen.queryByRole("dialog", { name: "Xoá công việc?" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Tên công việc")).toHaveValue(OTHER.title);
  });
});

describe("TasksView · đóng ngăn chi tiết", () => {
  it.each([
    ["Esc", () => userEvent.keyboard("{Escape}")],
    ["nút X", () => userEvent.click(screen.getByRole("button", { name: "Đóng chi tiết" }))],
  ])("%s: ngăn trượt ra rồi focus về đúng công việc đã mở nó", async (_how, close) => {
    stubServer({ tasks: [TASK, OTHER] });
    await renderSuspendedInShell(<TasksView />, { isDemo: false, workspace: "api" });
    const opener = await screen.findByRole("button", { name: OTHER.title });
    await userEvent.click(opener);
    expect(drawer()).toBeInTheDocument();

    await close();

    await waitFor(() => expect(drawer()).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });
});

describe("TasksView · bảng và chip không gian", () => {
  it("mặc định là Kanban, vẫn chuyển được sang danh sách", async () => {
    stubServer();
    await renderSuspendedInShell(<TasksView />, { isDemo: false, workspace: "api" });

    expect(await screen.findByRole("button", { name: "Kanban" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Danh sách" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("chip không gian lọc công việc và báo aria-pressed", async () => {
    const elsewhere = { ...OTHER, spaceId: "s2" };
    stubServer({ tasks: [TASK, elsewhere] });
    await renderSuspendedInShell(<TasksView />, { isDemo: false, workspace: "api" });
    const chips = within(await screen.findByRole("group", { name: "Lọc theo không gian" }));
    expect(chips.getByRole("button", { name: "Tất cả" })).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(await chips.findByRole("button", { name: SPACE.name }));

    expect(chips.getByRole("button", { name: SPACE.name })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: TASK.title })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: elsewhere.title })).not.toBeInTheDocument();
  });

  it("lọc trạng thái Xong thì cột Xong tự mở", async () => {
    stubServer({ tasks: [{ ...TASK, status: "DONE" }] });
    await renderSuspendedInShell(<TasksView />, { isDemo: false, workspace: "api" });

    await userEvent.selectOptions(await screen.findByLabelText("Lọc theo trạng thái"), "DONE");

    expect(await screen.findByRole("button", { name: TASK.title })).toBeInTheDocument();
  });
});
