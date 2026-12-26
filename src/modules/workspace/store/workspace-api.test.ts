import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API_FALLBACK_MESSAGE, API_MALFORMED_MESSAGE, ApiEnvelopeError, isApiTimeoutError, shouldRetryApiQuery } from "@/core/http/api-envelope";
import { WORKSPACE_QUERY_KEYS } from "@/shared/constants/query-keys";
import {
  API_READ_TIMEOUT_MESSAGE,
  API_READ_TIMEOUT_MS,
  API_WRITE_TIMEOUT_MESSAGE,
  WORKSPACE_WRITE_TIMEOUT_MS,
} from "@/shared/constants/timeouts";
import { ACTIVITY_LIST_MAX, projectReadSchema, spaceReadSchema, taskReadSchema } from "@/shared/schemas/validation";
import {
  createProjectRequest,
  createSpaceRequest,
  deleteProjectRequest,
  deleteSpaceRequest,
  setTaskCalendarRequest,
  setTaskStatusRequest,
  updateTaskRequest,
} from "@/modules/workspace/services/workspace-sync";
import {
  WORKSPACE_ACTIVITY_LIMIT,
  WORKSPACE_STALE_TIME_MS,
  fetchWorkspaceActivities,
  fetchWorkspaceProjects,
  fetchWorkspaceSpaces,
  fetchWorkspaceTasks,
  isUnauthorized,
  workspaceErrorDetails,
  sendWorkspaceRequest,
  workspaceErrorMessage,
  workspaceQueryOptions,
} from "./workspace-api";

// Hàng dữ liệu như route thật trả: `data` của 4 route GET là mảng trực tiếp; POST / PATCH trả bản ghi.
const SPACE = {
  id: "s1",
  name: "Marketing",
  description: "Nhóm marketing",
  color: "#2563eb",
  tint: "#dbeafe",
  icon: "briefcase",
  driveFolderId: null,
};

const PROJECT = { id: "p1", spaceId: "s1", name: "Ra mắt", description: "", status: "ACTIVE", dueDate: null };

const TASK = {
  id: "t1",
  spaceId: "s1",
  projectId: null,
  title: "Viết kế hoạch",
  description: "",
  status: "TODO",
  priority: "MEDIUM",
  dueDate: null,
  completedAt: null,
  addToCalendar: false,
  linkedFileIds: [],
  createdAt: "2026-11-27T08:00:00.000Z",
  updatedAt: "2026-11-27T08:00:00.000Z",
};

const ACTIVITY = { id: "a1", type: "task_created", entityId: "t1", message: "Tạo công việc", createdAt: "2026-11-27T08:00:00.000Z" };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function mockFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function callOf(fetchMock: ReturnType<typeof mockFetch>, index = 0): { url: string; init: RequestInit } {
  const [url, init] = fetchMock.mock.calls[index];
  return { url: String(url), init: init ?? {} };
}

