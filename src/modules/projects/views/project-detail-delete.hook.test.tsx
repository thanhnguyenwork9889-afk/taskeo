import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { apiError, fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell, renderSuspendedInShell } from "@/test/render";
import { ProjectDetail } from "./project-detail";

// Xoá dự án **từ trang chi tiết** (T029 · R16). Thành công thì dự án biến khỏi state trước khi
// `await deleteProject` trả về → `ProjectDetail` (cờ `deleting`) render `null`, hộp thoại unmount.
// Điều hướng + toast vẫn phải xảy ra; test hộp thoại render riêng không bắt được ca này.

const params = vi.hoisted(() => ({ id: "p1" }));

vi.mock("next/navigation", () => ({
  ...nextNavigationMock(),
  useParams: () => params,
  notFound: () => {
    throw new Error("notFound() không được gọi khi đang xoá");
  },
}));

const tick = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Server giả: sau DELETE, mỗi GET refetch trả về ở một tick khác nhau (dự án vắng mặt trong list). */
function apiWithStaggeredRefetch() {
  let deleted = false;
  const api = fakeWorkspaceApi((url, init, db) => {
    if (url !== "/api/projects/p1" || init.method !== "DELETE") return undefined;
    db.projects = [];
    deleted = true;
    return new Response(null, { status: 204 });
  });
  // Danh sách dự án về trước, các list khác về sau: trang kịp commit (hộp thoại unmount) trước khi
  // `deleteProject` trả kết quả — đúng ca R16.
  const delays: Record<string, number> = { "/api/projects": 1, "/api/spaces": 20, "/api/tasks": 30 };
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
  await user.click(within(dialog).getByRole("button", { name: "Xoá dự án" }));
}

describe("ProjectDetail · xoá dự án", () => {
  it("configured: DELETE rồi refetch (lệch tick) → hộp thoại unmount nhưng vẫn về trang không gian + toast", async () => {
    params.id = "p1";
    const api = apiWithStaggeredRefetch();
    const { router, notify } = renderInShell(<ProjectDetail />, { isDemo: false, workspace: "api" });
    expect(await screen.findByRole("heading", { name: "Ra mắt" })).toBeInTheDocument();

    await confirmDelete();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces/s1"));
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Đã xoá dự án “Ra mắt”."));
    expect(api.calls("DELETE", "/api/projects/p1")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Ra mắt" })).not.toBeInTheDocument();
  });

  it("demo: xoá trong store → trang render rỗng, vẫn về trang không gian + toast", async () => {
    params.id = "pj-web";
    const { router, notify } = await renderSuspendedInShell(<ProjectDetail />);
    expect(await screen.findByRole("heading", { name: "Website redesign" })).toBeInTheDocument();

    await confirmDelete();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces/sp-viewix"));
    expect(notify).toHaveBeenCalledWith("Đã xoá dự án “Website redesign”.");
    expect(screen.queryByRole("heading", { name: "Website redesign" })).not.toBeInTheDocument();
  });

  it("T96 · configured: DELETE bị 403 nhưng refetch đã gỡ dự án → về trang không gian, không kẹt trang trống", async () => {
    params.id = "p1";
    const api = fakeWorkspaceApi((url, init, db) => {
      if (url !== "/api/projects/p1" || init.method !== "DELETE") return undefined;
      db.projects = [];
      return apiError("Dự án không còn tồn tại", 403);
    });
    const { router } = renderInShell(<ProjectDetail />, { isDemo: false, workspace: "api" });
    expect(await screen.findByRole("heading", { name: "Ra mắt" })).toBeInTheDocument();

    await confirmDelete();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces/s1"));
    expect(api.calls("DELETE", "/api/projects/p1")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("T96 · configured: DELETE bị 403 mà dự án còn → không điều hướng, hộp thoại vẫn mở", async () => {
    params.id = "p1";
    fakeWorkspaceApi((url, init) =>
      url === "/api/projects/p1" && init.method === "DELETE" ? apiError("Không có quyền xoá dự án", 403) : undefined,
    );
    const { router, notify } = renderInShell(<ProjectDetail />, { isDemo: false, workspace: "api" });
    expect(await screen.findByRole("heading", { name: "Ra mắt" })).toBeInTheDocument();

    await confirmDelete();

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền xoá dự án"));
    expect(router.replace).not.toHaveBeenCalled();
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ra mắt" })).toBeInTheDocument();
  });
});
