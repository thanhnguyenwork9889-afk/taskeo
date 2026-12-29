import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderInShell } from "@/test/render";
import { MobileNav } from "../../../components/navigation/mobile-nav";

vi.mock("next/navigation", async () => {
  const { nextNavigationMock } = await import("@/test/next-navigation");
  return { ...nextNavigationMock(), usePathname: () => "/docs" };
});

describe("MobileNav", () => {
  it("4 mục của NAV_ITEMS, nút thêm ở giữa, mục đang mở được đánh dấu", () => {
    renderInShell(<MobileNav onNavigate={() => {}} />);

    const nav = screen.getByRole("navigation", { name: "Điều hướng mobile" });
    expect(Array.from(nav.children, (child) => child.getAttribute("aria-label") ?? child.textContent)).toEqual([
      "Hôm nay",
      "Công việc",
      "Thêm việc",
      "Lịch",
      "Tài liệu",
    ]);
    expect(within(nav).getByRole("link", { name: "Tài liệu" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Lịch" })).not.toHaveAttribute("aria-current");
  });

  it("nút thêm mở hộp thoại tạo công việc", async () => {
    const { openCreate } = renderInShell(<MobileNav onNavigate={() => {}} />);

    await userEvent.click(screen.getByRole("button", { name: "Thêm việc" }));

    expect(openCreate).toHaveBeenCalledWith({ kind: "task" });
  });
});
