import { afterEach, describe, expect, it, vi } from "vitest";
import type { Activity, TaskStats } from "@/shared/types/types";
import { ACTIVITY_LIST_MAX } from "@/shared/schemas/validation";
import {
  ACTIVITIES_PATH,
  ActivityCardRequestError,
  activitiesUrl,
  fetchActivities,
  fetchTaskStats,
  shouldRetryActivityCard,
  TASK_STATS_PATH,
  taskStatsUrl,
} from "./activity-card-api";
import { API_READ_TIMEOUT_MESSAGE, API_READ_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { isApiTimeoutError } from "@/core/http/api-envelope";
import { activityCardErrorInfo, activityCardViewState } from "./activity-card-state";

const ACTIVITY: Activity = {
  id: "a1",
  type: "task_created",
  entityId: "t1",
  message: "Tạo công việc Viết báo cáo tuần",
  createdAt: "2026-11-30T02:00:00.000Z",
};

const ACTIVITY_NO_ENTITY: Activity = {
  ...ACTIVITY,
  id: "a2",
  type: "task_done",
  entityId: null,
  message: "Hoàn thành một công việc",
};

const LIMIT = { limit: ACTIVITY_LIST_MAX };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function stubFetch(response: Response) {
  const fake = vi.fn(async () => response);
  vi.stubGlobal("fetch", fake);
  return fake;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function rejection(promise: Promise<unknown>): Promise<ActivityCardRequestError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ActivityCardRequestError);
    return error as ActivityCardRequestError;
  }
  throw new Error("expected rejection");
}

describe("đường dẫn hai route", () => {
  it("là /api/tasks/stats và /api/activities", () => {
    expect(TASK_STATS_PATH).toBe("/api/tasks/stats");
    expect(ACTIVITIES_PATH).toBe("/api/activities");
  });
});

describe("activitiesUrl", () => {
  it("mang limit đã encode", () => {
    expect(activitiesUrl({ limit: 200 })).toBe("/api/activities?limit=200");
    expect(activitiesUrl({ limit: 7 })).toBe("/api/activities?limit=7");
    expect(activitiesUrl(LIMIT)).toBe(`/api/activities?limit=${ACTIVITY_LIST_MAX}`);
  });

  it("không có from → URL như cũ, không có tham số from", () => {
    expect(activitiesUrl({ limit: 200, from: undefined })).toBe("/api/activities?limit=200");
    expect(activitiesUrl({ limit: 200 })).not.toContain("from");
  });

  it("from dạng Z → nối sau limit, `:` được encode", () => {
    expect(activitiesUrl({ limit: 200, from: "2026-12-02T17:00:00.000Z" })).toBe(
      "/api/activities?limit=200&from=2026-12-02T17%3A00%3A00.000Z",
    );
  });

  it("from có `+hh:mm` → `+` encode thành %2B (không bị đọc thành dấu cách)", () => {
    const url = activitiesUrl({ limit: 200, from: "2026-12-03T00:00:00+07:00" });
    expect(url).toBe("/api/activities?limit=200&from=2026-12-03T00%3A00%3A00%2B07%3A00");
    expect(new URL(url, "http://x").searchParams.get("from")).toBe("2026-12-03T00:00:00+07:00");
  });
});

describe("ActivityCardRequestError", () => {
  it("mang message, status, code và name riêng", () => {
    const error = new ActivityCardRequestError("x", 401, "unauthorized");
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("ActivityCardRequestError");
    expect(error.message).toBe("x");
    expect(error.status).toBe(401);
    expect(error.code).toBe("unauthorized");
  });

  it("không có code → undefined", () => {
    expect(new ActivityCardRequestError("x", 500).code).toBeUndefined();
  });
});

const STATS: TaskStats = {
  total: 12,
  done: 5,
  todo: 4,
  inProgress: 3,
  overdue: 2,
  recentDoneTaskIds: ["t2", "t9"],
};
const STATS_PARAMS = { today: "2026-12-01", from: "2026-11-24T17:00:00.000Z" };

