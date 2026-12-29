import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { signOutAction } from "@/modules/auth/services/actions";
import { clearTaskDrafts, hasUnsavedTaskText } from "@/modules/tasks";
import { taskDraftKey, taskTextDrafts } from "@/modules/tasks/services/text/text-drafts";
import { renderSuspendedInShell } from "@/test/render";
import { Sidebar } from "../../../components/navigation/sidebar";
import { SIGN_OUT_UNSAVED_QUESTION } from "../../../components/navigation/sign-out-form";

// Topbar (menu tài khoản) ẩn dưới md nên điện thoại chỉ đăng xuất được từ sidebar.
const hardNavigate = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async (importOriginal) => {
  const { nextNavigationMock } = await import("@/test/next-navigation");
  return { ...(await importOriginal<object>()), ...nextNavigationMock() };
});
vi.mock("@/modules/auth/services/actions", () => ({
  connectGoogleCalendar: vi.fn(),
  connectGoogleCalendarEvents: vi.fn(),
  connectGoogleDrive: vi.fn(),
  signOutAction: vi.fn(),
}));
vi.mock("@/modules/auth/components/hard-navigate", () => ({ hardNavigate }));

const sidebar = <Sidebar open onNavigate={() => {}} onCloseDrawer={() => {}} />;

afterEach(() => {
  clearTaskDrafts();
  vi.restoreAllMocks();
});

describe("Sidebar · đăng xuất trên điện thoại", () => {
  it("bấm Đăng xuất → gọi action rồi về /login", async () => {
    vi.mocked(signOutAction).mockResolvedValue(undefined as never);
    await renderSuspendedInShell(sidebar, { isDemo: false });

    await userEvent.click(await screen.findByRole("button", { name: "Đăng xuất" }));

    await waitFor(() => expect(hardNavigate).toHaveBeenCalledWith("/login"));
    expect(signOutAction).toHaveBeenCalledTimes(1);
  });

  it("còn chữ lưu hỏng → hỏi trước khi xoá phiên; Huỷ thì ở lại, đồng ý thì bỏ chữ rồi đăng xuất", async () => {
    vi.mocked(signOutAction).mockResolvedValue(undefined as never);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    taskTextDrafts.begin(taskDraftKey("description", "t1"), "chưa lưu")("failed");
    await renderSuspendedInShell(sidebar, { isDemo: false });

    await userEvent.click(await screen.findByRole("button", { name: "Đăng xuất" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(SIGN_OUT_UNSAVED_QUESTION));
    expect(signOutAction).not.toHaveBeenCalled();
    expect(hasUnsavedTaskText()).toBe(true);

    confirm.mockReturnValue(true);
    let unsavedAtNavigate: boolean | undefined;
    hardNavigate.mockImplementation(() => (unsavedAtNavigate = hasUnsavedTaskText()));
    await userEvent.click(await screen.findByRole("button", { name: "Đăng xuất" }));
    await waitFor(() => expect(hardNavigate).toHaveBeenCalledWith("/login"));
    expect(unsavedAtNavigate).toBe(false);
  });

  it("chế độ demo không có nút Đăng xuất", async () => {
    await renderSuspendedInShell(sidebar, { isDemo: true });
    await screen.findByText(/Chế độ demo/);
    expect(screen.queryByRole("button", { name: "Đăng xuất" })).not.toBeInTheDocument();
  });
});

describe("Sidebar · điều hướng", () => {
  it("nút Tìm kiếm đóng ngăn kéo (không xoá bộ lọc trang) rồi mở hộp thoại tìm kiếm", async () => {
    const onNavigate = vi.fn();
    const onCloseDrawer = vi.fn();
    const { openSearch } = await renderSuspendedInShell(
      <Sidebar open onNavigate={onNavigate} onCloseDrawer={onCloseDrawer} />,
    );

    await userEvent.click(screen.getByRole("button", { name: /Tìm kiếm/ }));

    expect(onCloseDrawer).toHaveBeenCalledTimes(1);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(openSearch).toHaveBeenCalledTimes(1);
  });

  it("số cạnh mục điều hướng có chữ cho trình đọc màn hình", async () => {
    await renderSuspendedInShell(sidebar, { now: new Date() });

    expect(screen.getByRole("link", { name: /^Công việc.*\d+ việc chưa xong/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Hôm nay.*\d+ việc đến hạn hoặc quá hạn/ })).toBeInTheDocument();
  });

  it("tiêu đề Không gian dẫn tới /spaces, nút + mở tạo không gian", async () => {
    const { openCreate } = await renderSuspendedInShell(sidebar);

    expect(screen.getByRole("link", { name: "Không gian" })).toHaveAttribute("href", "/spaces");
    await userEvent.click(screen.getByRole("button", { name: "Tạo không gian" }));

    expect(openCreate).toHaveBeenCalledWith({ kind: "space" });
  });
});
