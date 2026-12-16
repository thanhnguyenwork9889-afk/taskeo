import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@/shared/types/types";
import { API_PROJECT, apiError, fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { errorResponse, jsonResponse } from "@/test/fake-picker";
import { renderSuspendedInShell } from "@/test/render";
import { ProjectDeleteDialog } from "./project-delete-dialog";

// Xoá dự án ở chế độ configured (T029 · P7): DELETE qua `ApiWorkspaceProvider`, bật cờ "đang xoá"
// trước khi gọi (chống nháy 404, T004), chỉ rời trang khi thành công.

vi.mock("next/navigation", () => nextNavigationMock());
// `DriveConnectPrompt` (qua `@/modules/docs`) import tĩnh server action → chặn Prisma khỏi graph jsdom.
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const PROJECT = API_PROJECT as Project;

// Hộp thoại gọi `useViewer()` (T036: câu về thư mục Drive chỉ ở configured) nên suspend lượt đầu.
async function renderDelete(options: { isDemo: boolean; project?: Project } = { isDemo: false }) {
  const onClose = vi.fn();
  const onDeletingChange = vi.fn();
  const result = await renderSuspendedInShell(
    <ProjectDeleteDialog project={options.project ?? PROJECT} onClose={onClose} onDeletingChange={onDeletingChange} />,
    options.isDemo ? { isDemo: true } : { isDemo: false, driveConnected: true, workspace: "api" },
  );
  return { ...result, onClose, onDeletingChange };
}

describe("ProjectDeleteDialog · configured", () => {
  it("DELETE /api/projects/p1 → bật cờ trước, về trang không gian sau khi xoá xong", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi((url, init, db) => {
      if (url === COUNTS_PATH) return apiError("Không có quyền", 403); // số đếm tài liệu → "–"
      if (url !== "/api/projects/p1" || init.method !== "DELETE") return undefined;
      db.projects = [];
      return new Response(null, { status: 204 });
    });
    const { router, notify, onDeletingChange } = await renderDelete();

    await user.click(await screen.findByRole("button", { name: "Xoá dự án" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces/s1"));
    expect(api.calls("DELETE", "/api/projects/p1")).toHaveLength(1);
    expect(onDeletingChange).toHaveBeenCalledTimes(1);
    expect(onDeletingChange).toHaveBeenCalledWith(true);
    // Provider chờ refetch (dự án đã biến khỏi state) rồi mới trả kết quả: cờ phải bật trước cả DELETE.
    const deleteOrder = api.fetchMock.mock.invocationCallOrder[api.fetchMock.mock.calls.findIndex(([, i]) => i?.method === "DELETE")];
    expect(onDeletingChange.mock.invocationCallOrder[0]).toBeLessThan(deleteOrder);
    expect(notify).toHaveBeenCalledWith("Đã xoá dự án “Ra mắt”.");
  });

  it("DELETE bị 403 → chỉ toast câu lỗi API (không lặp tại chỗ), tắt cờ, hộp thoại còn mở, không rời trang", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi((url, init) => {
      if (url === COUNTS_PATH) return apiError("Không có quyền", 403); // số đếm tài liệu → "–"
      return url === "/api/projects/p1" && init.method === "DELETE" ? apiError("Không có quyền xoá dự án", 403) : undefined;
    });
    const { router, notify, onDeletingChange, onClose } = await renderDelete();

    await user.click(await screen.findByRole("button", { name: "Xoá dự án" }));

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền xoá dự án"));
    expect(api.calls("DELETE", "/api/projects/p1")).toHaveLength(1);
    await waitFor(() => expect(onDeletingChange.mock.calls).toEqual([[true], [false]]));
    // R11: provider đã toast, hộp thoại không hiện lại cùng câu lỗi.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Xoá dự án" })).toBeEnabled();
  });
});

const COUNTS_PATH = "/api/files/counts";
const countsResponse = (projects: Record<string, { count: number; capped: boolean }>) =>
  jsonResponse({ data: { spaces: {}, projects }, error: null });

const docsItem = () => screen.getAllByRole("listitem").find((li) => /tài liệu/.test(li.textContent ?? ""));

describe("ProjectDeleteDialog · số tài liệu và thư mục Drive (T036 · T117 · T119)", () => {
  it("configured: nói tài liệu sẽ được chuyển về thư mục Drive nếu có thể của không gian, thư mục dự án được giữ lại và đổi tên", async () => {
    fakeWorkspaceApi(() => undefined);
    await renderDelete();

    expect(
      await screen.findByText(
        "Tài liệu trong thư mục dự án sẽ được chuyển về thư mục Drive của không gian nếu có thể (tối đa 200 tài liệu); thư mục dự án được giữ lại và đổi tên thành “Ra mắt (đã xoá khỏi Taskeo)”.",
      ),
    ).toBeInTheDocument();
  });

  it("configured: số tài liệu lấy từ /api/files/counts (3), không phải số store (0); một request", async () => {
    const api = fakeWorkspaceApi((url) => (url === COUNTS_PATH ? countsResponse({ p1: { count: 3, capped: false } }) : undefined));
    await renderDelete();

    await waitFor(() => expect(docsItem()).toHaveTextContent("3 tài liệu"));
    expect(api.fetchMock.mock.calls.filter(([input]) => String(input).startsWith("/api/files"))).toHaveLength(1);
  });

  it("configured: capped → 'N+ tài liệu'", async () => {
    fakeWorkspaceApi((url) => (url === COUNTS_PATH ? countsResponse({ p1: { count: 100, capped: true } }) : undefined));
    await renderDelete();

    await waitFor(() => expect(docsItem()).toHaveTextContent("100+ tài liệu"));
  });

  it("configured: dự án thiếu khỏi counts → '–', không hiện 0", async () => {
    fakeWorkspaceApi((url) => (url === COUNTS_PATH ? countsResponse({}) : undefined));
    await renderDelete();

    await waitFor(() => expect(docsItem()).toHaveTextContent("– tài liệu"));
  });

  it("configured: API lỗi 401 → '–', không hiện 0", async () => {
    fakeWorkspaceApi((url) => (url === COUNTS_PATH ? errorResponse(401, "unauthorized") : undefined));
    await renderDelete();

    await waitFor(() => expect(docsItem()).toHaveTextContent("– tài liệu"));
  });

  it("demo: số tài liệu theo store, không gọi /api/files", async () => {
    const spy = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(async () => jsonResponse({}, 404));
    vi.stubGlobal("fetch", spy);
    await renderDelete({ isDemo: true, project: { ...PROJECT, id: "pj-blog", spaceId: "sp-viewix", name: "Viewix Content (Blog)" } });

    await screen.findByRole("button", { name: "Xoá dự án" });
    expect(docsItem()).toHaveTextContent("3 tài liệu");
    expect(spy).not.toHaveBeenCalled();
  });

  it("demo: không có câu về thư mục Drive", async () => {
    await renderDelete({ isDemo: true });

    expect(await screen.findByRole("button", { name: "Xoá dự án" })).toBeInTheDocument();
    expect(screen.queryByText(/đã xoá khỏi Taskeo/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Google Drive/)).not.toBeInTheDocument();
  });
});
