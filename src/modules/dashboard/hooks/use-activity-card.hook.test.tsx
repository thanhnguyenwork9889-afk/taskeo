import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { Suspense, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { UIContext, type UIContextValue, type ViewerInfo } from "@/shared/components/layout/ui-context";
import { toISODate } from "@/shared/utils/dates";
import type { Activity, ISODate } from "@/shared/types/types";
import { RENDER_NOW } from "@/test/render";
import { activityWindowFrom } from "@/modules/dashboard/services/activity-card-state";
import { useActivityCard } from "./use-activity-card";

// Chỗ nối `useUI().today` → `activityWindowFrom` → `activitiesQueryOptions({ from })` của hook thẻ
// "Hoạt động của tôi" (T039 · R1), và việc giữ dữ liệu cũ khi `today` đổi lúc nửa đêm (R2).
// Không dùng `renderInShell` vì cần đổi `today` của `UIContext` giữa hai lượt render; provider dựng
// đúng thứ tự của `app-shell.tsx`: QueryClient → UIContext → Suspense. Hook không chạm router.
// Tên `.hook.test.tsx`: docs/07 "Hai tầng test".

const TODAY: ISODate = toISODate(RENDER_NOW);
const NEXT_DAY: ISODate = toISODate(new Date(RENDER_NOW.getTime() + 24 * 60 * 60 * 1000));
const ACTIVITY_PREFIX = "/api/activities?limit=200&from=";

function activity(id: string): Activity {
  return { id, type: "task_done", entityId: null, message: `Hoàn thành ${id}`, createdAt: "2026-12-01T08:00:00.000Z" };
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

function expectedActivitiesUrl(today: ISODate): string {
  return `${ACTIVITY_PREFIX}${encodeURIComponent(activityWindowFrom(today))}`;
}

/** Callback của `stubFetch` ném `Response` này (reject) để `/api/activities` trả đúng mã lỗi đó. */
function httpError(status: number): Response {
  return new Response(JSON.stringify({ data: null, error: { message: "lỗi giả" } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * `/api/tasks/stats…` → số liệu rỗng; `/api/activities…` → `activities(url)` (có thể treo bằng promise;
 * reject bằng `httpError(status)` thì trả mã lỗi đó).
 */
function stubFetch(activities: (url: string) => Promise<Activity[]>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith("/api/tasks/stats")) {
      return json({ data: { total: 0, done: 0, todo: 0, inProgress: 0, overdue: 0, recentDoneTaskIds: [] }, error: null });
    }
    if (url.startsWith("/api/activities")) {
      try {
        return json({ data: await activities(url), error: null });
      } catch (error) {
        if (error instanceof Response) return error;
        throw error;
      }
    }
    throw new Error(`Không có route giả cho ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const urls = () => fetchMock.mock.calls.map(([input]) => String(input));
  return {
    fetchMock,
    activityUrls: () => urls().filter((url) => url.startsWith("/api/activities")),
    statsUrls: () => urls().filter((url) => url.startsWith("/api/tasks/stats")),
    tasksListCalls: () => urls().filter((url) => url === "/api/tasks").length,
  };
}

function Probe() {
  const { state, activities } = useActivityCard();
  return (
    <p data-testid="probe">
      {state}:{activities.map((item) => item.id).join(",")}
    </p>
  );
}

/** Dựng provider một lần; `rerender(today)` đổi `today` mà giữ nguyên QueryClient và viewer. */
async function renderProbe(today: ISODate, isDemo: boolean) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  const viewer: ViewerInfo = {
    name: "Thanh",
    email: "thanh@example.com",
    image: null,
    isDemo,
    driveConnected: false,
    calendarConnected: false,
    calendarEventsConnected: false,
    gmailConnected: false,
  };
  const viewerPromise = Promise.resolve(viewer);
  const tree = (day: ISODate): ReactNode => {
    const value: UIContextValue = {
      viewerPromise,
      now: RENDER_NOW,
      today: day,
      query: "",
      setQuery: vi.fn(),
      notify: vi.fn(),
      openCreate: vi.fn(),
      openSearch: vi.fn(),
    };
    return (
      <QueryClientProvider client={queryClient}>
        <UIContext.Provider value={value}>
          <Suspense fallback={<p>Đang tải (test)</p>}>
            <Probe />
          </Suspense>
        </UIContext.Provider>
      </QueryClientProvider>
    );
  };
  // `useViewer()` suspend ở lượt đầu: phải là `act` được await (xem `renderSuspendedInShell`).
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(tree(today));
  });
  return { rerender: (day: ISODate) => result.rerender(tree(day)) };
}

const probeText = () => screen.getByTestId("probe").textContent;

describe("useActivityCard · from theo today", () => {
  it("configured → GET /api/activities?limit=200&from=<activityWindowFrom(today)>", async () => {
    const server = stubFetch(async () => [activity("a1")]);
    await renderProbe(TODAY, false);

    await waitFor(() => expect(probeText()).toBe("ready:a1"));
    expect(server.activityUrls()).toEqual([expectedActivitiesUrl(TODAY)]);
    expect(server.activityUrls()[0].startsWith(ACTIVITY_PREFIX)).toBe(true);
  });

  it("demo → không gọi fetch", async () => {
    const server = stubFetch(async () => [activity("a1")]);
    await renderProbe(TODAY, true);

    await waitFor(() => expect(probeText()).toBe("demo:"));
    expect(server.fetchMock).not.toHaveBeenCalled();
  });

  it("today đổi → gọi from mới và số liệu công việc mới; lúc chờ vẫn ready với dữ liệu cũ", async () => {
    let resolveNext: (items: Activity[]) => void = () => {};
    const server = stubFetch((url) =>
      url === expectedActivitiesUrl(TODAY)
        ? Promise.resolve([activity("a1")])
        : new Promise<Activity[]>((resolve) => (resolveNext = resolve)),
    );
    const view = await renderProbe(TODAY, false);
    await waitFor(() => expect(probeText()).toBe("ready:a1"));

    view.rerender(NEXT_DAY);
    await waitFor(() => expect(server.activityUrls()).toEqual([expectedActivitiesUrl(TODAY), expectedActivitiesUrl(NEXT_DAY)]));
    // Request cửa sổ mới còn treo: không nháy khung chờ, vẫn hiện số của cửa sổ cũ.
    expect(probeText()).toBe("ready:a1");
    // Số liệu công việc (server tính `overdue` theo `today`) cũng tải lại theo ngày mới; không bao giờ tải cả danh sách.
    await waitFor(() => expect(server.statsUrls()).toHaveLength(2));
    expect(server.statsUrls()[0]).toContain(`today=${TODAY}`);
    expect(server.statsUrls()[1]).toContain(`today=${NEXT_DAY}`);
    expect(server.tasksListCalls()).toBe(0);

    await act(async () => resolveNext([activity("a2")]));
    await waitFor(() => expect(probeText()).toBe("ready:a2"));
  });

  // Hành vi đã đúng từ T039 (R2: key mới lỗi thì TanStack bỏ placeholder) nhưng chưa có test khoá lại (T126).
  it("today đổi, request cửa sổ mới trả 401 → bỏ dữ liệu cũ, thẻ hiện lỗi (không giữ số cũ mãi)", async () => {
    const server = stubFetch((url) =>
      url === expectedActivitiesUrl(TODAY) ? Promise.resolve([activity("a1")]) : Promise.reject(httpError(401)),
    );
    const view = await renderProbe(TODAY, false);
    await waitFor(() => expect(probeText()).toBe("ready:a1"));

    view.rerender(NEXT_DAY);

    await waitFor(() => expect(probeText()).toMatch(/^error:/));
    expect(probeText()).toBe("error:");
    expect(server.activityUrls()).toEqual([expectedActivitiesUrl(TODAY), expectedActivitiesUrl(NEXT_DAY)]);
  });
});