/** `fetch` treo tới khi signal nó nhận bị huỷ (như `fetch` thật). */
function stubHangingFetch() {
  const fake = vi.fn(
    (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
      }),
  );
  vi.stubGlobal("fetch", fake);
  return fake;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetcher bốn danh sách", () => {
  it("fetchWorkspaceSpaces gọi GET /api/spaces và trả mảng đã parse", async () => {
    const fetchMock = mockFetch(jsonResponse({ data: [SPACE], error: null }));
    await expect(fetchWorkspaceSpaces()).resolves.toEqual([SPACE]);
    const { url, init } = callOf(fetchMock);
    expect(url).toBe("/api/spaces");
    expect(init.method ?? "GET").toBe("GET");
    expect(new Headers(init.headers).get("Accept")).toBe("application/json");
  });

  it("fetchWorkspaceProjects gọi /api/projects", async () => {
    const fetchMock = mockFetch(jsonResponse({ data: [PROJECT], error: null }));
    await expect(fetchWorkspaceProjects()).resolves.toEqual([PROJECT]);
    expect(callOf(fetchMock).url).toBe("/api/projects");
  });

  it("fetchWorkspaceTasks gọi /api/tasks (không lọc)", async () => {
    const fetchMock = mockFetch(jsonResponse({ data: [TASK], error: null }));
    await expect(fetchWorkspaceTasks()).resolves.toEqual([TASK]);
    expect(callOf(fetchMock).url).toBe("/api/tasks");
  });

  it("fetchWorkspaceActivities gọi /api/activities?limit=200 (trần của server)", async () => {
    const fetchMock = mockFetch(jsonResponse({ data: [ACTIVITY], error: null }));
    await expect(fetchWorkspaceActivities()).resolves.toEqual([ACTIVITY]);
    expect(WORKSPACE_ACTIVITY_LIMIT).toBe(ACTIVITY_LIST_MAX);
    expect(callOf(fetchMock).url).toBe(`/api/activities?limit=${ACTIVITY_LIST_MAX}`);
  });

  it("huỷ signal ngoài → fetch bị huỷ, ném lại lỗi abort gốc", async () => {
    const fake = stubHangingFetch();
    const controller = new AbortController();
    const result = fetchWorkspaceTasks(controller.signal);
    const passed = fake.mock.calls[0][1]?.signal;
    expect(passed?.aborted).toBe(false);
    controller.abort();
    expect(passed?.aborted).toBe(true);
    await expect(result).rejects.toBe(controller.signal.reason);
  });

  it("tên dài / có khoảng trắng hai đầu vẫn đọc được, không bị trim (schema đọc)", async () => {
    const raw = { ...SPACE, name: `  ${"x".repeat(300)}  ` };
    mockFetch(jsonResponse({ data: [raw], error: null }));
    await expect(fetchWorkspaceSpaces()).resolves.toEqual([raw]);
  });

  it("một phần tử sai hình dạng → ApiEnvelopeError (malformed)", async () => {
    mockFetch(jsonResponse({ data: [{ ...TASK, status: "WHATEVER" }], error: null }));
    const error = await fetchWorkspaceTasks().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiEnvelopeError);
    expect((error as ApiEnvelopeError).message).toBe(API_MALFORMED_MESSAGE);
  });

  it("data không phải mảng → ApiEnvelopeError", async () => {
    mockFetch(jsonResponse({ data: { spaces: [SPACE] }, error: null }));
    await expect(fetchWorkspaceSpaces()).rejects.toBeInstanceOf(ApiEnvelopeError);
  });

  it("JSON hỏng ở phản hồi 200 → ApiEnvelopeError malformed", async () => {
    mockFetch(new Response("<html>oops", { status: 200 }));
    const error = await fetchWorkspaceProjects().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiEnvelopeError);
    expect((error as ApiEnvelopeError).message).toBe(API_MALFORMED_MESSAGE);
  });

  it("401 → ApiEnvelopeError status 401, isUnauthorized true", async () => {
    mockFetch(jsonResponse({ data: null, error: { message: "Chưa đăng nhập" } }, 401));
    const error = await fetchWorkspaceActivities().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiEnvelopeError);
    expect((error as ApiEnvelopeError).status).toBe(401);
    expect(isUnauthorized(error)).toBe(true);
  });
});

