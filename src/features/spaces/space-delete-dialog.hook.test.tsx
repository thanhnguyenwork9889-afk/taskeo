import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Space } from "@/shared/types/types";
import { API_SPACE, fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell } from "@/test/render";
import { SpaceDeleteDialog } from "./space-delete-dialog";

// T036 · P6: ở configured, xoá không gian giữ thư mục Google Drive và đổi tên nó; hộp thoại báo trước
// điều đó. Demo không có Drive nên không có câu này. Hộp thoại gọi `useViewer()` → suspend lượt đầu.

vi.mock("next/navigation", () => nextNavigationMock());

afterEach(() => {
  vi.unstubAllGlobals();
});

const SPACE = API_SPACE as Space;

function renderDelete(options: { isDemo: boolean }) {
  return renderSuspendedInShell(
    <SpaceDeleteDialog space={SPACE} onClose={vi.fn()} onDeletingChange={vi.fn()} />,
    options.isDemo ? { isDemo: true } : { isDemo: false, workspace: "api" },
  );
}

describe("SpaceDeleteDialog · thư mục Drive (T036)", () => {
  it("configured: nói thư mục Drive được giữ lại và đổi tên “<tên> (đã xoá khỏi Taskeo)”", async () => {
    fakeWorkspaceApi(() => undefined);
    await renderDelete({ isDemo: false });

    expect(
      await screen.findByText("Thư mục Google Drive của không gian được giữ lại và đổi tên thành “Marketing (đã xoá khỏi Taskeo)”."),
    ).toBeInTheDocument();
  });

  it("demo: không có câu về thư mục Drive", async () => {
    await renderDelete({ isDemo: true });

    expect(await screen.findByRole("button", { name: "Xoá vĩnh viễn" })).toBeInTheDocument();
    expect(screen.queryByText(/đã xoá khỏi Taskeo/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Google Drive/)).not.toBeInTheDocument();
  });
});
