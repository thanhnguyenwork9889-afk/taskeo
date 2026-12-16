import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Space } from "@/shared/types/types";
import { API_SPACE, fakeWorkspaceApi } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { errorResponse, jsonResponse } from "@/test/fake-picker";
import { renderSuspendedInShell, type RenderInShellOptions } from "@/test/render";
import { SpaceDeleteDialog } from "./space-delete-dialog";

// T036 · P6: ở configured, xoá không gian giữ thư mục Google Drive và đổi tên nó; hộp thoại báo trước
// điều đó. Demo không có Drive nên không có câu này. Hộp thoại gọi `useViewer()` → suspend lượt đầu.

vi.mock("next/navigation", () => nextNavigationMock());
// `DriveConnectPrompt` (qua `@/modules/docs`) import tĩnh server action → chặn Prisma khỏi graph jsdom.
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const SPACE = API_SPACE as Space;

function renderDelete(options: { isDemo: boolean }) {
  const configured: RenderInShellOptions = { isDemo: false, driveConnected: true, workspace: "api" };
  return renderSuspendedInShell(
    <SpaceDeleteDialog space={SPACE} onClose={vi.fn()} onDeletingChange={vi.fn()} />,
    options.isDemo ? { isDemo: true } : configured,
  );
}

const COUNTS_PATH = "/api/files/counts";
const countsResponse = (spaces: Record<string, { count: number; capped: boolean }>) =>
  jsonResponse({ data: { spaces, projects: {} }, error: null });

const docsItem = () => screen.getAllByRole("listitem").find((li) => /tài liệu/.test(li.textContent ?? ""));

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

describe("SpaceDeleteDialog · số tài liệu và câu chữ Drive (T117 · T119)", () => {
  it("configured: số tài liệu lấy từ /api/files/counts (3), không phải số store (0); một request", async () => {
    const api = fakeWorkspaceApi((url) => (url === COUNTS_PATH ? countsResponse({ s1: { count: 3, capped: false } }) : undefined));
    await renderDelete({ isDemo: false });

    await waitFor(() => expect(docsItem()).toHaveTextContent("3 tài liệu"));
    expect(api.fetchMock.mock.calls.filter(([input]) => String(input).startsWith("/api/files"))).toHaveLength(1);
  });

  it("configured: capped → 'N+ tài liệu'", async () => {
    fakeWorkspaceApi((url) => (url === COUNTS_PATH ? countsResponse({ s1: { count: 100, capped: true } }) : undefined));
    await renderDelete({ isDemo: false });

    await waitFor(() => expect(docsItem()).toHaveTextContent("100+ tài liệu"));
  });

  it("configured: không gian thiếu khỏi counts → '–', không hiện 0", async () => {
    fakeWorkspaceApi((url) => (url === COUNTS_PATH ? countsResponse({}) : undefined));
    await renderDelete({ isDemo: false });

    await waitFor(() => expect(docsItem()).toHaveTextContent("– tài liệu"));
  });

  it("configured: API lỗi 401 → '–', không hiện 0", async () => {
    fakeWorkspaceApi((url) => (url === COUNTS_PATH ? errorResponse(401, "unauthorized") : undefined));
    await renderDelete({ isDemo: false });

    await waitFor(() => expect(docsItem()).toHaveTextContent("– tài liệu"));
  });

  it("configured: nói rõ tài liệu vẫn nằm trong thư mục Drive được giữ lại, không bị xoá", async () => {
    fakeWorkspaceApi(() => undefined);
    await renderDelete({ isDemo: false });

    expect(await screen.findByText("Tài liệu vẫn nằm trong thư mục Drive đó, không bị xoá khỏi Drive.")).toBeInTheDocument();
  });

  it("demo: số tài liệu theo store, không gọi /api/files, không có câu về Drive", async () => {
    const spy = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(async () => jsonResponse({}, 404));
    vi.stubGlobal("fetch", spy);
    await renderSuspendedInShell(<SpaceDeleteDialog space={{ ...SPACE, id: "sp-viewix" }} onClose={vi.fn()} onDeletingChange={vi.fn()} />);

    await screen.findByRole("button", { name: "Xoá vĩnh viễn" });
    expect(docsItem()).toHaveTextContent("5 tài liệu");
    expect(screen.queryByText(/không bị xoá khỏi Drive/)).not.toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });
});