describe("workspaceQueryOptions", () => {
  it("bốn query theo thứ tự spaces, projects, tasks, activities với key workspace", () => {
    const options = workspaceQueryOptions();
    expect(options.map((o) => o.queryKey)).toEqual([
      WORKSPACE_QUERY_KEYS.spaces,
      WORKSPACE_QUERY_KEYS.projects,
      WORKSPACE_QUERY_KEYS.tasks,
      WORKSPACE_QUERY_KEYS.activities,
    ]);
  });

  it("retry là shouldRetryApiQuery, staleTime chung", () => {
    for (const option of workspaceQueryOptions()) {
      expect(option.retry).toBe(shouldRetryApiQuery);
      expect(option.staleTime).toBe(WORKSPACE_STALE_TIME_MS);
    }
    expect(WORKSPACE_STALE_TIME_MS).toBe(60_000);
  });

  it("quay lại tab thì tải lại, trừ khi nơi gọi không cho (T132)", () => {
    expect(workspaceQueryOptions().map((option) => option.refetchOnWindowFocus())).toEqual([true, true, true, true]);
    expect(workspaceQueryOptions(() => false).map((option) => option.refetchOnWindowFocus())).toEqual([false, false, false, false]);
  });

  it("queryFn gọi đúng route", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => jsonResponse({ data: [], error: null }));
    vi.stubGlobal("fetch", fetchMock);
    for (const option of workspaceQueryOptions()) {
      await option.queryFn({ signal: new AbortController().signal });
    }
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "/api/spaces",
      "/api/projects",
      "/api/tasks",
      `/api/activities?limit=${ACTIVITY_LIST_MAX}`,
    ]);
  });

  it("TanStack huỷ signal → fetch của cả bốn query bị huỷ, ném lại lỗi abort gốc", async () => {
    const fake = stubHangingFetch();
    const controller = new AbortController();
    const results = workspaceQueryOptions().map((option) => option.queryFn({ signal: controller.signal }));
    const passed = fake.mock.calls.map(([, init]) => init?.signal);
    expect(passed.map((signal) => signal?.aborted)).toEqual([false, false, false, false]);
    controller.abort();
    expect(passed.map((signal) => signal?.aborted)).toEqual([true, true, true, true]);
    for (const result of results) await expect(result).rejects.toBe(controller.signal.reason);
  });
});

