import { useState } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspace } from "@/modules/workspace/store/workspace-store";
import type { Task } from "@/shared/types";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell } from "@/test/render";
import { DEMO_STATE, STORAGE_KEY, TASK } from "@/test/task-drawer";
import { TasksView } from "../../../views/tasks-view";
import { TaskTable } from "../../../components/list/task-table";

const drawnRows = vi.hoisted(() => [] as string[]);
const location = vi.hoisted(() => ({ search: "" }));

vi.mock("next/navigation", () => ({
  ...nextNavigationMock(),
  useSearchParams: () => new URLSearchParams(location.search),
}));
vi.mock("@/modules/auth/services/actions", () => ({
  connectGoogleCalendar: vi.fn(),
  connectGoogleCalendarEvents: vi.fn(),
  connectGoogleDrive: vi.fn(),
}));
vi.mock("@/shared/components/ui/badges", async (importActual) => ({
  ...(await importActual<object>()),
  DueDate: ({ task }: { task: Task }) => {
    drawnRows.push(task.id);
    return null;
  },
}));

const noop = () => {};

function Board() {
  const { tasks, spaces, projects } = useWorkspace();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  return <TaskTable tasks={tasks} spaces={spaces} projects={projects} selectedId={selectedId} onOpen={setSelectedId} onCreate={noop} />;
}

function seedTasks() {
  const tasks = [TASK, { ...TASK, id: "t2", title: "Chốt ngân sách" }, { ...TASK, id: "t3", title: "Gửi báo cáo" }];
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...DEMO_STATE, tasks }));
}

beforeEach(seedTasks);

describe("TaskTable", () => {
  beforeEach(async () => {
    renderInShell(<Board />);
    await screen.findByRole("button", { name: "Chốt ngân sách" });
    drawnRows.length = 0;
  });

  it("chọn một việc chỉ vẽ lại dòng đó", async () => {
    await userEvent.click(screen.getByRole("button", { name: "Chốt ngân sách" }));

    expect(new Set(drawnRows)).toEqual(new Set(["t2"]));
  });

  it("tick một việc chỉ vẽ lại dòng đó", async () => {
    await userEvent.click(screen.getByRole("button", { name: "Hoàn thành: Chốt ngân sách" }));

    expect(new Set(drawnRows)).toEqual(new Set(["t2"]));
  });
});

describe("TasksView", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    location.search = "";
  });

  it("mở việc khác khi URL có ?task= : dòng không liên quan không bị vẽ lại", async () => {
    location.search = "task=t1";
    const replaceState = vi.spyOn(window.history, "replaceState").mockImplementation(() => {
      location.search = "";
    });
    renderInShell(<TasksView />);
    await userEvent.click(await screen.findByRole("button", { name: "Danh sách" }));
    const row = await screen.findByRole("button", { name: "Chốt ngân sách" });
    drawnRows.length = 0;

    await userEvent.click(row);

    expect(replaceState).toHaveBeenCalled();
    expect(drawnRows).toContain("t2");
    expect(drawnRows).not.toContain("t3");
  });
});
