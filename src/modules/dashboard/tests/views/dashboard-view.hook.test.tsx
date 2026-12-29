import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell } from "@/test/render";
import { DashboardView } from "../../views/dashboard-view";

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn(), connectGoogleGmail: vi.fn() }));

const NOW = new Date(2026, 11, 29, 10, 20);

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

// Lần dựng đầu nạp cả trang (kèm biểu đồ): chạy cùng cả bộ test dễ quá 5 giây mặc định.
describe("Trang Hôm nay (demo)", { timeout: 20_000 }, () => {
  it("đầu trang: ngày, tóm tắt, nút thêm việc", async () => {
    const { openCreate } = await renderSuspendedInShell(<DashboardView />, { now: NOW });

    expect(await screen.findByRole("heading", { level: 1, name: "Thứ Ba, 29 tháng 12" }, { timeout: 5000 })).toBeInTheDocument();
    expect(await screen.findByText(/và 2 lịch hẹn\.$/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Thêm việc" }));
    expect(openCreate).toHaveBeenCalledWith({ kind: "task" });
  });

  it("lịch: dòng thời gian có vạch bây giờ và đủ sự kiện; danh sách hẹp chỉ còn sự kiện chưa xong", async () => {
    await renderSuspendedInShell(<DashboardView />, { now: NOW });

    const timeline = await screen.findByRole("group", { name: "Dòng thời gian hôm nay" });
    expect(within(timeline).getByText("Họp kế hoạch tuần")).toBeInTheDocument();
    expect(within(timeline).getByText("Bây giờ")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Lịch hẹn còn lại" });
    expect(within(list).queryByText("Họp kế hoạch tuần")).not.toBeInTheDocument();
    expect(within(list).getByText("Luyện IELTS Speaking")).toBeInTheDocument();
  });

  it("công việc chia nhóm; tick xong một việc quá hạn thì nó chuyển sang Hôm nay", async () => {
    await renderSuspendedInShell(<DashboardView />, { now: NOW });

    const overdue = await screen.findByRole("region", { name: "Quá hạn" });
    const [first] = within(overdue).getAllByRole("button", { name: /^Hoàn thành: / });
    const title = first.getAttribute("aria-label")!.replace("Hoàn thành: ", "");
    await userEvent.click(first);

    const today = screen.getByRole("region", { name: "Hôm nay" });
    const moved = within(today).getByRole("button", { name: `Đánh dấu chưa xong: ${title}` });
    expect(moved).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: `Hoàn thành: ${title}` })).toHaveFocus();
  });

  it("việc vừa thêm nhanh luôn hiện, không bị trần 5 việc che mất", async () => {
    await renderSuspendedInShell(<DashboardView />, { now: NOW });
    const input = await screen.findByLabelText("Thêm nhanh công việc mới, nhấn Enter để lưu");

    for (let i = 1; i <= 7; i += 1) await userEvent.type(input, `Việc thêm ${i}{Enter}`);

    const today = screen.getByRole("region", { name: "Hôm nay" });
    for (let i = 1; i <= 7; i += 1) expect(within(today).getByText(`Việc thêm ${i}`)).toBeInTheDocument();
  });

  it("danh sách hẹp và dòng thời gian hiện địa điểm của sự kiện", async () => {
    await renderSuspendedInShell(<DashboardView />, { now: NOW });

    const timeline = await screen.findByRole("group", { name: "Dòng thời gian hôm nay" });
    expect(within(timeline).getByText("Viewix Factory")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Lịch hẹn còn lại" })).getByText("Road to 7.0")).toBeInTheDocument();
  });

  it("không còn thẻ không gian hay truy cập nhanh", async () => {
    await renderSuspendedInShell(<DashboardView />, { now: NOW });

    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText("Không gian của bạn")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Truy cập nhanh" })).not.toBeInTheDocument();
  });
});
