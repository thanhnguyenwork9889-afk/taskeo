import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense, useMemo, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchGroupId } from "@/shared/utils/search";
import type { DriveFileItem, Task } from "@/shared/types/types";
import { createTask } from "@/modules/workspace/services/workspace-actions";
import { updateWorkspace } from "@/modules/workspace/store/workspace-store";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell, renderSuspendedInShell, RENDER_NOW } from "@/test/render";
import type { NamedOption } from "@/shared/types/types";
import { SearchDialog } from "@/modules/search/components/search-dialog";
import { UIContext, useUI, type ViewerInfo } from "@/shared/components/layout/ui-context";
import { useApiSearchResults, useDemoSearchResults } from "./use-search-data";

// Chế độ demo của hộp thoại tìm kiếm **không gửi request nào** (T024 · P2).
//
// **Tên file là `use-search-data.hook.test.tsx`, không phải `use-search-data.test.tsx`** (phát hiện
// N1 của vòng review 2): bên cạnh đây đã có `use-search-data.test.ts` (logic thuần, T023), và
// `tsconfig.json` dùng `include: ["**/*.ts", "**/*.tsx"]` — TypeScript áp **thứ tự ưu tiên đuôi
// file**, nên khi hai file trùng tên gốc thì bản `.tsx` bị **loại im lặng** khỏi chương trình.
// Đã gặp thật: `tsc --listFilesOnly` không in file này, tức 10 ca dưới đây **không được kiểm kiểu**
// chút nào (và lời hứa "đổi schema là lỗi biên dịch" thành rỗng). Đừng đổi lại tên;
// luật chung ghi ở `docs/07-workflow.md`, mục "Hai tầng test".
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
vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

/** Tên không trùng bất cứ gì trong `modules/workspace/services/seed.ts`, và chuẩn hoá xong vẫn là một từ khoá lạ. */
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
 * thuộc chuỗi cụ thể trong `modules/workspace/services/seed.ts`.
 */
function resetWorkspace() {
  window.localStorage.clear();
  updateWorkspace((current) => ({ ...current, spaces: [], projects: [], tasks: [], files: [], activities: [] }));
}

function seedUniqueTask() {
  updateWorkspace((current) => createTask(current, { title: UNIQUE_TASK_TITLE, spaceId: null }, RENDER_NOW));
}

