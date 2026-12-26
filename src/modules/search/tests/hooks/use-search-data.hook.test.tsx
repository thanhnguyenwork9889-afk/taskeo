import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense, useMemo, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchGroupId } from "@/shared/utils/search";
import type { DriveFileItem, Task } from "@/shared/types";
import { createTask } from "@/modules/workspace/services/workspace-actions";
import { updateWorkspace } from "@/modules/workspace/store/workspace-store";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell, renderSuspendedInShell, RENDER_NOW } from "@/test/render";
import type { NamedOption } from "@/shared/types";
import { SearchDialog } from "@/modules/search/components/search-dialog";
import { UIContext, useUI, type ViewerInfo } from "@/shared/components/layout/ui-context";
import { useApiSearchResults, useDemoSearchResults } from "../../hooks/use-search-data";

// Đừng đổi lại tên; luật chung ghi ở `docs/07-workflow.md`, mục "Hai tầng test".

vi.mock("next/navigation", () => nextNavigationMock());

vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

const UNIQUE_TASK_TITLE = "Zyrqx bàn giao hồ sơ";
const UNIQUE_KEYWORD = "zyrqx";

function emptyApiResponse(url: string): Response {
  const body = url.startsWith("/api/files") ? { data: { files: [] } } : { data: [] };
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

function stubFetch() {
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => emptyApiResponse(String(input)));
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

function resetWorkspace() {
  window.localStorage.clear();
  updateWorkspace((current) => ({ ...current, spaces: [], projects: [], tasks: [], files: [], activities: [] }));
}

function seedUniqueTask() {
  updateWorkspace((current) => createTask(current, { title: UNIQUE_TASK_TITLE, spaceId: null }, RENDER_NOW));
}

beforeEach(() => {
  resetWorkspace();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function ApiProbe({ query, open }: { query: string; open: boolean }) {
  const data = useApiSearchResults(query, { open });
  return <output data-testid="api-state">{data.state}</output>;
}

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

    await renderSuspendedInShell(<ApiProbe query={UNIQUE_KEYWORD} open />, { isDemo: true, driveConnected: true });

    expect(await screen.findByTestId("api-state")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("api-state")).toHaveTextContent(/empty|results|loading/));

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  // Cặp ca này (`open: false` ↔ ca đối chiếu `open` ngay dưới) chỉ khác nhau đúng một cờ, nên nó là chỗ duy
  // nhất giữ cổng `open`.
  it("chế độ configured: hộp thoại chưa mở thì không gửi request nào", async () => {
    const fetchSpy = stubFetch();

    await renderSuspendedInShell(<ApiProbe query={UNIQUE_KEYWORD} open={false} />, {
      isDemo: false,
      driveConnected: true,
    });

    expect(await screen.findByTestId("api-state")).toBeInTheDocument();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("chế độ configured, hộp thoại đã mở: cùng hook đó **có** gửi request", async () => {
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

    // Dòng kết quả phải nằm trong nhóm Công việc, không chỉ "có mặt ở đâu đó".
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

// Chỉ `projects` / `spaces` cùng kiểu nên đổi chỗ thì `tsc` không bắt; ca dưới
// kiểm đúng cặp đó.

const API_NAMES = { task: "ZZTASK", project: "ZZPROJECT", space: "ZZSPACE", file: "ZZFILE" } as const;

const MATCH_ALL_KEYWORD = "ZZ";

const FILES_URL = "/api/files?limit=100";

function apiTask(): Task {
  return {
    id: "task-zz",
    spaceId: null,
    projectId: null,
    title: API_NAMES.task,
    description: "",
    status: "TODO",
    priority: "MEDIUM",
    dueDate: null,
    completedAt: null,
    addToCalendar: false,
    linkedFileIds: [],
    createdAt: RENDER_NOW.toISOString(),
    updatedAt: RENDER_NOW.toISOString(),
  };
}

function apiNamed(id: string, name: string): NamedOption {
  return { id, name, description: "" };
}

function apiFile(): DriveFileItem {
  return {
    id: "file-zz",
    name: API_NAMES.file,
    kind: "doc",
    url: "https://docs.google.com/document/d/file-zz/edit",
    modifiedAt: "2026-11-30T10:00:00.000Z",
    spaceId: "space-zz",
    projectId: null,
    spaceName: "Khong gian chung",
    projectName: null,
    shortcut: false,
  };
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

function routedApiResponse(url: string): Response {
  if (url.startsWith("/api/tasks")) return jsonResponse({ data: [apiTask()] });
  if (url.startsWith("/api/projects")) return jsonResponse({ data: [apiNamed("project-zz", API_NAMES.project)] });
  if (url.startsWith("/api/spaces")) return jsonResponse({ data: [apiNamed("space-zz", API_NAMES.space)] });
  if (url === FILES_URL) return jsonResponse({ data: { files: [apiFile()] } });
  throw new Error(`fetch giả: URL không thuộc bốn nguồn của hộp thoại: ${url}`);
}

function stubRoutedFetch() {
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => routedApiResponse(String(input)));
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

type RoutedFetchSpy = ReturnType<typeof stubRoutedFetch>;

function calledUrls(fetchSpy: RoutedFetchSpy): string[] {
  return fetchSpy.mock.calls.map((call) => String(call[0]));
}

function distinctUrls(fetchSpy: RoutedFetchSpy): string[] {
  return [...new Set(calledUrls(fetchSpy))].sort();
}

function ApiGroupsProbe({ query, open = true }: { query: string; open?: boolean }) {
  const data = useApiSearchResults(query, { open });
  return (
    <>
      <output data-testid="api-state">{data.state}</output>
      <output data-testid="api-docs-state">{data.docsState}</output>
      {data.groups.map((group) => (
        <ul key={group.group} data-testid={`group-${group.group}`}>
          {group.items.map((item) => (
            <li key={item.id}>{item.title}</li>
          ))}
        </ul>
      ))}
      <button type="button" onClick={data.retry}>
        Thử lại
      </button>
    </>
  );
}

/** Nhóm `group` phải chứa đúng tên của nguồn mình và không chứa tên của ba nguồn kia. */
function expectGroupHasOnly(group: SearchGroupId, title: string): void {
  const node = screen.getByTestId(`group-${group}`);
  expect(within(node).getByText(title)).toBeInTheDocument();
  for (const other of Object.values(API_NAMES)) {
    if (other === title) continue;
    expect(within(node).queryByText(other)).not.toBeInTheDocument();
  }
}

function viewerWith(driveConnected: boolean): ViewerInfo {
  return {
    name: "Thanh",
    email: "thanh@example.com",
    image: null,
    isDemo: false,
    driveConnected,
    calendarConnected: false,
    calendarEventsConnected: false,
    gmailConnected: false,
  };
}

function DriveToggleProbe({ query }: { query: string }) {
  const ui = useUI();
  const [connected, setConnected] = useState(true);
  const viewerPromise = useMemo(() => Promise.resolve(viewerWith(connected)), [connected]);
  return (
    <UIContext.Provider value={{ ...ui, viewerPromise }}>
      <button type="button" onClick={() => setConnected(false)}>
        Ngắt Drive
      </button>
      <Suspense fallback={<p>Đang đọc lại viewer (test)</p>}>
        <ApiGroupsProbe query={query} />
      </Suspense>
    </UIContext.Provider>
  );
}

describe("chế độ configured · bốn useQuery nối đúng nguồn", () => {
  it("mỗi nguồn ra đúng nhóm của nó (đổi chỗ hai nguồn phải đỏ)", async () => {
    const fetchSpy = stubRoutedFetch();

    await renderSuspendedInShell(<ApiGroupsProbe query={MATCH_ALL_KEYWORD} />, {
      isDemo: false,
      driveConnected: true,
    });

    // Chờ đủ cả bốn nguồn về, nếu không thì khẳng định phủ định dưới đây xanh vì chưa tải xong.
    await waitFor(() => {
      for (const name of Object.values(API_NAMES)) expect(screen.getByText(name)).toBeInTheDocument();
    });
    expect(screen.getByTestId("api-state")).toHaveTextContent("results");

    expectGroupHasOnly("task", API_NAMES.task);
    expectGroupHasOnly("project", API_NAMES.project);
    expectGroupHasOnly("space", API_NAMES.space);
    expectGroupHasOnly("doc", API_NAMES.file);

    expect(distinctUrls(fetchSpy)).toEqual([FILES_URL, "/api/projects", "/api/spaces", "/api/tasks"]);
  });

  it("chưa kết nối Drive: không gọi /api/files và nhóm Tài liệu ra lời mời kết nối", async () => {
    const fetchSpy = stubRoutedFetch();

    await renderSuspendedInShell(<ApiGroupsProbe query={MATCH_ALL_KEYWORD} />, {
      isDemo: false,
      driveConnected: false,
    });

    await waitFor(() => expect(screen.getByText(API_NAMES.task)).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText(API_NAMES.space)).toBeInTheDocument());

    expect(screen.getByTestId("api-docs-state")).toHaveTextContent("connect");
    expect(screen.queryByText(API_NAMES.file)).not.toBeInTheDocument();
    expect(distinctUrls(fetchSpy)).toEqual(["/api/projects", "/api/spaces", "/api/tasks"]);
  });

  it("ngắt Drive giữa phiên: tên file đã tải biến mất dù dữ liệu còn trong cache", async () => {
    const fetchSpy = stubRoutedFetch();

    await renderSuspendedInShell(<DriveToggleProbe query={MATCH_ALL_KEYWORD} />, {
      isDemo: false,
      driveConnected: true,
    });

    await waitFor(() => expect(screen.getByText(API_NAMES.file)).toBeInTheDocument());
    expectGroupHasOnly("doc", API_NAMES.file);
    expect(calledUrls(fetchSpy)).toContain(FILES_URL);

    // Cú bấm đổi `viewerPromise` nên `use()` treo lại.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ngắt Drive" }));
    });

    await waitFor(() => expect(screen.getByTestId("api-docs-state")).toHaveTextContent("connect"));
    expect(screen.queryByText(API_NAMES.file)).not.toBeInTheDocument();
    // Ba nguồn kia không bị ảnh hưởng: chỉ dữ liệu file bị bỏ, không phải cả hộp thoại trắng.
    expectGroupHasOnly("task", API_NAMES.task);
  });

  it("retry() chỉ gọi lại các nguồn đang bật", async () => {
    const fetchSpy = stubRoutedFetch();
    const user = userEvent.setup();

    await renderSuspendedInShell(<ApiGroupsProbe query={MATCH_ALL_KEYWORD} />, {
      isDemo: false,
      driveConnected: false,
    });

    await waitFor(() => expect(screen.getByText(API_NAMES.task)).toBeInTheDocument());
    fetchSpy.mockClear();

    await user.click(screen.getByRole("button", { name: "Thử lại" }));

    await waitFor(() => expect(calledUrls(fetchSpy)).toHaveLength(3));
    expect(distinctUrls(fetchSpy)).toEqual(["/api/projects", "/api/spaces", "/api/tasks"]);
  });
});
