import type { ReactNode } from "react";
import { act, render, screen, waitFor, type RenderResult } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { dehydrate, QueryClient, type DehydratedState } from "@tanstack/react-query";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { WORKSPACE_QUERY_KEYS } from "@/shared/constants/query-keys";
import type { WorkspaceState } from "@/shared/types/types";
import { mockRouter, nextNavigationMock } from "@/test/next-navigation";
import { useWorkspace } from "@/modules/workspace/store/workspace-store";
import { AppShell } from "./app-shell";
import { PageGate } from "@/shared/components/layout/page-gate";
import type { ViewerInfo } from "@/shared/components/layout/ui-context";

// Cổng workspace của `AppShell` (T029 · P5): `use(viewerPromise)` → demo / api / signed-out.
// Render **`AppShell` thật** (như `app-shell.test.tsx`) để kiểm đúng thứ tự lớp QueryProvider →
// UIContext → Suspense → WorkspaceGate; con của shell là `Probe` đọc `useWorkspace()`, bọc trong
// `PageGate` như mọi `page.tsx` trong `(app)` (T032). `SLOT` đứng ngoài cổng, ở đúng chỗ Next đặt
// ranh giới kiểm tra instant navigation: nó phải có mặt cả khi shell còn ở khung chờ.
// Sidebar / Topbar / MobileNav / SearchDialog bị thay bằng bản giả vì cùng lý do ở file kia
// (kéo server action, Prisma vào jsdom). Đường lỗi chỉ dùng 401 / 403 (docs/07 "Hai tầng test").
//
// Store demo là state cấp module, nạp localStorage một lần: gieo ở `beforeAll`.

vi.mock("next/navigation", () => nextNavigationMock());

vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn(), signOutAction: vi.fn() }));

vi.mock("./sidebar", () => ({ Sidebar: () => <nav aria-label="Điều hướng (giả)" /> }));

vi.mock("./topbar", () => ({ Topbar: () => null, MobileHeader: () => null }));

vi.mock("./mobile-nav", () => ({ MobileNav: () => null }));

vi.mock("@/modules/search/components/search-dialog", () => ({ SearchDialog: () => null }));

const SKELETON_TEXT = "Đang tải không gian làm việc...";
const WORKSPACE_PATHS = ["/api/spaces", "/api/projects", "/api/tasks", "/api/activities"];

const DEMO_STATE: WorkspaceState = {
  version: 1,
  spaces: [
    { id: "s-demo", name: "Không gian demo", description: "", color: "#2563eb", tint: "#dbeafe", icon: "briefcase", driveFolderId: null },
  ],
  projects: [],
  tasks: [],
  files: [],
  activities: [],
};

const API_SPACE = {
  id: "s1",
  name: "Không gian từ API",
  description: "",
  color: "#2563eb",
  tint: "#dbeafe",
  icon: "briefcase",
  driveFolderId: null,
};