// Chỉ dọn store: số lần gọi của mọi spy (router giả, `fetch`) do `clearMocks: true` của project
// `jsdom` xoá trước từng test (xem `vitest.config.mts`), nên reset tay là thứ không gì giữ (N4).
beforeEach(() => {
  resetWorkspace();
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

  // Cổng `open` phải được kiểm ở chế độ **configured** (review R1): đặt `isDemo: true` ở đây là
  // test rỗng — `isDemo` đã tắt cả bốn cổng nên `open` không tham gia, và hardcode `open: true`
  // trong `searchQueryGates` vẫn xanh. Cặp ca này (`open: false` ↔ ca đối chiếu `open` ngay dưới)
  // chỉ khác nhau đúng một cờ, nên nó là chỗ duy nhất giữ cổng `open`.
  it("chế độ configured: hộp thoại chưa mở thì không gửi request nào", async () => {
    const fetchSpy = stubFetch();

    await renderSuspendedInShell(<ApiProbe query={UNIQUE_KEYWORD} open={false} />, {
      isDemo: false,
      driveConnected: true,
    });

    expect(await screen.findByTestId("api-state")).toBeInTheDocument();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  // Đối chiếu cho **cả hai** ca trên: nếu không có test này thì chúng có thể xanh vì hook chưa bao
  // giờ chạy (viewer treo mãi, provider sai…) chứ không phải vì cổng đang chắn. Khác ca ngay trên
  // đúng một cờ `open`, khác ca đầu describe đúng một cờ `isDemo`.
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

// ─── Phần nối dây bốn `useQuery` ở chế độ configured (T024 · P4) ────────────────────────────────
//
// Lỗ mà phần này đóng (**đột biến M1**): `useApiSearchResults` có bốn dòng `useQuery(plan.x)`, và
// `plan.projects` / `plan.spaces` trả **cùng kiểu** (`NamedOption[]`) → đổi chỗ đúng hai dòng đó
// thì `tsc` không nói gì và cả bộ test cũ vẫn xanh (ghi trong T023). Mọi cặp khác (`tasks`,
// `files`) khác kiểu nên `tsc` bắt ngay; chứng minh bằng chúng là tự lừa mình.
//
// Vì vậy `fetch` giả ở đây **rẽ theo URL** và mỗi nguồn trả một bản ghi có **tên độc nhất**, rồi
// test khẳng định từng tên nằm trong **đúng nhóm của nó** (và không nằm trong ba nhóm kia) — chứ
// không chỉ "có mặt ở đâu đó", vì đổi chỗ hai nguồn thì cả bốn tên vẫn có mặt.
//
// Đường lỗi (nếu thêm ca) chỉ được dùng **401 / 403**: `search-query.ts` đặt
// `retry: shouldRetryApiQuery` ở từng query nên `retry: false` của `QueryClient` không thắng, và
// 500 sẽ được thử lại một lần → test chập chờn.

/** Một tên cho mỗi nguồn; không tên nào là tiền tố / hậu tố của tên khác, và đều khớp `ZZ`. */
const API_NAMES = { task: "ZZTASK", project: "ZZPROJECT", space: "ZZSPACE", file: "ZZFILE" } as const;

/** Từ khoá khớp **cả bốn** tên ở mức cao nhất (khớp từ đầu `title`). */
const MATCH_ALL_KEYWORD = "ZZ";

/** `GET /api/files?limit=100` của hộp thoại — viết thẳng để test khoá luôn cả hình dạng URL. */
const FILES_URL = "/api/files?limit=100";

/**
 * Một công việc hợp `taskSchema` (đường đọc); chỉ `title` mang tên độc nhất.
 *
 * Kiểu trả về khai **thật** (`Task`), không `unknown` (review R12): thêm field bắt buộc vào schema
 * thì đây là lỗi biên dịch, chứ không phải một lỗi parse khó đọc lúc chạy.
 */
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

/** Một hàng `{ id, name, description }` cho `/api/spaces` và `/api/projects` (`NamedOption`). */
function apiNamed(id: string, name: string): NamedOption {
  return { id, name, description: "" };
}

/**
 * Một file Drive hợp `isDriveFileItem`. Phụ đề (`projectName` / `spaceName`) **không** chứa `ZZ`:
 * nếu có, file sẽ khớp từ khoá qua phụ đề và test không còn kiểm được chính `name`.
 */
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

/** Rẽ theo URL: mỗi route một tên khác nhau. URL lạ → ném, để nối sai route không im lặng. */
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

/** Các URL đã gọi, bỏ trùng và xếp cố định, để so bằng `toEqual` cho một danh sách đầy đủ. */
function distinctUrls(fetchSpy: RoutedFetchSpy): string[] {
  return [...new Set(calledUrls(fetchSpy))].sort();
}

/** Thăm dò `useApiSearchResults`: mỗi nhóm một vùng riêng, kèm nút gọi `retry()`. */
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

/**
 * Nhóm `group` phải chứa **đúng** tên của nguồn mình và không chứa tên của ba nguồn kia.
 *
 * Khẳng định phủ định là phần chịu lực: đổi chỗ `plan.projects` ↔ `plan.spaces` thì cả bốn tên vẫn
 * có mặt trong tài liệu, chỉ sai nhóm.
 */
function expectGroupHasOnly(group: SearchGroupId, title: string): void {
  const node = screen.getByTestId(`group-${group}`);
  expect(within(node).getByText(title)).toBeInTheDocument();
  for (const other of Object.values(API_NAMES)) {
    if (other === title) continue;
    expect(within(node).queryByText(other)).not.toBeInTheDocument();
  }
}

/** Viewer configured; chỉ `driveConnected` đổi giữa hai lần render. */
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

/**
 * Ca S1 của T023: đã tải xong `/api/files` rồi người dùng **ngắt** Drive giữa phiên.
 *
 * Thay `viewerPromise` ngay trong cây (cùng `QueryClient`, cùng `queryKey`) nên dữ liệu file vẫn
 * nằm trong cache sau khi query bị tắt — đúng điều kiện mà hook phải tự lọc.
 */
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

    // Chờ đủ **cả bốn** nguồn về, nếu không thì khẳng định phủ định dưới đây xanh vì chưa tải xong.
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

    // Cú bấm đổi `viewerPromise` nên `use()` **treo lại**. `act` của `user-event` là đồng bộ, lượt
    // render sau khi promise resolve chỉ được xả bởi một `act` **được await** (cùng lý do
    // `renderSuspendedInShell` tồn tại) — không await thì cây cũ bị ẩn và fallback đứng mãi.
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

    // Đúng ba request: `refetch()` không xét `enabled`, nên gọi cả `files.refetch()` là gửi
    // `/api/files` dù người dùng chưa kết nối Drive.
    await waitFor(() => expect(calledUrls(fetchSpy)).toHaveLength(3));
    expect(distinctUrls(fetchSpy)).toEqual(["/api/projects", "/api/spaces", "/api/tasks"]);
  });
});
