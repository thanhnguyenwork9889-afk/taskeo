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
  tasksQueryOptions,
  type ActivitiesQueryInput,
  type TasksQueryInput,
} from "./activity-card-query";

const TASKS_BASE: TasksQueryInput = { isDemo: false };
const FROM = "2026-12-02T17:00:00.000Z";
const FROM_NEXT_DAY = "2026-12-03T17:00:00.000Z";
const FROM_ENCODED = "2026-12-02T17%3A00%3A00.000Z";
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

describe("tasksQueryOptions", () => {
  it("demo → không gọi API (enabled false)", () => {
    expect(tasksQueryOptions({ isDemo: true }).enabled).toBe(false);
  });

  it("configured → gọi API", () => {
    expect(tasksQueryOptions(TASKS_BASE).enabled).toBe(true);
  });

  // T023 chuyển key này sang `shared/constants/query-keys.ts` rồi **hoàn nguyên** (chia key với
  // hộp thoại tìm kiếm là bug: một key chỉ giữ được một `queryFn` / một lớp lỗi). Giá trị key
  // không đổi qua cả hai lượt, nếu không thì bản cache cũ của người dùng mất trắng.
  it("queryKey đúng tiền tố api-tasks (giá trị không đổi dù khai ở đâu)", () => {
    const { queryKey } = tasksQueryOptions(TASKS_BASE);
    expect(queryKey).toEqual(["api-tasks"]);
    expect(API_TASKS_QUERY_KEY).toEqual(["api-tasks"]);
    expect(queryKey).toBe(API_TASKS_QUERY_KEY);
  });

  it("queryKey không chứa ngày / chuỗi ISO", () => {
    expect(flattenKey(tasksQueryOptions(TASKS_BASE).queryKey)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("staleTime là 60 s, retry là shouldRetryActivityCard", () => {
    const options = tasksQueryOptions(TASKS_BASE);
    expect(options.staleTime).toBe(60_000);
    expect(options.retry).toBe(shouldRetryActivityCard);
  });

  it("queryFn gọi /api/tasks và truyền signal của TanStack", async () => {
    const fake = vi.fn<typeof fetch>(async () => okResponse());
    vi.stubGlobal("fetch", fake);
    const controller = new AbortController();
    const { queryFn } = tasksQueryOptions(TASKS_BASE);
    await expect(queryFn({ signal: controller.signal })).resolves.toEqual([]);
    expect(fake).toHaveBeenCalledWith("/api/tasks", expect.objectContaining({ signal: expect.any(AbortSignal) }));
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
  it("placeholderData là keepPreviousData; tasks không có placeholderData", () => {
    expect(activitiesQueryOptions(ACTIVITIES_BASE).placeholderData).toBe(keepPreviousData);
    expect(tasksQueryOptions(TASKS_BASE)).not.toHaveProperty("placeholderData");
  });

  it("staleTime là 60 s, retry là shouldRetryActivityCard", () => {
    const options = activitiesQueryOptions(ACTIVITIES_BASE);
    expect(options.staleTime).toBe(60_000);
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
