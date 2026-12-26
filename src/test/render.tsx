import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, type RenderResult } from "@testing-library/react";
import { Suspense, type ReactElement, type ReactNode } from "react";
import { vi, type Mock } from "vitest";
import { UIContext, type CreateRequest, type UIContextValue, type ViewerInfo } from "@/shared/components/layout/ui-context";
import { WorkspaceLoadError } from "@/modules/shell/components/workspace/workspace-load-error";
import { toISODate } from "@/shared/utils/dates/dates";
import { DemoWorkspaceProvider } from "@/modules/workspace/store/demo-workspace-provider";
import { ApiWorkspaceProvider } from "@/modules/workspace/store/workspace-api-provider";
import { mockRouter, type MockRouter } from "./next-navigation";

// Test đường lỗi nên dùng 401 / 403: query đặt `retry` riêng nên 500 có thể bị thử lại và làm test chập chờn.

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
  calendarEventsConnected?: boolean;
  gmailConnected?: boolean;
  viewer?: Partial<ViewerInfo>;
  viewerPromise?: Promise<ViewerInfo | null>;
  now?: Date;
  /** Từ khoá của ô lọc ở topbar (`useUI().query`), không phải của hộp thoại tìm kiếm. */
  query?: string;
  suspenseFallback?: ReactNode;
  workspace?: WorkspaceProviderKind;
}

export type WorkspaceProviderKind = "demo" | "api" | "none";

export interface RenderInShellResult extends RenderResult {
  notify: Mock<(message: string) => void>;
  openCreate: Mock<(request: CreateRequest) => void>;
  openSearch: Mock<() => void>;
  setQuery: Mock<(value: string) => void>;
  onUnauthorized: Mock<() => void>;
  queryClient: QueryClient;
  router: MockRouter;
}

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

/** `renderInShell` chỉ đủ cho component không bao giờ suspend (không chạm `useViewer()`). */
export async function renderSuspendedInShell(
  ui: ReactElement,
  options: RenderInShellOptions = {},
): Promise<RenderInShellResult> {
  // `act` gọi callback đồng bộ, nên biến chắc chắn đã được gán khi tới `return`.
  let result!: RenderInShellResult;
  await act(async () => {
    result = renderInShell(ui, options);
  });
  return result;
}
