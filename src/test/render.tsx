import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, type RenderResult } from "@testing-library/react";
import { Suspense, type ReactElement, type ReactNode } from "react";
import { vi, type Mock } from "vitest";
import { UIContext, type CreateRequest, type UIContextValue, type ViewerInfo } from "@/shared/components/layout/ui-context";
import { WorkspaceLoadError } from "@/modules/shell/components/workspace-load-error";
import { toISODate } from "@/shared/utils/dates";
import { DemoWorkspaceProvider } from "@/modules/workspace/store/demo-workspace-provider";
import { ApiWorkspaceProvider } from "@/modules/workspace/store/workspace-api-provider";
import { mockRouter, type MockRouter } from "./next-navigation";

// Helper render dùng chung cho test component (T024 · P2). Dựng lại **đúng** các lớp provider mà
// `app-shell.tsx` dựng, cùng thứ tự: `QueryClientProvider` ngoài → `UIContext.Provider` trong →
// `<Suspense>` (vì `useViewer()` gọi `use(viewerPromise)`, và `AppShell` cũng bọc Suspense quanh
// hộp thoại). Sai thứ tự là test xanh / đỏ vì lý do không liên quan đến code nghiệp vụ.
//
// **`Promise.resolve()` vẫn suspend một tick.** React treo component ngay lần đầu `use()` gặp một
// promise, kể cả promise đã resolve, rồi render lại ở microtask sau. Nên mọi khẳng định sau
// `renderInShell(...)` phải qua `await screen.findBy…` / `await waitFor(...)`; `screen.getBy…`
// ngay sau khi render chỉ thấy `fallback`.
//
// **Mỗi test một `QueryClient`** (`retry: false`): cache rò rỉ giữa các test là nguồn chập chờn số
// một. Lưu ý `search-query.ts` đặt `retry: shouldRetryApiQuery` ở **từng** query options, và
// options của query **thắng** default của client → test đường lỗi chỉ dùng **401 / 403** (hai mã
// `shouldRetryApiQuery` không thử lại). Giả lỗi **500** là query sẽ retry một lần và test chập chờn.
//
// Router giả: xem `next-navigation.ts`. Helper này **không** gọi `vi.mock` — mỗi file test tự khai.
//
// **Provider workspace (T029 · P5).** `AppShell` bọc trang trong `WorkspaceGate` (demo →
// `DemoWorkspaceProvider`, configured → `ApiWorkspaceProvider`). Helper chọn theo `workspace`:
// mặc định `"demo"` khi `isDemo` (mặc định), `"none"` khi `isDemo: false` — không provider, các hook
// rơi về store demo toàn cục như trước T029, để test configured cũ (chỉ test hộp thoại / Drive) không
// bỗng gọi 4 route GET workspace. Test cần dữ liệu / thao tác ghi qua API truyền `workspace: "api"`
// và mock `fetch` cho `/api/spaces|projects|tasks|activities`.

/** Thời điểm cố định cho `now` / `today`; test nào cần mốc khác thì truyền `now`. */
export const RENDER_NOW = new Date("2026-12-01T09:00:00.000Z");

const DEFAULT_VIEWER: ViewerInfo = {
  name: "Thanh",
  email: "thanh@example.com",
  image: null,
  isDemo: true,
  driveConnected: false,
  calendarConnected: false,
  calendarEventsConnected: false,
  gmailConnected: false,
};

export interface RenderInShellOptions {
  /** Chế độ demo (mặc định `true`: app phải chạy được không cần `.env.local`). */
  isDemo?: boolean;
  driveConnected?: boolean;
  calendarConnected?: boolean;
  /** Đã cấp `calendar.events` (công tắc lịch trong drawer công việc, T030). */
  calendarEventsConnected?: boolean;
  /** Đã cấp `gmail.labels` (thẻ Gmail, T096). */
  gmailConnected?: boolean;
  /** Ghi đè các trường còn lại của `ViewerInfo` (tên, email, ảnh). */
  viewer?: Partial<ViewerInfo>;
  /**
   * Promise viewer tự dựng, **thay cho** các cờ ở trên. Truyền một promise chưa resolve để test
   * nhánh `fallback` của `<Suspense>`; truyền `Promise.resolve(null)` để test ca chưa có phiên.
   */
  viewerPromise?: Promise<ViewerInfo | null>;
  now?: Date;
  /** Từ khoá của ô lọc ở topbar (`useUI().query`), không phải của hộp thoại tìm kiếm. */
  query?: string;
  /** `fallback` của `<Suspense>` bọc ngoài; mặc định một dòng nhận ra được bằng `getByText`. */
  suspenseFallback?: ReactNode;
  /**
   * Provider workspace bọc quanh `ui`: `"demo"` (store localStorage), `"api"` (TanStack Query, cần
   * mock `fetch`; lỗi ghi → `notify`, 401 → `onUnauthorized`), `"none"` (không provider, hook rơi về
   * store toàn cục). Mặc định `"demo"` nếu `isDemo !== false`, ngược lại `"none"`.
   */
  workspace?: WorkspaceProviderKind;
}

export type WorkspaceProviderKind = "demo" | "api" | "none";

export interface RenderInShellResult extends RenderResult {
  notify: Mock<(message: string) => void>;
  openCreate: Mock<(request: CreateRequest) => void>;
  openSearch: Mock<() => void>;
  setQuery: Mock<(value: string) => void>;
  /** `onUnauthorized` truyền cho `ApiWorkspaceProvider` (chỉ được gọi khi `workspace: "api"`). */
  onUnauthorized: Mock<() => void>;
  queryClient: QueryClient;
  /** Cùng object với `mockRouter()`; chỉ có spy khi file test đã `vi.mock("next/navigation", …)`. */
  router: MockRouter;
}

