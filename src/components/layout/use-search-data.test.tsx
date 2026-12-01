import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTask } from "@/domain/workspace-actions";
import { updateWorkspace } from "@/store/workspace-store";
import { nextNavigationMock, resetMockRouter } from "@/test/next-navigation";
import { renderInShell, renderSuspendedInShell, RENDER_NOW } from "@/test/render";
import { SearchDialog } from "./search-dialog";
import { useApiSearchResults, useDemoSearchResults } from "./use-search-data";

// Chế độ demo của hộp thoại tìm kiếm **không gửi request nào** (T024 · P2).
//
// Chắn này có **hai lớp** và một khẳng định trên `fetch` chỉ giết được một lớp:
//   1. `searchQueryGates({ isDemo, … })` tắt cả bốn `enabled` → `useApiSearchResults` không gọi
//      API. Bỏ `!isDemo` ở đó thì **`fetch` bị gọi** (đột biến M2).
//   2. `SearchDialogBranch` chọn `DemoSearchBody`, tức hook **không hề có `useQuery`** → ở demo
//      không tồn tại đường nào dẫn tới một request. Bỏ nhánh `isDemo ?` thì hộp thoại chạy
//      `ApiSearchBody`: `fetch` **vẫn 0 lần** (lớp 1 vẫn tắt hết), nhưng kết quả gieo vào store
//      biến mất vì `ApiSearchBody` không đọc store (đột biến M3).
//
// Vì vậy lớp 1 được kiểm bằng **hook trực tiếp** (`useApiSearchResults` với viewer demo) và lớp 2
// bằng **hộp thoại thật** (kết quả phải đến từ store). Chỉ kiểm `fetch` trên hộp thoại demo là lặp
// lại đúng hình thái lỗi T022 ở một tầng cao hơn: xanh mà không chặn gì.

vi.mock("next/navigation", () => nextNavigationMock());

// `drive-connect-prompt.tsx` (nhóm Tài liệu) import **tĩnh** server action → kéo Prisma và
// `next/server` vào graph jsdom. Chỉ cần đúng một export mà nó dùng.
vi.mock("@/server/auth/actions", () => ({ connectGoogleDrive: vi.fn() }));

/** Tên không trùng bất cứ gì trong `domain/seed.ts`, và chuẩn hoá xong vẫn là một từ khoá lạ. */
const UNIQUE_TASK_TITLE = "Zyrqx bàn giao hồ sơ";
const UNIQUE_KEYWORD = "zyrqx";

