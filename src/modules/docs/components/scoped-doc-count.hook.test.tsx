import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import { UIContext, type ViewerInfo } from "@/shared/components/layout/ui-context";
import { driveFileCountsQueryOptions } from "../services/drive-file-counts-api";
import { ScopedDocCount } from "./scoped-doc-count";

// T060 · R13: `enabled: false` vẫn trả data đã cache → ngắt kết nối rồi phải về "–", không giữ số cũ.

const VIEWER_ON: ViewerInfo = {
  name: "Thanh",
  email: "thanh@example.com",
  image: null,
  isDemo: false,
  driveConnected: true,
  calendarConnected: false,
  calendarEventsConnected: false,
  gmailConnected: false,
};
const VIEWER_OFF: ViewerInfo = { ...VIEWER_ON, driveConnected: false };

describe("ScopedDocCount · ngắt kết nối", () => {
  it("đã có số rồi ngắt kết nối Drive → '–'", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(driveFileCountsQueryOptions().queryKey, {
      spaces: { s1: { count: 3, capped: false } },
      projects: {},
    });
    const tree = (viewer: ViewerInfo) => (
      <QueryClientProvider client={queryClient}>
        <UIContext.Provider
          value={{
            viewerPromise: Promise.resolve(viewer),
            now: new Date("2026-12-01T09:00:00.000Z"),
            today: "2026-12-01",
            query: "",
            setQuery: vi.fn(),
            notify: vi.fn(),
            openCreate: vi.fn(),
            openSearch: vi.fn(),
          }}
        >
          <Suspense fallback={null}>
            <ScopedDocCount scope={{ kind: "space", spaceId: "s1" }} demo="demo" />
          </Suspense>
        </UIContext.Provider>
      </QueryClientProvider>
    );
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(tree(VIEWER_ON));
    });
    expect(view.container).toHaveTextContent("3");

    await act(async () => {
      view.rerender(tree(VIEWER_OFF));
    });

    expect(view.container).toHaveTextContent("–");
    expect(view.container).not.toHaveTextContent("3");
  });
});
