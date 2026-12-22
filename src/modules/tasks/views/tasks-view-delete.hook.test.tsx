import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell } from "@/test/render";
import { TasksView } from "./tasks-view";

// Xoá công việc từ drawer ở trang /tasks (T129 · F3): drawer đóng, focus về tiêu đề trang chứ không rơi về <body>.
vi.mock("next/navigation", () => nextNavigationMock());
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

/** Server giả: DELETE bỏ công việc, các GET trả dữ liệu hiện tại; có thể giữ GET nhật ký sau khi xoá. */
function stubServer({ tasks: initial = [TASK], holdActivitiesAfterDelete = false } = {}) {
  let tasks = initial;
  let deleted = false;
  const held: (() => void)[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input);
      if (init.method === "DELETE") {
        deleted = true;
        tasks = tasks.filter((t) => url !== `/api/tasks/${t.id}`);
        return new Response(null, { status: 204 });
      }
      if (url === "/api/spaces") return json([SPACE]);
      if (url === "/api/tasks") return json(tasks);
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

describe("TasksView · xoá công việc", () => {
  it.each([
    ["configured", { isDemo: false, workspace: "api" as const }],
    ["demo", {}],
  ])("%s: đóng ngăn chi tiết và trả focus về tiêu đề trang", async (_mode, options) => {
    stubServer();
    await renderSuspendedInShell(<TasksView />, options);

    await userEvent.click(await screen.findByRole("button", { name: TASK.title }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá công việc" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xoá công việc" }));

    await waitFor(() => expect(screen.queryByRole("complementary", { name: "Chi tiết công việc" })).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Công việc" })).toHaveFocus();
  });

  it("nhật ký tải chậm: mở công việc khác trong lúc đó thì không bị đóng theo", async () => {
    const activities = stubServer({ tasks: [TASK, OTHER], holdActivitiesAfterDelete: true });
    await renderSuspendedInShell(<TasksView />, { isDemo: false, workspace: "api" });

    await userEvent.click(await screen.findByRole("button", { name: TASK.title }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá công việc" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xoá công việc" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: TASK.title })).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: OTHER.title }));
    await activities.release();

    expect(screen.getByRole("complementary", { name: "Chi tiết công việc" })).toBeInTheDocument();
    expect(screen.getByLabelText("Tên công việc")).toHaveValue(OTHER.title);
  });
});