/** Phản hồi rỗng đúng hình dạng cho cả bốn route của hộp thoại (`/api/files` lồng trong `files`). */
function emptyApiResponse(url: string): Response {
  const body = url.startsWith("/api/files") ? { data: { files: [] } } : { data: [] };
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

function stubFetch() {
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => emptyApiResponse(String(input)));
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

/**
 * Store ở `workspace-store.ts` giữ state **cấp module** nên nó sống qua cả file test: xoá
 * localStorage rồi ghi một state rỗng để mỗi test bắt đầu từ cùng một chỗ, và không test nào phụ
 * thuộc chuỗi cụ thể trong `domain/seed.ts`.
 */
function resetWorkspace() {
  window.localStorage.clear();
  updateWorkspace((current) => ({ ...current, spaces: [], projects: [], tasks: [], files: [], activities: [] }));
}

function seedUniqueTask() {
  updateWorkspace((current) => createTask(current, { title: UNIQUE_TASK_TITLE, spaceId: null }, RENDER_NOW));
}

beforeEach(() => {
  resetWorkspace();
  resetMockRouter();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Thăm dò hook `useApiSearchResults` trực tiếp: chỉ in ra trạng thái, không vẽ gì khác. */
function ApiProbe({ query, open }: { query: string; open: boolean }) {
  const data = useApiSearchResults(query, { open });
  return <output data-testid="api-state">{data.state}</output>;
}

/** Thăm dò hook `useDemoSearchResults`: trạng thái chung + trạng thái riêng của nhóm Tài liệu. */
function DemoProbe({ query }: { query: string }) {
  const data = useDemoSearchResults(query);
  return (
    <>
      <output data-testid="demo-state">{data.state}</output>
      <output data-testid="demo-docs-state">{data.docsState}</output>
      <output data-testid="demo-hits">{data.hits.length}</output>
    </>
  );
}

describe("lớp 1 · cổng searchQueryGates trong useApiSearchResults", () => {
  it("chế độ demo: hộp thoại đã mở mà không gửi request nào", async () => {
    const fetchSpy = stubFetch();

    // `Promise.resolve()` vẫn suspend một tick → `renderSuspendedInShell` chờ hook chạy thật.
    await renderSuspendedInShell(<ApiProbe query={UNIQUE_KEYWORD} open />, { isDemo: true, driveConnected: true });

    // Hook đã chạy xong (không còn ở fallback), tức bốn query đã có cơ hội khởi động.
    expect(await screen.findByTestId("api-state")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("api-state")).toHaveTextContent(/empty|results|loading/));

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("chế độ demo: hộp thoại chưa mở cũng không gửi request nào", async () => {
    const fetchSpy = stubFetch();

    await renderSuspendedInShell(<ApiProbe query={UNIQUE_KEYWORD} open={false} />, { isDemo: true, driveConnected: true });

    expect(await screen.findByTestId("api-state")).toBeInTheDocument();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  // Đối chiếu: nếu không có test này thì test trên có thể xanh vì hook chưa bao giờ chạy (viewer
  // treo mãi, provider sai…) chứ không phải vì cổng demo đang chắn.
  it("chế độ configured: cùng hook đó **có** gửi request", async () => {
    const fetchSpy = stubFetch();

    await renderSuspendedInShell(<ApiProbe query={UNIQUE_KEYWORD} open />, { isDemo: false, driveConnected: true });

    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    const urls = fetchSpy.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.startsWith("/api/tasks"))).toBe(true);
  });
});

describe("lớp 2 · hook demo không có useQuery", () => {
  it("đọc kết quả từ store demo và nhóm Tài liệu luôn ready", async () => {
    const fetchSpy = stubFetch();
    seedUniqueTask();

    // `useDemoSearchResults` không gọi `useViewer()` nên không suspend: render đồng bộ là đủ.
    renderInShell(<DemoProbe query={UNIQUE_KEYWORD} />, { isDemo: true, driveConnected: false });

    expect(await screen.findByTestId("demo-hits")).toHaveTextContent("1");
    expect(screen.getByTestId("demo-state")).toHaveTextContent("results");
    // Chưa kết nối Drive nhưng demo dùng file mẫu trong store → không có lời mời kết nối.
    expect(screen.getByTestId("demo-docs-state")).toHaveTextContent("ready");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("lớp 2 · SearchDialog ở chế độ demo", () => {
  it("gõ từ khoá thì kết quả đến từ store, không có request nào", async () => {
    const fetchSpy = stubFetch();
    seedUniqueTask();
    const user = userEvent.setup();
    await renderSuspendedInShell(<SearchDialog open onClose={vi.fn()} />, { isDemo: true, driveConnected: false });

    const input = await screen.findByRole("combobox", { name: "Từ khoá tìm kiếm" });
    await user.type(input, UNIQUE_KEYWORD);

    // Dòng kết quả phải nằm trong **nhóm Công việc**, không chỉ "có mặt ở đâu đó".
    const taskGroup = await screen.findByRole("group", { name: "Công việc" });
    expect(within(taskGroup).getByText(UNIQUE_TASK_TITLE)).toBeInTheDocument();
    expect(screen.queryByText(/Không có kết quả cho/)).not.toBeInTheDocument();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("nhóm Tài liệu ở demo không hiện lời mời kết nối Drive dù chưa cấp quyền", async () => {
    stubFetch();
    seedUniqueTask();
    const user = userEvent.setup();
    await renderSuspendedInShell(<SearchDialog open onClose={vi.fn()} />, { isDemo: true, driveConnected: false });

    const input = await screen.findByRole("combobox", { name: "Từ khoá tìm kiếm" });
    await user.type(input, UNIQUE_KEYWORD);
    await screen.findByRole("group", { name: "Công việc" });

    expect(screen.queryByText("Kết nối Google Drive để tìm tài liệu")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Kết nối Google Drive" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Không tải được tài liệu từ Google Drive/)).not.toBeInTheDocument();
  });
});
