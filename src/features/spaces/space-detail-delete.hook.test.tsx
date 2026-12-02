import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell, renderSuspendedInShell } from "@/test/render";
import { SpaceDetail } from "./space-detail";

// Xoá không gian **từ trang chi tiết** (T029 · R16). Thành công thì không gian biến khỏi state
// trước khi `await deleteSpace` trả về → `SpaceDetail` (cờ `leaving`) render `null`, hộp thoại
// unmount. Điều hướng + toast vẫn phải xảy ra.

const params = vi.hoisted(() => ({ id: "s1" }));

vi.mock("next/navigation", () => ({
  ...nextNavigationMock(),
  useParams: () => params,
  notFound: () => {
    throw new Error("notFound() không được gọi khi đang xoá");
  },
}));

const tick = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Server giả: sau DELETE, mỗi GET refetch về ở một tick khác nhau; list không gian về trước. */
function apiWithStaggeredRefetch() {
  let deleted = false;
  const api = fakeWorkspaceApi((url, init, db) => {
    if (url !== "/api/spaces/s1" || init.method !== "DELETE") return undefined;
    db.spaces = [];
    db.projects = [];
    deleted = true;
    return new Response(null, { status: 204 });
  });
  // Không gian về trước, các list khác về sau: trang kịp commit (hộp thoại unmount) trước khi
  // `deleteSpace` trả kết quả — đúng ca R16.
  const delays: Record<string, number> = { "/api/spaces": 1, "/api/projects": 20, "/api/tasks": 30 };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const response = await api.fetchMock(input, init);
    if (deleted && (init.method ?? "GET") === "GET") await tick(delays[String(input)] ?? 10);
    return response;
  });
  return api;
}

async function confirmDelete() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Xoá" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Xoá vĩnh viễn" }));
}

describe("SpaceDetail · xoá không gian", () => {
  it("configured: DELETE rồi refetch (lệch tick) → hộp thoại unmount nhưng vẫn về /spaces + toast", async () => {
    params.id = "s1";
    const api = apiWithStaggeredRefetch();
    const { router, notify } = renderInShell(<SpaceDetail />, { isDemo: false, workspace: "api" });
    expect(await screen.findByRole("heading", { name: "Marketing" })).toBeInTheDocument();

    await confirmDelete();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces"));
    expect(notify).toHaveBeenCalledWith("Đã xoá không gian “Marketing”.");
    expect(api.calls("DELETE", "/api/spaces/s1")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Marketing" })).not.toBeInTheDocument();
  });

  it("demo: xoá trong store → trang render rỗng, vẫn về /spaces + toast", async () => {
    params.id = "sp-viewix";
    const { router, notify } = await renderSuspendedInShell(<SpaceDetail />);
    expect(await screen.findByRole("heading", { name: "Viewix Factory" })).toBeInTheDocument();

    await confirmDelete();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces"));
    expect(notify).toHaveBeenCalledWith("Đã xoá không gian “Viewix Factory”.");
    expect(screen.queryByRole("heading", { name: "Viewix Factory" })).not.toBeInTheDocument();
  });
});