/** Chữ của `fallback` mặc định, để test khẳng định được là đang treo. */
export const SUSPENSE_FALLBACK_TEXT = "Đang tải (test)";

function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
}

function buildViewerPromise(options: RenderInShellOptions): Promise<ViewerInfo | null> {
  if (options.viewerPromise) return options.viewerPromise;
  return Promise.resolve({
    ...DEFAULT_VIEWER,
    ...options.viewer,
    isDemo: options.isDemo ?? DEFAULT_VIEWER.isDemo,
    driveConnected: options.driveConnected ?? DEFAULT_VIEWER.driveConnected,
    calendarConnected: options.calendarConnected ?? DEFAULT_VIEWER.calendarConnected,
    calendarEventsConnected: options.calendarEventsConnected ?? DEFAULT_VIEWER.calendarEventsConnected,
    gmailConnected: options.gmailConnected ?? DEFAULT_VIEWER.gmailConnected,
  });
}

interface WorkspaceWrapperProps {
  kind: WorkspaceProviderKind;
  fallback: ReactNode;
  onError: (message: string) => void;
  onUnauthorized: () => void;
  children: ReactNode;
}

/** Lớp provider workspace như `WorkspaceGate` của `AppShell` (khối lỗi dùng đúng `WorkspaceLoadError`). */
function WorkspaceWrapper({ kind, fallback, onError, onUnauthorized, children }: WorkspaceWrapperProps) {
  if (kind === "none") return children;
  if (kind === "demo") return <DemoWorkspaceProvider fallback={fallback}>{children}</DemoWorkspaceProvider>;
  return (
    <ApiWorkspaceProvider
      fallback={fallback}
      renderError={({ message, retry }) => <WorkspaceLoadError message={message} onRetry={retry} />}
      onError={onError}
      onUnauthorized={onUnauthorized}
    >
      {children}
    </ApiWorkspaceProvider>
  );
}

/**
 * Render một component của app với đủ provider của `AppShell`.
 *
 * Trả về các spy của context để test khẳng định hành vi thay vì đọc DOM phụ: `notify` (toast),
 * `openCreate` (hộp thoại tạo mới), `openSearch`, `setQuery`, cùng `queryClient` và `router`.
 */
export function renderInShell(ui: ReactElement, options: RenderInShellOptions = {}): RenderInShellResult {
  const { now: nowOption, query = "", suspenseFallback } = options;

  const notify: Mock<(message: string) => void> = vi.fn();
  const openCreate: Mock<(request: CreateRequest) => void> = vi.fn();
  const openSearch: Mock<() => void> = vi.fn();
  const setQuery: Mock<(value: string) => void> = vi.fn();
  const onUnauthorized: Mock<() => void> = vi.fn();
  const workspace = options.workspace ?? (options.isDemo === false ? "none" : "demo");
  const queryClient = createTestQueryClient();
  const now = nowOption ?? RENDER_NOW;

  const value: UIContextValue = {
    viewerPromise: buildViewerPromise(options),
    now,
    today: toISODate(now),
    query,
    setQuery,
    notify,
    openCreate,
    openSearch,
  };

  const fallback = suspenseFallback ?? <p>{SUSPENSE_FALLBACK_TEXT}</p>;

  const result = render(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <UIContext.Provider value={value}>
          <Suspense fallback={fallback}>
            <WorkspaceWrapper kind={workspace} fallback={fallback} onError={notify} onUnauthorized={onUnauthorized}>
              {children}
            </WorkspaceWrapper>
          </Suspense>
        </UIContext.Provider>
      </QueryClientProvider>
    ),
  });

  return { ...result, notify, openCreate, openSearch, setQuery, onUnauthorized, queryClient, router: mockRouter() };
}

/**
 * Như `renderInShell` nhưng dành cho component **suspend ngay lượt render đầu** — tức mọi component
 * gọi `useViewer()`, dù boundary bắt nó là `<Suspense>` của helper này hay một boundary bên trong
 * chính nó (`SearchDialog` bọc trong `Modal`).
 *
 * Vì sao cần: `render()` của RTL chạy trong một `act()` **đồng bộ**. Lượt đầu suspend thì React xếp
 * lượt render lại vào hàng chờ của `act`, mà hàng chờ đó chỉ được xả bởi một `act` **được await**
 * (React in hẳn cảnh báo "A component suspended inside an `act` scope, but the `act` call was not
 * awaited"). Không await thì `screen.findBy…` chờ mãi ở `fallback`, hoặc — nếu boundary nằm bên
 * trong — test vẫn xanh nhưng đang gõ vào ô nhập **của fallback**.
 *
 * `renderInShell` chỉ đủ cho component không bao giờ suspend (không chạm `useViewer()`).
 */
export async function renderSuspendedInShell(
  ui: ReactElement,
  options: RenderInShellOptions = {},
): Promise<RenderInShellResult> {
  // `let result!: RenderInShellResult`, **không** `… | null`: TS không biết callback của `act` đã
  // chạy, nên với kiểu `| null` nó thu hẹp `result` thành `never` ngay sau `if (!result) throw` và
  // `return result` không còn được kiểm kiểu gì cả — đổi `RenderInShellResult` cũng không ai báo.
  // `act` gọi callback đồng bộ, nên biến chắc chắn đã được gán khi tới `return`.
  let result!: RenderInShellResult;
  await act(async () => {
    result = renderInShell(ui, options);
  });
  return result;
}
