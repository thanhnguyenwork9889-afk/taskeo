import { afterEach, describe, expect, it, vi } from "vitest";
import type { Activity, Task } from "@/shared/types/types";
import { ACTIVITY_LIST_MAX, TASK_TITLE_MAX } from "@/shared/schemas/validation";
import {
  ACTIVITIES_PATH,
  ActivityCardRequestError,
  activitiesUrl,
  fetchActivities,
  fetchTasks,
  shouldRetryActivityCard,
  TASKS_PATH,
} from "./activity-card-api";
import { API_READ_TIMEOUT_MESSAGE, API_READ_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { isApiTimeoutError } from "@/core/http/api-envelope";
import { activityCardErrorInfo, activityCardViewState } from "./activity-card-state";

const TASK: Task = {
  id: "t1",
  spaceId: "s1",
  projectId: "p1",
  title: "Viết báo cáo tuần",
  description: "Gửi trước thứ sáu",
  status: "TODO",
  priority: "MEDIUM",
  dueDate: "2026-12-04",
  completedAt: null,
  addToCalendar: false,
  linkedFileIds: ["f1"],
  createdAt: "2026-11-30T02:00:00.000Z",
  updatedAt: "2026-11-30T02:00:00.000Z",
};

const DONE_TASK: Task = {
  ...TASK,
  id: "t2",
  spaceId: null,
  projectId: null,
  status: "DONE",
  priority: "URGENT",
  dueDate: null,
  completedAt: "2026-11-30T09:00:00.000Z",
  addToCalendar: true,
  linkedFileIds: [],
};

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
  it("là /api/tasks và /api/activities", () => {
    expect(TASKS_PATH).toBe("/api/tasks");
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

describe("fetchTasks", () => {
  it("200 → trả công việc, gọi /api/tasks không query, Accept JSON và truyền signal", async () => {
    const fake = stubFetch(jsonResponse({ data: [TASK, DONE_TASK], error: null }));
    const controller = new AbortController();
    await expect(fetchTasks(controller.signal)).resolves.toEqual([TASK, DONE_TASK]);
    expect(fake).toHaveBeenCalledWith(
      "/api/tasks",
      expect.objectContaining({ signal: expect.any(AbortSignal), headers: { Accept: "application/json" } }),
    );
  });

  it("200 với mảng rỗng → []", async () => {
    stubFetch(jsonResponse({ data: [], error: null }));
    await expect(fetchTasks()).resolves.toEqual([]);
  });

  // `Task.title` ở DB là `String` không giới hạn: schema **đọc** không được chặt hơn DB, và không
  // được tự sửa dữ liệu (trim). Một hàng "lạ" không được giết cả thẻ.
  it.each<[string, string]>([
    ["dài hơn TASK_TITLE_MAX", "x".repeat(TASK_TITLE_MAX + 1)],
    ["có khoảng trắng hai đầu", "   Viết báo cáo tuần   "],
    ["chỉ gồm khoảng trắng", "   "],
    ["rỗng", ""],
  ])("200 với title %s → vẫn qua và giữ nguyên văn", async (_label, title) => {
    stubFetch(jsonResponse({ data: [{ ...TASK, title }], error: null }));
    const tasks = await fetchTasks();
    expect(tasks).toEqual([{ ...TASK, title }]);
    expect(tasks[0].title).toBe(title);
  });

  it.each([
    ["body không phải object", ["x"]],
    ["body là chuỗi", "data"],
    ["data null", { data: null, error: null }],
    ["thiếu data", { error: null }],
    ["data là object thay vì mảng", { data: {}, error: null }],
    ["data bọc thêm key như route lịch", { data: { tasks: [TASK] }, error: null }],
    ["phần tử null", { data: [null], error: null }],
    ["phần tử là chuỗi", { data: ["t1"], error: null }],
    ["thiếu status", { data: [{ ...TASK, status: undefined }], error: null }],
    ["thiếu createdAt", { data: [{ ...TASK, createdAt: undefined }], error: null }],
    ["status lạ", { data: [{ ...TASK, status: "WAITING" }], error: null }],
    ["priority lạ", { data: [{ ...TASK, priority: "CRITICAL" }], error: null }],
    ["linkedFileIds không phải mảng", { data: [{ ...TASK, linkedFileIds: "f1" }], error: null }],
    ["linkedFileIds chứa số", { data: [{ ...TASK, linkedFileIds: [1] }], error: null }],
    ["addToCalendar là chuỗi", { data: [{ ...TASK, addToCalendar: "true" }], error: null }],
    ["dueDate sai khuôn", { data: [{ ...TASK, dueDate: "04/12/2026" }], error: null }],
    ["một phần tử sai xen giữa nhiều phần tử đúng", { data: [TASK, { id: "t3" }, DONE_TASK], error: null }],
  ])("200 sai hình dạng (%s) → lỗi hình dạng", async (_label, body) => {
    stubFetch(jsonResponse(body));
    const error = await rejection(fetchTasks());
    expect(error.status).toBe(200);
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("200 nhưng JSON hỏng → lỗi hình dạng, status 200", async () => {
    stubFetch(new Response("{not json", { status: 200 }));
    const error = await rejection(fetchTasks());
    expect(error.status).toBe(200);
  });

  it.each([400, 401, 500, 503])("lỗi %i → giữ status và message từ body", async (status) => {
    stubFetch(jsonResponse({ data: null, error: { message: `Hỏng ${status}` } }, status));
    const error = await rejection(fetchTasks());
    expect(error.status).toBe(status);
    expect(error.message).toBe(`Hỏng ${status}`);
    expect(error.code).toBeUndefined();
  });

  it("401 kèm code là chuỗi → giữ code", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "Chưa đăng nhập", code: "unauthorized" } }, 401));
    const error = await rejection(fetchTasks());
    expect(error.status).toBe(401);
    expect(error.code).toBe("unauthorized");
    expect(error.message).toBe("Chưa đăng nhập");
  });

  it("lỗi với body không phải JSON → giữ status, thông điệp mặc định", async () => {
    stubFetch(new Response("<html>Bad gateway</html>", { status: 503 }));
    const error = await rejection(fetchTasks());
    expect(error.status).toBe(503);
    expect(error.message.trim().length).toBeGreaterThan(0);
  });

  it("message rỗng / khoảng trắng, code không phải chuỗi → thông điệp mặc định, bỏ code", async () => {
    stubFetch(jsonResponse({ data: null, error: { message: "  ", code: 42 } }, 500));
    const error = await rejection(fetchTasks());
    expect(error.status).toBe(500);
    expect(error.message.trim().length).toBeGreaterThan(0);
    expect(error.code).toBeUndefined();
  });

  it("bị huỷ khi đang đọc body → ném lại lý do huỷ", async () => {
    const controller = new AbortController();
    const response = new Response("{}", { status: 200 });
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort();
      throw new DOMException("The operation was aborted.", "AbortError");
    });
    stubFetch(response);
    const error = await fetchTasks(controller.signal).catch((reason: unknown) => reason);
    expect(error).not.toBeInstanceOf(ActivityCardRequestError);
    expect(error).toBe(controller.signal.reason);
  });

  it("bị huỷ khi đọc body của phản hồi lỗi → cũng ném lại lý do huỷ", async () => {
    const controller = new AbortController();
    const response = new Response("{}", { status: 500 });
    vi.spyOn(response, "json").mockImplementation(async () => {
      controller.abort(new DOMException("stop", "AbortError"));
      throw new DOMException("stop", "AbortError");
    });
    stubFetch(response);
    const error = await fetchTasks(controller.signal).catch((reason: unknown) => reason);
    expect(error).toBe(controller.signal.reason);
    expect(error).toMatchObject({ name: "AbortError" });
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

describe("fetchTasks · hạn chờ (T066)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("request treo → lỗi quá hạn đúng hạn, không sớm hơn", async () => {
    vi.useFakeTimers();
    hangingFetch();
    let settled: unknown;
    void fetchTasks().catch((reason: unknown) => {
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
    const result = fetchTasks(controller.signal).catch((reason: unknown) => reason);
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
