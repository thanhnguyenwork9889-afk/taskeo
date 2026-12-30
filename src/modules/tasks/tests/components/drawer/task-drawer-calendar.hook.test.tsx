import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { TaskFileItem, WorkspaceState } from "@/shared/types";
import { API_CAPABILITIES, WorkspaceContext, type WorkspaceContextValue } from "@/modules/workspace/store/workspace-context";
import { demoWorkspaceActions } from "@/modules/workspace/store/workspace-store";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell, renderSuspendedInShell } from "@/test/render";
import { clearTaskDrafts } from "../../../services/text/text-drafts";
import { CONFIGURED, SWITCH_NAME, DEMO_STATE, Drawer, type FakeDb, type Handler, LINKED, STORAGE_KEY, TASK, fakeServer, json, openFilesTab } from "@/test/task-drawer";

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

const CALENDAR_URL = "/api/tasks/t1/calendar";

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

    const connect = await screen.findByRole("button", { name: "Kết nối Google Calendar" }, { timeout: 5000 });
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

  it("action setTaskCalendar ném → công tắc hết khoá, lỗi vẫn lan ra không bị nuốt", async () => {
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

// TASK_2 phải có dueDate: không có hạn thì công tắc lịch luôn khoá, `waitFor(toBeEnabled)` ở ca 2 sẽ không
// bao giờ qua.
const TASK_2 = { ...TASK, id: "t2", title: "Chốt ngân sách", dueDate: "2026-12-20" };
const LINKED_T2: TaskFileItem = { ...LINKED, driveFileId: "drivefile_0009", name: "Ngân sách 2027", url: null };

describe("TaskDrawer · configured · key của section", () => {
  it("render drawer configured không có console.error nào (gồm cảnh báo trùng key)", async () => {
    const errors = vi.spyOn(console, "error");
    try {
      const server = fakeServer(() => undefined);
      server.db.taskFiles = [LINKED];
      renderInShell(<Drawer id="t1" />, { ...CONFIGURED, driveConnected: true });
      await openFilesTab();

      expect(await screen.findByRole("link", { name: LINKED.name })).toBeInTheDocument();
      expect(await screen.findByRole("switch", { name: SWITCH_NAME })).toBeInTheDocument();
      // Không dò câu chữ của React: mọi `console.error` đều là lỗi ở drawer này.
      expect(errors.mock.calls).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });

  it("đổi công việc → section lịch remount (công tắc không kẹt theo PUT cũ), section tài liệu hiện file của việc mới", async () => {
    const errors = vi.spyOn(console, "error");
    try {
      // Cố ý treo PUT lịch của t1 mãi để công tắc t1 kẹt ở "đang gửi"; RTL unmount + unstubGlobals dọn sau
      // test.
      const gate = new Promise<void>(() => {});
      const server = fakeServer((url, init) => {
        if (url === "/api/tasks/t2/files" && (init.method ?? "GET") === "GET") return json({ data: { files: [LINKED_T2] }, error: null });
        return calendarOk(server.db, gate)(url, init);
      });
      server.db.tasks = [{ ...TASK, dueDate: "2026-12-15" }, TASK_2];
      server.db.taskFiles = [LINKED];
      const { rerender } = renderInShell(<Drawer id="t1" />, { ...CONFIGURED, driveConnected: true });
      await openFilesTab();

      await screen.findByRole("link", { name: LINKED.name });
      await userEvent.click(await screen.findByRole("switch", { name: SWITCH_NAME }));
      await waitFor(() => expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeDisabled());

      rerender(<Drawer id="t2" />);

      expect(await screen.findByText(LINKED_T2.name)).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: LINKED.name })).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole("switch", { name: SWITCH_NAME })).toBeEnabled());
      expect(screen.getByLabelText("Tên công việc")).toHaveValue("Chốt ngân sách");
      // Không dò câu chữ của React: mọi `console.error` đều là lỗi ở drawer này.
      expect(errors.mock.calls).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });
});
