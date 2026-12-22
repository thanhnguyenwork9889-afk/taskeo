import { screen, waitFor, within } from "@testing-library/react";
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

/** Server giả: DELETE bỏ công việc, các GET trả dữ liệu hiện tại. */
function stubServer() {
  let tasks = [TASK];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input);
      if (init.method === "DELETE") {
        tasks = [];
        return new Response(null, { status: 204 });
      }
      if (url === "/api/spaces") return json([SPACE]);
      if (url === "/api/tasks") return json(tasks);
      if (url.startsWith("/api/tasks/")) return json({ files: [] });
      return json([]);
    }),
  );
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
});