describe("sendWorkspaceRequest", () => {
  it("POST gửi JSON body + Content-Type, trả bản ghi đã parse theo schema", async () => {
    const request = createSpaceRequest({ name: " Marketing ", description: "Nhóm marketing", color: "#2563eb", icon: "briefcase" });
    if (!request) throw new Error("request null");
    const fetchMock = mockFetch(jsonResponse({ data: SPACE, error: null }, 201));
    await expect(sendWorkspaceRequest(request, spaceReadSchema)).resolves.toEqual(SPACE);
    const { url, init } = callOf(fetchMock);
    expect(url).toBe("/api/spaces");
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("Accept")).toBe("application/json");
    expect(JSON.parse(String(init.body))).toEqual(request.body);
  });

  it("PATCH gửi đúng method / url / body, trả task đã parse", async () => {
    const request = updateTaskRequest("t1", { priority: "HIGH" });
    if (!request) throw new Error("request null");
    const fetchMock = mockFetch(jsonResponse({ data: { ...TASK, priority: "HIGH" }, error: null }));
    await expect(sendWorkspaceRequest(request, taskReadSchema)).resolves.toEqual({ ...TASK, priority: "HIGH" });
    const { url, init } = callOf(fetchMock);
    expect(url).toBe("/api/tasks/t1");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ priority: "HIGH" });
  });

  it("setTaskStatusRequest đi qua PATCH với body status", async () => {
    const fetchMock = mockFetch(jsonResponse({ data: { ...TASK, status: "DONE" }, error: null }));
    await sendWorkspaceRequest(setTaskStatusRequest("t1", "DONE"), taskReadSchema);
    expect(JSON.parse(String(callOf(fetchMock).init.body))).toEqual({ status: "DONE" });
  });

  it("PUT lịch công việc: không body / Content-Type, trả task đã parse", async () => {
    const fetchMock = mockFetch(jsonResponse({ data: { ...TASK, addToCalendar: true }, error: null }));
    await expect(sendWorkspaceRequest(setTaskCalendarRequest("t1", true), taskReadSchema)).resolves.toEqual({
      ...TASK,
      addToCalendar: true,
    });
    const { url, init } = callOf(fetchMock);
    expect(url).toBe("/api/tasks/t1/calendar");
    expect(init.method).toBe("PUT");
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).has("Content-Type")).toBe(false);
    expect(new Headers(init.headers).get("Accept")).toBe("application/json");
  });

  it("DELETE lịch công việc có schema: đọc envelope 200, trả task", async () => {
    const fetchMock = mockFetch(jsonResponse({ data: TASK, error: null }));
    await expect(sendWorkspaceRequest(setTaskCalendarRequest("t1", false), taskReadSchema)).resolves.toEqual(TASK);
    expect(callOf(fetchMock).init.method).toBe("DELETE");
    expect(callOf(fetchMock).init.body).toBeUndefined();
  });

  it("DELETE 204 body rỗng → resolve undefined, không gửi body / Content-Type", async () => {
    const fetchMock = mockFetch(new Response(null, { status: 204 }));
    await expect(sendWorkspaceRequest(deleteSpaceRequest("s1"))).resolves.toBeUndefined();
    const { url, init } = callOf(fetchMock);
    expect(url).toBe("/api/spaces/s1");
    expect(init.method).toBe("DELETE");
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).has("Content-Type")).toBe(false);
  });

  it("DELETE 404 → ApiEnvelopeError mang thông điệp của API", async () => {
    mockFetch(jsonResponse({ data: null, error: { message: "Không tìm thấy dự án" } }, 404));
    const error = await sendWorkspaceRequest(deleteProjectRequest("p1")).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiEnvelopeError);
    expect((error as ApiEnvelopeError).status).toBe(404);
    expect(workspaceErrorMessage(error)).toBe("Không tìm thấy dự án");
  });

  it("DELETE lỗi với body không phải JSON → thông điệp chung", async () => {
    mockFetch(new Response("nope", { status: 403 }));
    const error = await sendWorkspaceRequest(deleteProjectRequest("p1")).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiEnvelopeError);
    expect(workspaceErrorMessage(error)).toBe(API_FALLBACK_MESSAGE);
  });

  it("409 → ApiEnvelopeError (status, code), message đi thẳng qua workspaceErrorMessage", async () => {
    const request = createProjectRequest("s1", "Ra mắt");
    if (!request) throw new Error("request null");
    mockFetch(jsonResponse({ data: null, error: { message: "Đã có dự án cùng tên", code: "conflict" } }, 409));
    const error = await sendWorkspaceRequest(request, projectReadSchema).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiEnvelopeError);
    expect((error as ApiEnvelopeError).status).toBe(409);
    expect((error as ApiEnvelopeError).code).toBe("conflict");
    expect(workspaceErrorMessage(error)).toBe("Đã có dự án cùng tên");
    expect(isUnauthorized(error)).toBe(false);
  });

  it("401 khi ghi → isUnauthorized true", async () => {
    mockFetch(jsonResponse({ data: null, error: { message: "Chưa đăng nhập" } }, 401));
    const error = await sendWorkspaceRequest(setTaskStatusRequest("t1", "DONE"), taskReadSchema).catch((e: unknown) => e);
    expect(isUnauthorized(error)).toBe(true);
  });

  it("2xx nhưng JSON hỏng → ApiEnvelopeError malformed", async () => {
    mockFetch(new Response("{not json", { status: 200 }));
    const error = await sendWorkspaceRequest(setTaskStatusRequest("t1", "DONE"), taskReadSchema).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiEnvelopeError);
    expect(workspaceErrorMessage(error)).toBe(API_MALFORMED_MESSAGE);
  });

  it("2xx nhưng bản ghi sai schema → ApiEnvelopeError malformed", async () => {
    mockFetch(jsonResponse({ data: { ...PROJECT, status: "NOPE" }, error: null }));
    const request = createProjectRequest("s1", "Ra mắt");
    if (!request) throw new Error("request null");
    await expect(sendWorkspaceRequest(request, projectReadSchema)).rejects.toThrow(API_MALFORMED_MESSAGE);
  });

  it("có schema mà phản hồi 204 → malformed (không có bản ghi để trả)", async () => {
    mockFetch(new Response(null, { status: 204 }));
    await expect(sendWorkspaceRequest(setTaskStatusRequest("t1", "DONE"), taskReadSchema)).rejects.toBeInstanceOf(
      ApiEnvelopeError,
    );
  });
});

