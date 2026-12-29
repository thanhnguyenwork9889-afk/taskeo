import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { nextNavigationMock } from "@/test/next-navigation";
import { PageGate } from "@/shared/components/layout/page-gate";
import type { ViewerInfo } from "@/shared/components/layout/ui-context";
import { AppShell } from "../../components/app-shell";

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn(), signOutAction: vi.fn() }));
vi.mock("@/modules/search/components/search-dialog", () => ({
  SearchDialog: () => <div role="dialog" aria-label="Tìm kiếm (giả)" />,
}));

const VIEWER: ViewerInfo = {
  name: "Thanh",
  email: "thanh@example.com",
  image: null,
  isDemo: true,
  driveConnected: false,
  calendarConnected: false,
  calendarEventsConnected: false,
  gmailConnected: false,
};

describe("AppShell · tìm kiếm từ ngăn kéo", () => {
  it("đóng ngăn kéo, giữ bộ lọc trang và trả focus về nút đã mở ngăn kéo", async () => {
    await act(async () => {
      render(
        <AppShell viewerPromise={Promise.resolve(VIEWER)}>
          <PageGate>
            <p>Nội dung trang</p>
          </PageGate>
        </AppShell>,
      );
    });
    const filter = await screen.findByRole("searchbox", { name: "Lọc danh sách trên trang này" });
    await userEvent.type(filter, "kế hoạch");
    const [opener] = screen.getAllByRole("button", { name: "Mở điều hướng" });
    await userEvent.click(opener);
    const drawer = screen.getByRole("complementary");

    await userEvent.click(within(drawer).getByRole("button", { name: /Tìm kiếm/ }));

    expect(await screen.findByRole("dialog", { name: "Tìm kiếm (giả)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Đóng điều hướng" })).not.toBeInTheDocument();
    expect(filter).toHaveValue("kế hoạch");
    expect(opener).toHaveFocus();
  });
});
