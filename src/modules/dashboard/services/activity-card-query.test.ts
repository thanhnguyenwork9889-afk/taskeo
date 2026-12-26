import { keepPreviousData } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY_LIST_MAX } from "@/shared/schemas/validation";
import { shouldRetryActivityCard } from "./activity-card-api";
import {
  ACTIVITY_CARD_ACTIVITY_LIMIT,
  API_ACTIVITIES_QUERY_KEY,
  API_TASKS_QUERY_KEY,
  activitiesQueryKey,
  activitiesQueryOptions,
  taskStatsQueryKey,
  taskStatsQueryOptions,
  type ActivitiesQueryInput,
  type TaskStatsQueryInput,
} from "./activity-card-query";

const TODAY = "2026-12-03";
const FROM = "2026-12-02T17:00:00.000Z";
const FROM_NEXT_DAY = "2026-12-03T17:00:00.000Z";
const FROM_ENCODED = "2026-12-02T17%3A00%3A00.000Z";
const STATS_BASE: TaskStatsQueryInput = { isDemo: false, today: TODAY, from: FROM };
const ACTIVITIES_BASE: ActivitiesQueryInput = { isDemo: false, limit: ACTIVITY_CARD_ACTIVITY_LIMIT, from: FROM };

/** Gộp key thành chuỗi để kiểm có / không có ngày ở bất kỳ phần tử nào (kể cả trong object params). */
function flattenKey(key: readonly unknown[]): string {
  return JSON.stringify(key);
}

function okResponse(): Response {
  return new Response(JSON.stringify({ data: [], error: null }), { status: 200 });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ACTIVITY_CARD_ACTIVITY_LIMIT", () => {
  it("bằng trần ACTIVITY_LIST_MAX của server, tức 200", () => {
    expect(ACTIVITY_LIST_MAX).toBe(200);
    expect(ACTIVITY_CARD_ACTIVITY_LIMIT).toBe(200);
  });
});

describe("activitiesQueryKey", () => {
  it("API_ACTIVITIES_QUERY_KEY là tiền tố, params nối sau", () => {
    const params = { limit: 50 };
    const key = activitiesQueryKey(params);
    expect(API_ACTIVITIES_QUERY_KEY).toEqual(["api-activities"]);
    expect(key).toEqual(["api-activities", params]);
    expect(key.slice(0, API_ACTIVITIES_QUERY_KEY.length)).toEqual([...API_ACTIVITIES_QUERY_KEY]);
  });

  it("đổi limit → key khác", () => {
    expect(activitiesQueryKey({ limit: 50 })).not.toEqual(activitiesQueryKey({ limit: 200 }));
  });

  it("đổi from → key khác", () => {
    expect(activitiesQueryKey({ limit: 200, from: FROM })).not.toEqual(activitiesQueryKey({ limit: 200, from: FROM_NEXT_DAY }));
  });
});

describe("taskStatsQueryOptions (T088)", () => {
  it("demo → không gọi API (enabled false)", () => {
    expect(taskStatsQueryOptions({ ...STATS_BASE, isDemo: true }).enabled).toBe(false);
  });

  it("configured → gọi API", () => {
    expect(taskStatsQueryOptions(STATS_BASE).enabled).toBe(true);
  });

  it("queryKey dưới tiền tố api-tasks (để invalidate theo tiền tố vẫn trúng) và chứa today + from", () => {
    const { queryKey } = taskStatsQueryOptions(STATS_BASE);
    expect(queryKey).toEqual(["api-tasks", "stats", { today: TODAY, from: FROM }]);
    expect(API_TASKS_QUERY_KEY).toEqual(["api-tasks"]);
    expect(queryKey.slice(0, API_TASKS_QUERY_KEY.length)).toEqual([...API_TASKS_QUERY_KEY]);
    expect(taskStatsQueryKey({ a: 1 })).toEqual(["api-tasks", "stats", { a: 1 }]);
  });

  it("sang ngày mới → key khác (server tính lại overdue), cùng tiền tố", () => {
    const today = taskStatsQueryOptions(STATS_BASE).queryKey;
    const tomorrow = taskStatsQueryOptions({ ...STATS_BASE, today: "2026-12-04", from: FROM_NEXT_DAY }).queryKey;
    expect(tomorrow).not.toEqual(today);
    expect(tomorrow.slice(0, 2)).toEqual(["api-tasks", "stats"]);
  });

  it("staleTime là 60 s, retry là shouldRetryActivityCard, giữ dữ liệu cũ khi key đổi", () => {
    const options = taskStatsQueryOptions(STATS_BASE);
    expect(options.staleTime).toBe(60_000);
    expect(options.refetchOnWindowFocus).toBe(true);
    expect(options.retry).toBe(shouldRetryActivityCard);
    expect(options.placeholderData).toBe(keepPreviousData);
  });

  it("queryFn gọi /api/tasks/stats với today + from và truyền signal của TanStack", async () => {
    const stats = { total: 1, done: 0, todo: 1, inProgress: 0, overdue: 0, recentDoneTaskIds: [] };
    const fake = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: stats, error: null }), { status: 200 }));
    vi.stubGlobal("fetch", fake);
    const controller = new AbortController();
    const { queryFn } = taskStatsQueryOptions(STATS_BASE);
    await expect(queryFn({ signal: controller.signal })).resolves.toEqual(stats);
    expect(fake).toHaveBeenCalledWith(
      `/api/tasks/stats?today=${TODAY}&from=${FROM_ENCODED}`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const sent = fake.mock.calls[0]?.[1]?.signal;
    expect(sent?.aborted).toBe(false);
    controller.abort();
    expect(sent?.aborted).toBe(true);
  });
});

