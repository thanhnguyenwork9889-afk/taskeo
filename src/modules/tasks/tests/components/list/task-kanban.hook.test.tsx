import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspace } from "@/modules/workspace/store/workspace-store";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell } from "@/test/render";
import { clearTaskDrafts } from "../../../services/text/text-drafts";
import { TaskKanban } from "../../../components/list/task-kanban";
import { DEMO_STATE, STORAGE_KEY, TASK, fakeServer, patchOk } from "@/test/task-drawer";

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("@/modules/docs/services/attach/google-picker", async (importActual) => {
  const { fakeGooglePickerModule } = await import("@/test/fake-picker");
  return fakeGooglePickerModule(await importActual());
});
vi.mock("@/modules/auth/services/actions", () => ({
  connectGoogleCalendar: vi.fn(),
  connectGoogleCalendarEvents: vi.fn(),
  connectGoogleDrive: vi.fn(),
}));

beforeEach(() => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEMO_STATE));
});

afterEach(clearTaskDrafts);

function Kanban({ expandDone = false, onOpen = () => {} }: { expandDone?: boolean; onOpen?: (id: string) => void }) {
  const { tasks, spaces, projects } = useWorkspace();
  return <TaskKanban tasks={tasks} spaces={spaces} projects={projects} selectedId={null} onOpen={onOpen} onCreate={() => {}} expandDone={expandDone} />;
}

const doneStrip = () => screen.getByRole("region", { name: "Cột Xong" });
const doneToggle = () => within(doneStrip()).getByRole("button", { name: /việc đã xong/ });
const DONE_TASK = { ...TASK, id: "t9", title: "Việc cũ", status: "DONE" };

describe("TaskKanban · cột Xong", () => {
  beforeEach(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...DEMO_STATE, tasks: [TASK, DONE_TASK] }));
  });

  it("mặc định gấp lại, bấm để mở rồi gấp", async () => {
    renderInShell(<Kanban />);
    await screen.findByRole("button", { name: TASK.title });

    expect(doneToggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: DONE_TASK.title })).not.toBeInTheDocument();

    await userEvent.click(doneToggle());
    expect(doneToggle()).toHaveAttribute("aria-expanded", "true");
    expect(within(doneStrip()).getByRole("button", { name: DONE_TASK.title })).toBeInTheDocument();

    await userEvent.click(doneToggle());
    expect(screen.queryByRole("button", { name: DONE_TASK.title })).not.toBeInTheDocument();
  });

  it("lọc trạng thái Xong thì tự mở, bỏ lọc thì gấp lại", async () => {
    const { rerender } = renderInShell(<Kanban expandDone />);
    await screen.findByRole("button", { name: DONE_TASK.title });
    expect(doneToggle()).toHaveAttribute("aria-expanded", "true");

    rerender(<Kanban />);
    expect(doneToggle()).toHaveAttribute("aria-expanded", "false");
  });
});

describe("TaskKanban · thẻ", () => {
  it("bấm vào chỗ nào trên thẻ cũng mở, bấm nút tiêu đề chỉ mở một lần", async () => {
    const onOpen = vi.fn();
    renderInShell(<Kanban onOpen={onOpen} />);
    const button = await screen.findByRole("button", { name: TASK.title });

    await userEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
    await userEvent.click(button.closest("article")!);
    expect(onOpen).toHaveBeenCalledTimes(2);
  });
});

describe("TaskKanban · configured", () => {
  it("thả thẻ vào cột Xong đang gấp gửi PATCH { status: DONE }", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Kanban />, { isDemo: false, workspace: "api" });

    await screen.findByRole("button", { name: "Viết kế hoạch" });
    fireEvent.drop(screen.getByRole("region", { name: "Cột Xong" }), { dataTransfer: { getData: () => "t1" } });

    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ status: "DONE" }]));
  });
});