describe("taskStatsUrl", () => {
  it("dựng /api/tasks/stats?today=&from= và encode `+` của múi giờ", () => {
    expect(taskStatsUrl(STATS_PARAMS)).toBe("/api/tasks/stats?today=2026-12-01&from=2026-11-24T17%3A00%3A00.000Z");
    expect(taskStatsUrl({ today: "2026-12-01", from: "2026-12-01T00:00:00+07:00" })).toContain("%2B07%3A00");
  });
});

describe("fetchTaskStats (T088)", () => {
  it("200 → trả số liệu, gọi đúng URL, Accept JSON và truyền signal", async () => {
    const fake = stubFetch(jsonResponse({ data: STATS, error: null }));
    const controller = new AbortController();
    await expect(fetchTaskStats(STATS_PARAMS, controller.signal)).resolves.toEqual(STATS);
    expect(fake).toHaveBeenCalledWith(
      taskStatsUrl(STATS_PARAMS),
      expect.objectContaining({ signal: expect.any(AbortSignal), headers: { Accept: "application/json" } }),
    );
  });

  it("200 với mọi số 0 và không có việc hoàn thành gần đây → vẫn hợp lệ", async () => {
    const empty = { total: 0, done: 0, todo: 0, inProgress: 0, overdue: 0, recentDoneTaskIds: [] };
    stubFetch(jsonResponse({ data: empty, error: null }));
    await expect(fetchTaskStats(STATS_PARAMS)).resolves.toEqual(empty);
  });

  it.each([
    ["body không phải object", ["x"]],
    ["body là chuỗi", "data"],
    ["data null", { data: null, error: null }],
    ["thiếu data", { error: null }],
    ["data là mảng (route cũ /api/tasks)", { data: [], error: null }],
    ["thiếu total", { data: { ...STATS, total: undefined }, error: null }],
    ["số âm", { data: { ...STATS, overdue: -1 }, error: null }],
    ["số thập phân", { data: { ...STATS, done: 1.5 }, error: null }],
    ["số là chuỗi", { data: { ...STATS, todo: "4" }, error: null }],
    ["recentDoneTaskIds không phải mảng", { data: { ...STATS, recentDoneTaskIds: "t1" }, error: null }],
    ["recentDoneTaskIds chứa số", { data: { ...STATS, recentDoneTaskIds: [1] }, error: null }],
    ["recentDoneTaskIds chứa chuỗi rỗng", { data: { ...STATS, recentDoneTaskIds: [""] }, error: null }],
    ["recentDoneTaskIds vượt trần hoạt động", { data: { ...STATS, recentDoneTaskIds: Array.from({ length: ACTIVITY_LIST_MAX + 1 }, (_, i) => `t${i}`) }, error: null }],
  ])("200 sai hình dạng (%s) → lỗi hình dạng", async (_label, body) => {
    stubFetch(jsonResponse(body));
    const error = await rejection(fetchTaskStats(STATS_PARAMS));
    expect(error.status).toBe(200);
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("200 nhưng JSON hỏng → lỗi hình dạng, status 200", async () => {
    stubFetch(new Response("{not json", { status: 200 }));
    expect((await rejection(fetchTaskStats(STATS_PARAMS))).status).toBe(200);
  });

  it.each([400, 401, 500, 503])("lỗi %i → giữ status và message từ body", async (status) => {
    stubFetch(jsonResponse({ data: null, error: { message: `Hỏng ${status}` } }, status));
    const error = await rejection(fetchTaskStats(STATS_PARAMS));
    expect(error.status).toBe(status);
    expect(error.message).toBe(`Hỏng ${status}`);
    expect(error.code).toBeUndefined();
  });

  it("lỗi với body không phải JSON → giữ status, thông điệp mặc định", async () => {
    stubFetch(new Response("<html>Bad gateway</html>", { status: 503 }));
    const error = await rejection(fetchTaskStats(STATS_PARAMS));
    expect(error.status).toBe(503);
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("bị huỷ khi đang đọc body → ném lại lý do huỷ", async () => {
    const controller = new AbortController();
    const response = new Response("{}", { status: 200 });
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort();
      throw new DOMException("The operation was aborted.", "AbortError");
    });
    stubFetch(response);
    const error = await fetchTaskStats(STATS_PARAMS, controller.signal).catch((reason: unknown) => reason);
    expect(error).not.toBeInstanceOf(ActivityCardRequestError);
    expect(error).toBe(controller.signal.reason);
  });
});

describe("fetchActivities", () => {
  it("200 → trả hoạt động, gọi đúng URL kèm limit, Accept JSON và truyền signal", async () => {
    const fake = stubFetch(jsonResponse({ data: [ACTIVITY, ACTIVITY_NO_ENTITY], error: null }));
    const controller = new AbortController();
    await expect(fetchActivities({ limit: 200 }, controller.signal)).resolves.toEqual([ACTIVITY, ACTIVITY_NO_ENTITY]);
    expect(fake).toHaveBeenCalledWith(
      "/api/activities?limit=200",
      expect.objectContaining({ signal: expect.any(AbortSignal), headers: { Accept: "application/json" } }),
    );
  });

  it("có from → gọi URL kèm from đã encode", async () => {
    const fake = stubFetch(jsonResponse({ data: [], error: null }));
    await fetchActivities({ limit: 200, from: "2026-12-02T17:00:00.000Z" });
    expect(fake).toHaveBeenCalledWith(
      "/api/activities?limit=200&from=2026-12-02T17%3A00%3A00.000Z",
      expect.anything(),
    );
  });

  it("200 với mảng rỗng → []", async () => {
    stubFetch(jsonResponse({ data: [], error: null }));
    await expect(fetchActivities(LIMIT)).resolves.toEqual([]);
  });

  it.each([
    ["body không phải object", ["x"]],
    ["body là số", 7],
    ["data null", { data: null, error: null }],
    ["thiếu data", { error: null }],
    ["data là object thay vì mảng", { data: {}, error: null }],
    ["data bọc thêm key như route lịch", { data: { activities: [ACTIVITY] }, error: null }],
    ["phần tử null", { data: [null], error: null }],
    ["phần tử là chuỗi", { data: ["a1"], error: null }],
    ["thiếu type", { data: [{ ...ACTIVITY, type: undefined }], error: null }],
    ["thiếu createdAt", { data: [{ ...ACTIVITY, createdAt: undefined }], error: null }],
    ["type lạ", { data: [{ ...ACTIVITY, type: "task_deleted" }], error: null }],
    ["entityId là số", { data: [{ ...ACTIVITY, entityId: 1 }], error: null }],
    ["message là null", { data: [{ ...ACTIVITY, message: null }], error: null }],
    ["một phần tử sai xen giữa nhiều phần tử đúng", { data: [ACTIVITY, { id: "a3" }, ACTIVITY_NO_ENTITY], error: null }],
  ])("200 sai hình dạng (%s) → lỗi hình dạng", async (_label, body) => {
    stubFetch(jsonResponse(body));
    const error = await rejection(fetchActivities(LIMIT));
    expect(error.status).toBe(200);
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("200 nhưng JSON hỏng → lỗi hình dạng, status 200", async () => {
    stubFetch(new Response("{not json", { status: 200 }));
    const error = await rejection(fetchActivities(LIMIT));
    expect(error.status).toBe(200);
  });

  it.each([400, 401, 500, 503])("lỗi %i → giữ status và message từ body", async (status) => {
    stubFetch(jsonResponse({ data: null, error: { message: `Hỏng ${status}` } }, status));
    const error = await rejection(fetchActivities(LIMIT));
    expect(error.status).toBe(status);
    expect(error.message).toBe(`Hỏng ${status}`);
  });

  it("lỗi với body không phải JSON → giữ status, thông điệp mặc định", async () => {
    stubFetch(new Response("", { status: 400 }));
    const error = await rejection(fetchActivities(LIMIT));
    expect(error.status).toBe(400);
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("bị huỷ khi đang đọc body → ném lại lý do huỷ", async () => {
    const controller = new AbortController();
    const response = new Response("{}", { status: 200 });
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort(new DOMException("stop", "AbortError"));
      throw new DOMException("stop", "AbortError");
    });
    stubFetch(response);
    const error = await fetchActivities(LIMIT, controller.signal).catch((reason: unknown) => reason);
    expect(error).not.toBeInstanceOf(ActivityCardRequestError);
    expect(error).toBe(controller.signal.reason);
  });
});

describe("shouldRetryActivityCard", () => {
  it.each([400, 401, 403, 404, 429, 500, 502, 503])("không retry khi server đã trả lời %i", (status) => {
    expect(shouldRetryActivityCard(0, new ActivityCardRequestError("x", status))).toBe(false);
    expect(shouldRetryActivityCard(1, new ActivityCardRequestError("x", status))).toBe(false);
  });

  it("lỗi mạng retry tối đa 1 lần", () => {
    const error = new TypeError("Failed to fetch");
    expect(shouldRetryActivityCard(0, error)).toBe(true);
    expect(shouldRetryActivityCard(1, error)).toBe(false);
    expect(shouldRetryActivityCard(2, error)).toBe(false);
  });
});

/** `fetch` treo tới khi signal của nó abort, như trình duyệt: reject bằng `signal.reason`. */
function hangingFetch() {
  const fake = vi.fn(
    (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
  );
  vi.stubGlobal("fetch", fake);
  return fake;
}

describe("fetchTaskStats · hạn chờ (T066)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("request treo → lỗi quá hạn đúng hạn, không sớm hơn", async () => {
    vi.useFakeTimers();
    hangingFetch();
    let settled: unknown;
    void fetchTaskStats(STATS_PARAMS).catch((reason: unknown) => {
      settled = reason;
    });
    await vi.advanceTimersByTimeAsync(API_READ_TIMEOUT_MS - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(isApiTimeoutError(settled)).toBe(true);
    expect((settled as Error).message).toBe(API_READ_TIMEOUT_MESSAGE);
    expect(shouldRetryActivityCard(0, settled)).toBe(false);
    const info = activityCardErrorInfo(settled);
    expect(info.canRetry).toBe(true);
    expect(info.message).not.toContain("định dạng");
    const failed = { status: "error", error: settled, hasData: false } as const;
    expect(activityCardViewState({ isDemo: false, tasks: failed, activities: failed })).toBe("error");
  });

  it("signal ngoài abort trước hạn → giữ lỗi abort gốc", async () => {
    hangingFetch();
    const controller = new AbortController();
    const result = fetchTaskStats(STATS_PARAMS, controller.signal).catch((reason: unknown) => reason);
    controller.abort();
    const error = await result;
    expect(error).toBe(controller.signal.reason);
    expect(isApiTimeoutError(error)).toBe(false);
  });
});

const run = (signal?: AbortSignal) => fetchActivities({ limit: 200 }, signal);

describe("fetchActivities · hạn chờ (T066)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("request treo → lỗi quá hạn đúng hạn, không sớm hơn", async () => {
    vi.useFakeTimers();
    hangingFetch();
    let settled: unknown;
    void run().catch((reason: unknown) => {
      settled = reason;
    });
    await vi.advanceTimersByTimeAsync(API_READ_TIMEOUT_MS - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(isApiTimeoutError(settled)).toBe(true);
    expect((settled as Error).message).toBe(API_READ_TIMEOUT_MESSAGE);

  });

  it("signal ngoài abort trước hạn → giữ lỗi abort gốc", async () => {
    hangingFetch();
    const controller = new AbortController();
    const result = run(controller.signal).catch((reason: unknown) => reason);
    controller.abort();
    const error = await result;
    expect(error).toBe(controller.signal.reason);
    expect(isApiTimeoutError(error)).toBe(false);
  });
});
