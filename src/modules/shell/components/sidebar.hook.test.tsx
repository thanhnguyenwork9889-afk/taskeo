import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { signOutAction } from "@/modules/auth/services/actions";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell } from "@/test/render";
import { Sidebar } from "./sidebar";

// Topbar (menu tài khoản) ẩn dưới md nên điện thoại chỉ đăng xuất được từ sidebar (T131 · TC06).
const hardNavigate = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async (importOriginal) => ({ ...(await importOriginal<object>()), ...nextNavigationMock() }));
vi.mock("@/modules/auth/services/actions", () => ({
  connectGoogleCalendar: vi.fn(),
  connectGoogleCalendarEvents: vi.fn(),
  connectGoogleDrive: vi.fn(),
  signOutAction: vi.fn(),
}));
vi.mock("@/modules/auth/components/hard-navigate", () => ({ hardNavigate }));

const sidebar = <Sidebar open onNavigate={() => {}} />;

describe("Sidebar · đăng xuất trên điện thoại", () => {
  it("bấm Đăng xuất → gọi action rồi về /login", async () => {
    vi.mocked(signOutAction).mockResolvedValue(undefined as never);
    await renderSuspendedInShell(sidebar, { isDemo: false });

    await userEvent.click(await screen.findByRole("button", { name: "Đăng xuất" }));

    await waitFor(() => expect(hardNavigate).toHaveBeenCalledWith("/login"));
    expect(signOutAction).toHaveBeenCalledTimes(1);
  });

  it("chế độ demo không có nút Đăng xuất", async () => {
    await renderSuspendedInShell(sidebar, { isDemo: true });
    await screen.findByText(/Chế độ demo/);
    expect(screen.queryByRole("button", { name: "Đăng xuất" })).not.toBeInTheDocument();
  });
});