describe("hạn chờ (T066)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Ghi lại kết cục của `promise` để biết nó đã xong chưa sau mỗi lần đẩy đồng hồ. */
  function track(promise: Promise<unknown>) {
    const outcome: { error?: unknown } = {};
    promise.catch((error: unknown) => {
      outcome.error = error;
    });
    return outcome;
  }

  async function expectTimeoutAt(promise: Promise<unknown>, ms: number, message: string) {
    const outcome = track(promise);
    await vi.advanceTimersByTimeAsync(ms - 1);
    expect(outcome.error).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(outcome.error).toMatchObject({ message, status: 0, code: "timeout" });
    expect(isApiTimeoutError(outcome.error)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  }

  it.each([
    ["spaces", fetchWorkspaceSpaces],
    ["projects", fetchWorkspaceProjects],
    ["tasks", fetchWorkspaceTasks],
    ["activities", fetchWorkspaceActivities],
  ])("GET %s treo → quá hạn đọc mặc định", async (_name, fetcher) => {
    stubHangingFetch();
    await expectTimeoutAt(fetcher(), API_READ_TIMEOUT_MS, API_READ_TIMEOUT_MESSAGE);
  });

  it("ghi có schema treo → quá hạn ghi của workspace, câu 'có thể đã được lưu'", async () => {
    stubHangingFetch();
    await expectTimeoutAt(
      sendWorkspaceRequest(setTaskStatusRequest("t1", "DONE"), taskReadSchema),
      WORKSPACE_WRITE_TIMEOUT_MS,
      API_WRITE_TIMEOUT_MESSAGE,
    );
  });

  it("ghi không schema (DELETE 204) treo → cùng hạn và câu", async () => {
    stubHangingFetch();
    await expectTimeoutAt(sendWorkspaceRequest(deleteSpaceRequest("s1")), WORKSPACE_WRITE_TIMEOUT_MS, API_WRITE_TIMEOUT_MESSAGE);
  });

  it("DELETE trả lỗi nhưng body treo → vẫn kết thúc bằng lỗi quá hạn", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => ({
        ok: false,
        status: 409,
        json: () =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
          }),
      })),
    );
    await expectTimeoutAt(sendWorkspaceRequest(deleteProjectRequest("p1")), WORKSPACE_WRITE_TIMEOUT_MS, API_WRITE_TIMEOUT_MESSAGE);
  });

  it("DELETE xong đúng hạn → không để lại hẹn giờ", async () => {
    mockFetch(new Response(null, { status: 204 }));
    await sendWorkspaceRequest(deleteSpaceRequest("s1"));
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("workspaceErrorMessage / isUnauthorized", () => {
  it("lỗi mạng (không phải ApiEnvelopeError) → thông điệp chung", () => {
    expect(workspaceErrorMessage(new TypeError("Failed to fetch"))).toBe(API_FALLBACK_MESSAGE);
    expect(workspaceErrorMessage("lạ")).toBe(API_FALLBACK_MESSAGE);
  });

  it("nhận fallback riêng cho lỗi không phải ApiEnvelopeError", () => {
    expect(workspaceErrorMessage(new Error("boom"), "Không lưu được")).toBe("Không lưu được");
  });

  it("ApiEnvelopeError message trống → fallback", () => {
    expect(workspaceErrorMessage(new ApiEnvelopeError("  ", 409))).toBe(API_FALLBACK_MESSAGE);
  });

  it("isUnauthorized chỉ đúng với ApiEnvelopeError 401", () => {
    expect(isUnauthorized(new ApiEnvelopeError("x", 401))).toBe(true);
    expect(isUnauthorized(new ApiEnvelopeError("x", 403))).toBe(false);
    expect(isUnauthorized({ status: 401 })).toBe(false);
    expect(isUnauthorized(null)).toBe(false);
  });
});

describe("workspaceErrorDetails", () => {
  it("lấy status và code của ApiEnvelopeError, bỏ code khi không có", () => {
    expect(workspaceErrorDetails(new ApiEnvelopeError("Trùng", 409, "conflict"))).toEqual({ status: 409, code: "conflict" });
    const details = workspaceErrorDetails(new ApiEnvelopeError("Sai", 400));
    expect(details).toEqual({ status: 400 });
    expect("code" in details).toBe(false);
  });

  it("lỗi không phải ApiEnvelopeError → {}", () => {
    expect(workspaceErrorDetails(new TypeError("Failed to fetch"))).toEqual({});
  });
});
