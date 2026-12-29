import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell } from "@/test/render";
import { ActivityCard } from "../../../components/activity/activity-card";

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("../../../components/activity/activity-chart", () => {
  throw new Error("chunk 404");
});

it("không tải được chunk biểu đồ: báo tại chỗ, số liệu của thẻ vẫn hiện", async () => {
  await renderSuspendedInShell(<ActivityCard />);

  expect(await screen.findByText(/Không tải được biểu đồ/)).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Đã xong 7 ngày qua" })).toBeInTheDocument();
});
