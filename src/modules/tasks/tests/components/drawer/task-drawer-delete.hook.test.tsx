import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell } from "@/test/render";
import { clearTaskDrafts } from "../../../services/text/text-drafts";
import { WORKSPACE_WRITE_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { DEMO_STATE, Drawer, type FakeDb, type Handler, STORAGE_KEY, TASK, fakeServer, json } from "@/test/task-drawer";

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

describe("TaskDrawer · xoá công việc", () => {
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
    // Ngoài ngăn trượt, nếu không lớp khác đè lên hộp thoại.
    expect(screen.getByRole("dialog", { name: "Chi tiết công việc" })).not.toContainElement(dialog);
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

    expect(screen.queryByRole("dialog", { name: "Xoá công việc?" })).not.toBeInTheDocument();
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