function viewer(isDemo: boolean): ViewerInfo {
  return { name: "Thanh", email: "thanh@example.com", image: null, isDemo, driveConnected: false, calendarConnected: false, calendarEventsConnected: false, gmailConnected: false };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** `status` theo đường dẫn GET; route không nêu trả danh sách rỗng (spaces trả `API_SPACE`). */
type StatusMap = Partial<Record<string, number>>;

function fakeFetch(statusFor: () => StatusMap = () => ({})) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const path = String(input).split("?")[0];
    const status = statusFor()[path];
    if (status) return json({ data: null, error: { message: `Lỗi ${status} ở ${path}` } }, status);
    return json({ data: path === "/api/spaces" ? [API_SPACE] : [], error: null });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function workspaceCalls(fetchMock: ReturnType<typeof vi.fn>, path?: string) {
  return fetchMock.mock.calls.filter(([input]) => {
    const p = String(input).split("?")[0];
    return path ? p === path : WORKSPACE_PATHS.includes(p);
  });
}

function Probe() {
  const state = useWorkspace();
  return (
    <ul aria-label="Không gian">
      {state.spaces.map((space) => (
        <li key={space.id}>{space.name}</li>
      ))}
    </ul>
  );
}

const SLOT_TEST_ID = "page-segment-slot";

function PageSegment() {
  return (
    <>
      <span data-testid={SLOT_TEST_ID} />
      <PageGate>
        <Probe />
      </PageGate>
    </>
  );
}

async function renderShell(
  viewerPromise: Promise<ViewerInfo | null>,
  children: ReactNode = <PageSegment />,
  workspaceStatePromise?: Promise<DehydratedState | null>,
): Promise<RenderResult> {
  let result!: RenderResult;
  await act(async () => {
    result = render(
      <AppShell viewerPromise={viewerPromise} workspaceStatePromise={workspaceStatePromise}>
        {children}
      </AppShell>,
    );
  });
  return result;
}

/** Trạng thái mà `prefetchWorkspace` của server gửi xuống: bốn danh sách đã `dehydrate`. */
function prefetchedState(spaces: unknown[] = [API_SPACE]): DehydratedState {
  const client = new QueryClient();
  client.setQueryData(WORKSPACE_QUERY_KEYS.spaces, spaces);
  client.setQueryData(WORKSPACE_QUERY_KEYS.projects, []);
  client.setQueryData(WORKSPACE_QUERY_KEYS.tasks, []);
  client.setQueryData(WORKSPACE_QUERY_KEYS.activities, []);
  return dehydrate(client);
}

beforeAll(() => {
  window.localStorage.setItem("workspace-next:v1", JSON.stringify(DEMO_STATE));
});

describe("AppShell · chế độ demo", () => {
  it("hiện dữ liệu localStorage, không request nào tới 4 route workspace", async () => {
    const fetchMock = fakeFetch();
    await renderShell(Promise.resolve(viewer(true)));

    expect(await screen.findByText("Không gian demo")).toBeInTheDocument();
    expect(workspaceCalls(fetchMock)).toHaveLength(0);
  });
});

describe("AppShell · configured", () => {
  it("đang chờ phiên (như lúc prerender) → khung chờ, chưa fetch", async () => {
    const fetchMock = fakeFetch();
    await renderShell(new Promise<ViewerInfo | null>(() => {}));

    expect(screen.getByText(SKELETON_TEXT)).toBeInTheDocument();
    expect(screen.getByTestId(SLOT_TEST_ID)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Không gian" })).not.toBeInTheDocument();
    expect(workspaceCalls(fetchMock)).toHaveLength(0);
  });

  it("GET đang tải → khung chờ, không hiện trang", async () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    await renderShell(Promise.resolve(viewer(false)));

    await waitFor(() => expect(workspaceCalls(fetchMock)).toHaveLength(4));
    expect(screen.getByText(SKELETON_TEXT)).toBeInTheDocument();
    expect(screen.getByTestId(SLOT_TEST_ID)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Không gian" })).not.toBeInTheDocument();
  });

  it("đủ 4 GET → trang đọc dữ liệu API qua useWorkspace(), không phải store demo", async () => {
    fakeFetch();
    await renderShell(Promise.resolve(viewer(false)));

    expect(await screen.findByText("Không gian từ API")).toBeInTheDocument();
    expect(screen.queryByText("Không gian demo")).not.toBeInTheDocument();
    expect(screen.queryByText(SKELETON_TEXT)).not.toBeInTheDocument();
    expect(screen.getByTestId(SLOT_TEST_ID)).toBeInTheDocument();
  });

  it("GET bị 403 → khối lỗi có thông điệp; Thử lại gọi lại route lỗi rồi hiện trang", async () => {
    const user = userEvent.setup();
    let failTasks = true;
    const fetchMock = fakeFetch(() => (failTasks ? { "/api/tasks": 403 } : {}));
    await renderShell(Promise.resolve(viewer(false)));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Lỗi 403 ở /api/tasks");
    expect(screen.queryByRole("list", { name: "Không gian" })).not.toBeInTheDocument();
    expect(workspaceCalls(fetchMock, "/api/tasks")).toHaveLength(1);

    failTasks = false;
    await user.click(screen.getByRole("button", { name: "Thử lại" }));

    expect(await screen.findByText("Không gian từ API")).toBeInTheDocument();
    expect(workspaceCalls(fetchMock, "/api/tasks")).toHaveLength(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("GET bị 401 → về /login, chỉ hiện khung chờ (không khối lỗi)", async () => {
    fakeFetch(() => ({ "/api/spaces": 401 }));
    await renderShell(Promise.resolve(viewer(false)));

    await waitFor(() => expect(mockRouter().replace).toHaveBeenCalledWith("/login"));
    expect(screen.getByText(SKELETON_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("AppShell · dữ liệu server tải trước (T089)", () => {
  it("có trạng thái tải trước → trang có dữ liệu ngay, không request nào tới 4 route workspace", async () => {
    const fetchMock = fakeFetch();
    await renderShell(Promise.resolve(viewer(false)), <PageSegment />, Promise.resolve(prefetchedState()));

    expect(await screen.findByText("Không gian từ API")).toBeInTheDocument();
    expect(screen.queryByText(SKELETON_TEXT)).not.toBeInTheDocument();
    expect(workspaceCalls(fetchMock)).toHaveLength(0);
  });

  it("trạng thái tải trước thiếu một danh sách (server lỗi một query) → chỉ route đó được tải ở client", async () => {
    const client = new QueryClient();
    client.setQueryData(WORKSPACE_QUERY_KEYS.spaces, [API_SPACE]);
    client.setQueryData(WORKSPACE_QUERY_KEYS.projects, []);
    client.setQueryData(WORKSPACE_QUERY_KEYS.activities, []);
    const fetchMock = fakeFetch();
    await renderShell(Promise.resolve(viewer(false)), <PageSegment />, Promise.resolve(dehydrate(client)));

    expect(await screen.findByText("Không gian từ API")).toBeInTheDocument();
    expect(workspaceCalls(fetchMock).map(([input]) => String(input).split("?")[0])).toEqual(["/api/tasks"]);
  });

  it("trạng thái null (demo / chưa đăng nhập / server lỗi) → client tải như trước", async () => {
    const fetchMock = fakeFetch();
    await renderShell(Promise.resolve(viewer(false)), <PageSegment />, Promise.resolve(null));

    expect(await screen.findByText("Không gian từ API")).toBeInTheDocument();
    expect(workspaceCalls(fetchMock)).toHaveLength(4);
  });

  it("trạng thái tải trước chưa về (promise treo) → khung chờ, chưa fetch, slot trang vẫn có mặt", async () => {
    const fetchMock = fakeFetch();
    await renderShell(Promise.resolve(viewer(false)), <PageSegment />, new Promise<DehydratedState | null>(() => {}));

    expect(screen.getByText(SKELETON_TEXT)).toBeInTheDocument();
    expect(screen.getByTestId(SLOT_TEST_ID)).toBeInTheDocument();
    expect(workspaceCalls(fetchMock)).toHaveLength(0);
  });

  it("chế độ demo bỏ qua trạng thái tải trước (không mount provider API)", async () => {
    const fetchMock = fakeFetch();
    await renderShell(Promise.resolve(viewer(true)), <PageSegment />, Promise.resolve(prefetchedState()));

    expect(await screen.findByText("Không gian demo")).toBeInTheDocument();
    expect(screen.queryByText("Không gian từ API")).not.toBeInTheDocument();
    expect(workspaceCalls(fetchMock)).toHaveLength(0);
  });
});

describe("AppShell · chưa có phiên (đã bật đăng nhập)", () => {
  it("viewer null → về /login, khung chờ, không đọc store demo và không fetch", async () => {
    const fetchMock = fakeFetch();
    await renderShell(Promise.resolve(null));

    await waitFor(() => expect(mockRouter().replace).toHaveBeenCalledWith("/login"));
    expect(screen.getByText(SKELETON_TEXT)).toBeInTheDocument();
    expect(screen.queryByText("Không gian demo")).not.toBeInTheDocument();
    expect(workspaceCalls(fetchMock)).toHaveLength(0);
  });
});
