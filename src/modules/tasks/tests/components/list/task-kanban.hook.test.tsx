import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useWorkspace } from "@/modules/workspace/store/workspace-store";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell } from "@/test/render";
import { clearTaskDrafts } from "../../../services/text/text-drafts";
import { TaskKanban } from "../../../components/list/task-kanban";
import { DEMO_STATE, STORAGE_KEY, fakeServer, patchOk } from "@/test/task-drawer";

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

beforeAll(() => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEMO_STATE));
});

afterEach(clearTaskDrafts);

function Kanban() {
  const { tasks, spaces, projects } = useWorkspace();
  return <TaskKanban tasks={tasks} spaces={spaces} projects={projects} selectedId={null} onOpen={() => {}} onCreate={() => {}} />;
}

describe("TaskKanban · configured", () => {
  it("thả thẻ vào cột Xong gửi PATCH { status: DONE }", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Kanban />, { isDemo: false, workspace: "api" });

    await screen.findByRole("button", { name: "Viết kế hoạch" });
    fireEvent.drop(screen.getByRole("region", { name: "Cột Xong" }), { dataTransfer: { getData: () => "t1" } });

    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ status: "DONE" }]));
  });
});
