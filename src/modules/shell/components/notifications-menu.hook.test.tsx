import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, toISODate } from "@/shared/utils/dates";
import { fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { RENDER_NOW, renderSuspendedInShell, type RenderInShellOptions } from "@/test/render";
import { resetNotificationsSeenForTest } from "../hooks/use-notifications-seen";
import { NOTIFICATIONS_SEEN_KEY } from "../services/notifications";
import { NotificationsMenu } from "./notifications-menu";

// Chuông thông báo hạn chót (T094): nhóm quá hạn / hôm nay / ngày mai, chấm báo theo "đã xem", liên kết.

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

const CONFIGURED: RenderInShellOptions = { isDemo: false, driveConnected: false, workspace: "api" };
const TODAY = toISODate(RENDER_NOW);
const FIRST_LOAD = { timeout: 4_000 };

beforeEach(() => {
  window.localStorage.clear();
  resetNotificationsSeenForTest();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function task(id: string, dueDate: string | null, status = "TODO", title = `Việc ${id}`) {
  return {
    id,
    spaceId: "s1",
    projectId: null,
    title,
    description: "",
    status,
    priority: "MEDIUM",
    dueDate,
    completedAt: null,
    addToCalendar: false,
    linkedFileIds: [],
    createdAt: "2026-11-27T08:00:00.000Z",
    updatedAt: "2026-11-27T08:00:00.000Z",
  };
}

function Harness() {
  const [open, setOpen] = useState(false);
  return <NotificationsMenu open={open} onToggle={() => setOpen((value) => !value)} onClose={() => setOpen(false)} />;
}

async function setup(tasks: unknown[]) {
  const api = fakeWorkspaceApi();
  api.db.tasks = tasks;
  await renderSuspendedInShell(<Harness />, CONFIGURED);
  return screen.findByRole("button", { name: /^Thông báo/ }, FIRST_LOAD);
}

describe("NotificationsMenu", () => {
  it("có việc đến hạn mà chưa xem → nút báo 'có N công việc', mở ra thì liệt kê ba nhóm có số đếm", async () => {
    const bell = await setup([
      task("o1", addDays(TODAY, -3), "TODO", "Nộp báo cáo"),
      task("d1", TODAY, "IN_PROGRESS", "Họp nhóm"),
      task("m1", addDays(TODAY, 1), "TODO", "Gửi hợp đồng"),
    ]);
    await waitFor(() => expect(bell).toHaveAccessibleName("Thông báo, có 3 công việc đến hạn chưa xem"));

    await userEvent.click(bell);

    const overdue = screen.getByRole("region", { name: "Quá hạn" });
    expect(within(overdue).getByText("(1)")).toBeInTheDocument();
    expect(within(overdue).getByRole("link", { name: /Nộp báo cáo/ })).toHaveAttribute("href", "/tasks?task=o1");
    expect(within(screen.getByRole("region", { name: "Hạn hôm nay" })).getByRole("link", { name: /Họp nhóm/ })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Hạn ngày mai" })).getByRole("link", { name: /Gửi hợp đồng/ })).toBeInTheDocument();
  });

  it("mở chuông là đã xem: nút bỏ phần 'chưa xem', ghi localStorage; thêm việc mới thì báo lại", async () => {
    const api = fakeWorkspaceApi();
    api.db.tasks = [task("o1", addDays(TODAY, -1))];
    const first = await renderSuspendedInShell(<Harness />, CONFIGURED);
    const bell = await screen.findByRole("button", { name: /chưa xem/ }, FIRST_LOAD);

    await userEvent.click(bell);

    await waitFor(() => expect(screen.getByRole("button", { name: "Thông báo" })).toBeInTheDocument());
    expect(window.localStorage.getItem(NOTIFICATIONS_SEEN_KEY)).toContain("overdue:1");

    first.unmount();
    // Lần mở sau với đúng danh sách cũ: không báo.
    await renderSuspendedInShell(<Harness />, CONFIGURED);
    await screen.findByRole("button", { name: "Thông báo" }, FIRST_LOAD);
    await act(async () => undefined);
    expect(screen.queryByRole("button", { name: /chưa xem/ })).not.toBeInTheDocument();
  });

  it("danh sách đổi sau lần xem (chữ ký khác) → báo lại", async () => {
    window.localStorage.setItem(NOTIFICATIONS_SEEN_KEY, `${TODAY}|overdue:1`);
    await setup([task("o1", addDays(TODAY, -1)), task("o2", addDays(TODAY, -2))]);

    expect(await screen.findByRole("button", { name: "Thông báo, có 2 công việc đến hạn chưa xem" }, FIRST_LOAD)).toBeInTheDocument();
  });

  it("không có việc đến hạn → không chấm báo; panel nói không có việc", async () => {
    const bell = await setup([task("far", addDays(TODAY, 10)), task("done", addDays(TODAY, -5), "DONE"), task("none", null)]);
    expect(bell).toHaveAccessibleName("Thông báo");

    await userEvent.click(bell);

    expect(screen.getByText(/Không có công việc đến hạn/)).toBeInTheDocument();
    expect(window.localStorage.getItem(NOTIFICATIONS_SEEN_KEY)).toBeNull();
  });

  it("nhóm nhiều hơn số liệt kê → có 'Xem tất cả (N)' trỏ tới danh sách đã lọc", async () => {
    const bell = await setup(Array.from({ length: 5 }, (_, i) => task(`o${i}`, addDays(TODAY, -(i + 1)))));
    await waitFor(() => expect(bell).toHaveAccessibleName(/chưa xem/));

    await userEvent.click(bell);

    const overdue = screen.getByRole("region", { name: "Quá hạn" });
    expect(within(overdue).getAllByRole("listitem")).toHaveLength(3);
    expect(within(overdue).getByRole("link", { name: "Xem tất cả (5)" })).toHaveAttribute("href", "/tasks?due=overdue");
  });

  it("bấm một công việc → đóng panel", async () => {
    const bell = await setup([task("o1", addDays(TODAY, -1), "TODO", "Nộp báo cáo")]);
    await waitFor(() => expect(bell).toHaveAccessibleName(/chưa xem/));
    await userEvent.click(bell);

    await userEvent.click(screen.getByRole("link", { name: /Nộp báo cáo/ }));

    await waitFor(() => expect(screen.queryByRole("region", { name: "Quá hạn" })).not.toBeInTheDocument());
  });

  it("localStorage đọc lỗi → không có chấm báo, panel vẫn mở được", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    const bell = await setup([task("o1", addDays(TODAY, -1))]);
    await act(async () => undefined);
    expect(bell).toHaveAccessibleName("Thông báo");

    await userEvent.click(bell);
    expect(screen.getByRole("region", { name: "Quá hạn" })).toBeInTheDocument();
  });

  it("localStorage ghi lỗi → vẫn thành 'đã xem' trong phiên, không ném", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const bell = await setup([task("o1", addDays(TODAY, -1))]);
    await waitFor(() => expect(bell).toHaveAccessibleName(/chưa xem/));

    await userEvent.click(bell);

    await waitFor(() => expect(screen.getByRole("button", { name: "Thông báo" })).toBeInTheDocument());
  });
});