describe("activitiesQueryOptions", () => {
  it("demo → không gọi API (enabled false)", () => {
    expect(activitiesQueryOptions({ ...ACTIVITIES_BASE, isDemo: true }).enabled).toBe(false);
  });

  it("configured → gọi API", () => {
    expect(activitiesQueryOptions(ACTIVITIES_BASE).enabled).toBe(true);
  });

  it("queryKey mang tiền tố api-activities và chứa limit + from", () => {
    const { queryKey } = activitiesQueryOptions(ACTIVITIES_BASE);
    expect(queryKey).toEqual(["api-activities", { limit: 200, from: FROM }]);
    expect(queryKey.slice(0, API_ACTIVITIES_QUERY_KEY.length)).toEqual([...API_ACTIVITIES_QUERY_KEY]);
  });

  it("đổi limit → key khác", () => {
    const full = activitiesQueryOptions(ACTIVITIES_BASE).queryKey;
    const small = activitiesQueryOptions({ ...ACTIVITIES_BASE, limit: 20 }).queryKey;
    expect(small).not.toEqual(full);
  });

  // Cố ý: sang ngày mới thì cửa sổ 7 ngày dời đi, key đổi để TanStack tải lại đúng cửa sổ mới.
  it("hai ngày khác nhau (from khác) → hai key khác, cùng tiền tố", () => {
    const today = activitiesQueryOptions(ACTIVITIES_BASE).queryKey;
    const tomorrow = activitiesQueryOptions({ ...ACTIVITIES_BASE, from: FROM_NEXT_DAY }).queryKey;
    expect(tomorrow).not.toEqual(today);
    expect(tomorrow.slice(0, API_ACTIVITIES_QUERY_KEY.length)).toEqual([...API_ACTIVITIES_QUERY_KEY]);
    expect(flattenKey(tomorrow)).toContain(FROM_NEXT_DAY);
  });

  // R2 (T039): qua nửa đêm key đổi, giữ dữ liệu cửa sổ cũ thay vì nháy khung chờ.
  it("placeholderData là keepPreviousData", () => {
    expect(activitiesQueryOptions(ACTIVITIES_BASE).placeholderData).toBe(keepPreviousData);
  });

  it("staleTime là 60 s, retry là shouldRetryActivityCard", () => {
    const options = activitiesQueryOptions(ACTIVITIES_BASE);
    expect(options.staleTime).toBe(60_000);
    expect(options.refetchOnWindowFocus).toBe(true);
    expect(options.retry).toBe(shouldRetryActivityCard);
  });

  it("queryFn gọi /api/activities?limit=200&from=… và truyền signal của TanStack", async () => {
    const fake = vi.fn<typeof fetch>(async () => okResponse());
    vi.stubGlobal("fetch", fake);
    const controller = new AbortController();
    const { queryFn } = activitiesQueryOptions(ACTIVITIES_BASE);
    await expect(queryFn({ signal: controller.signal })).resolves.toEqual([]);
    expect(fake).toHaveBeenCalledWith(
      `/api/activities?limit=200&from=${FROM_ENCODED}`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const sent = fake.mock.calls[0]?.[1]?.signal;
    expect(sent?.aborted).toBe(false);
    controller.abort();
    expect(sent?.aborted).toBe(true);
  });

  it("queryFn dùng đúng limit được truyền vào", async () => {
    const fake = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", fake);
    const { queryFn } = activitiesQueryOptions({ ...ACTIVITIES_BASE, limit: 20 });
    await queryFn({ signal: new AbortController().signal });
    expect(fake).toHaveBeenCalledWith(`/api/activities?limit=20&from=${FROM_ENCODED}`, expect.anything());
  });

  it("không có from → queryFn gọi URL cũ, key không mang from", async () => {
    const fake = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", fake);
    const options = activitiesQueryOptions({ isDemo: false, limit: 200 });
    await options.queryFn({ signal: new AbortController().signal });
    expect(fake).toHaveBeenCalledWith("/api/activities?limit=200", expect.anything());
    expect(flattenKey(options.queryKey)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
