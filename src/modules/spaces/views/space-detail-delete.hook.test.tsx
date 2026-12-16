import { Component, type ReactNode } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell, renderSuspendedInShell } from "@/test/render";
import { SpaceDetail } from "./space-detail";

// Xoá không gian **từ trang chi tiết** (T029 · R16). Thành công thì không gian biến khỏi state
// trước khi `await deleteSpace` trả về → `SpaceDetail` (`useDeleteRedirect`) render `null`, hộp thoại
// unmount. Điều hướng + toast vẫn phải xảy ra.

const params = vi.hoisted(() => ({ id: "s1" }));
const notFoundSpy = vi.hoisted(() => vi.fn());
const NOT_FOUND = new Error("NEXT_NOT_FOUND");

vi.mock("next/navigation", () => ({
  ...nextNavigationMock(),
  useParams: () => params,
  notFound: () => {
    notFoundSpy();
    throw NOT_FOUND;
  },
}));

/** Bắt lỗi `notFound()` như error boundary của Next (trả rỗng), để test khẳng định `notFoundSpy`. */
class CatchNotFound extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

beforeEach(() => notFoundSpy.mockClear());

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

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
    const { router, notify } = renderInShell(<CatchNotFound><SpaceDetail /></CatchNotFound>, { isDemo: false, workspace: "api" });
    expect(await screen.findByRole("heading", { name: "Marketing" })).toBeInTheDocument();

    await confirmDelete();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces"));
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Đã xoá không gian “Marketing”."));
    expect(api.calls("DELETE", "/api/spaces/s1")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(notFoundSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Marketing" })).not.toBeInTheDocument();
  });

  it("demo: xoá trong store → trang render rỗng, vẫn về /spaces + toast", async () => {
    params.id = "sp-viewix";
    const { router, notify } = await renderSuspendedInShell(<CatchNotFound><SpaceDetail /></CatchNotFound>);
    expect(await screen.findByRole("heading", { name: "Viewix Factory" })).toBeInTheDocument();

    await confirmDelete();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces"));
    expect(notify).toHaveBeenCalledWith("Đã xoá không gian “Viewix Factory”.");
    expect(screen.queryByRole("heading", { name: "Viewix Factory" })).not.toBeInTheDocument();
  });

  it("T96 · configured: DELETE bị 403 nhưng refetch đã gỡ không gian → về /spaces, không kẹt trang trống", async () => {
    params.id = "s1";
    // Xoá ở tab khác / 5xx sau khi commit: server từ chối nhưng bản ghi đã mất khi refetch.
    const api = fakeWorkspaceApi((url, init, db) => {
      if (url !== "/api/spaces/s1" || init.method !== "DELETE") return undefined;
      db.spaces = [];
      db.projects = [];
      return apiError("Không gian không còn tồn tại", 403);
    });
    const { router } = renderInShell(<CatchNotFound><SpaceDetail /></CatchNotFound>, { isDemo: false, workspace: "api" });
    expect(await screen.findByRole("heading", { name: "Marketing" })).toBeInTheDocument();

    await confirmDelete();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces"));
    expect(api.calls("DELETE", "/api/spaces/s1")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(notFoundSpy).not.toHaveBeenCalled();
  });

  it("T96 · configured: DELETE bị 403, refetch về TRỄ (thực thể còn một lúc rồi mới mất) → vẫn điều hướng, không 404", async () => {
    params.id = "s1";
    const gate = deferred();
    const api = fakeWorkspaceApi((url, init, db) => {
      if (url !== "/api/spaces/s1" || init.method !== "DELETE") return undefined;
      db.spaces = [];
      db.projects = [];
      return apiError("Không còn tồn tại", 403);
    });
    let deleted = false;
    const baseFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      if (deleted && method === "GET") await gate.promise;
      const response = await baseFetch(input, init);
      if (method === "DELETE") deleted = true;
      return response;
    });
    const { router } = renderInShell(<CatchNotFound><SpaceDetail /></CatchNotFound>, { isDemo: false, workspace: "api" });
    expect(await screen.findByRole("heading", { name: "Marketing" })).toBeInTheDocument();

    await confirmDelete();
    await waitFor(() => expect(api.calls("DELETE", "/api/spaces/s1")).toHaveLength(1));
    // Refetch chưa về: thực thể còn, chưa điều hướng, chưa 404.
    expect(router.replace).not.toHaveBeenCalled();
    expect(notFoundSpy).not.toHaveBeenCalled();

    gate.resolve();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces"));
    expect(notFoundSpy).not.toHaveBeenCalled();
  });

  it("T96 · configured: DELETE bị 403 mà không gian còn → không điều hướng, hộp thoại vẫn mở", async () => {
    params.id = "s1";
    fakeWorkspaceApi((url, init) =>
      url === "/api/spaces/s1" && init.method === "DELETE" ? apiError("Không có quyền xoá không gian", 403) : undefined,
    );
    const { router, notify } = renderInShell(<CatchNotFound><SpaceDetail /></CatchNotFound>, { isDemo: false, workspace: "api" });
    expect(await screen.findByRole("heading", { name: "Marketing" })).toBeInTheDocument();

    await confirmDelete();

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền xoá không gian"));
    expect(router.replace).not.toHaveBeenCalled();
    expect(notFoundSpy).not.toHaveBeenCalled();
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Marketing" })).toBeInTheDocument();
  });

  it("T96 · configured: DELETE lỗi, thực thể còn, rồi bị xoá ở tab khác → điều hướng (pha failed giữ đích), không 404", async () => {
    params.id = "s1";
    const api = fakeWorkspaceApi((url, init) =>
      url === "/api/spaces/s1" && init.method === "DELETE" ? apiError("Không có quyền xoá không gian", 403) : undefined,
    );
    const { router, notify, queryClient } = renderInShell(<CatchNotFound><SpaceDetail /></CatchNotFound>, { isDemo: false, workspace: "api" });
    expect(await screen.findByRole("heading", { name: "Marketing" })).toBeInTheDocument();
    await confirmDelete();
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền xoá không gian"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    // Tab khác xoá thực thể; lần refetch kế tiếp không còn thấy nó.
    api.db.spaces = [];
    api.db.projects = [];
    await queryClient.invalidateQueries();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces"));
    expect(notFoundSpy).not.toHaveBeenCalled();
  });
});
