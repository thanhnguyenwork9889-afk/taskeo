import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "@/shared/types/types";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  enableTaskCalendar: vi.fn(),
  disableTaskCalendar: vi.fn(),
  serverModuleLoaded: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
// Factory đặt tên để `freshRoute` đăng ký lại bằng `vi.doMock` (xoá kết quả mock đã cache).
const serverTaskCalendarModule = vi.hoisted(() => () => {
  mocks.serverModuleLoaded();
  return {
    enableTaskCalendar: mocks.enableTaskCalendar,
    disableTaskCalendar: mocks.disableTaskCalendar,
  };
});

vi.mock("@/modules/tasks/services/server/task-calendar", serverTaskCalendarModule);

import { DELETE, PUT } from "./route";

type RouteModule = typeof import("./route");

const URL_BASE = "http://localhost/api/tasks/tk_1/calendar";
const NOT_FOUND = "Không tìm thấy công việc";

const TASK: Task = {
  id: "tk_1",
  spaceId: "sp_1",
  projectId: "pr_1",
  title: "Viết báo cáo",
  description: "",
  status: "TODO",
  priority: "MEDIUM",
  dueDate: "2026-12-31",
  completedAt: null,
  addToCalendar: false,
  linkedFileIds: [],
  createdAt: "2026-11-25T00:00:00.000Z",
  updatedAt: "2026-11-25T00:00:00.000Z",
};

const ENABLED_TASK: Task = { ...TASK, addToCalendar: true };

function context(id = "tk_1") {
  return { params: Promise.resolve({ id }) };
}

function putRequest(): Request {
  return new Request(URL_BASE, { method: "PUT" });
}

function deleteRequest(): Request {
  return new Request(URL_BASE, { method: "DELETE" });
}

function expectNoServerCall(): void {
  expect(mocks.enableTaskCalendar).not.toHaveBeenCalled();
  expect(mocks.disableTaskCalendar).not.toHaveBeenCalled();
}

/**
 * Nạp lại route với module cache sạch: factory `vi.mock("@/modules/tasks/services/server/task-calendar")` chạy lại nếu
 * route import `@/modules/tasks/services/server/task-calendar`, nên `serverModuleLoaded` phản ánh đúng lần gọi này.
 */
async function freshRoute(): Promise<RouteModule> {
  vi.resetModules();
  vi.doMock("@/modules/tasks/services/server/task-calendar", serverTaskCalendarModule);
  return import("./route");
}

const STATIC_ROUTE: RouteModule = { PUT, DELETE };

const CALLS = [
  ["PUT", (id: string, route: RouteModule) => route.PUT(putRequest(), context(id))],
  ["DELETE", (id: string, route: RouteModule) => route.DELETE(deleteRequest(), context(id))],
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.enableTaskCalendar.mockResolvedValue({ ok: true, task: ENABLED_TASK });
  mocks.disableTaskCalendar.mockResolvedValue({ ok: true, task: TASK });
});

describe.each(CALLS)("%s /api/tasks/[id]/calendar — phiên và id", (method, call) => {
  it("trả 401 khi chưa đăng nhập, không import và không gọi hàm server", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    const response = await call("tk_1", await freshRoute());
    expect(response.status).toBe(401);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expectNoServerCall();
  });

  it("trả 503 ở chế độ demo và không import @/modules/tasks/services/server/task-calendar", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 503 });
    const response = await call("tk_1", await freshRoute());
    expect(response.status).toBe(503);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expectNoServerCall();
  });

  it("import @/modules/tasks/services/server/task-calendar khi đã đăng nhập", async () => {
    const response = await call("tk_1", await freshRoute());
    expect(response.status).toBe(200);
    expect(mocks.serverModuleLoaded).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["quá 64 ký tự", "a".repeat(65)],
    ["rỗng", ""],
    ["có ký tự NUL", "tk\u00001"],
  ])("trả 404 khi id %s và không gọi hàm server", async (_label, id) => {
    const response = await call(id, STATIC_ROUTE);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ data: null, error: { message: NOT_FOUND } });
    expectNoServerCall();
  });

  it("not_found → 404 không có code", async () => {
    mocks.enableTaskCalendar.mockResolvedValue({ ok: false, reason: "not_found" });
    mocks.disableTaskCalendar.mockResolvedValue({ ok: false, reason: "not_found" });
    const response = await call("tk_other", STATIC_ROUTE);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ data: null, error: { message: NOT_FOUND } });
  });

  it("error → 502 không có code, không lộ chi tiết", async () => {
    mocks.enableTaskCalendar.mockResolvedValue({ ok: false, reason: "error" });
    mocks.disableTaskCalendar.mockResolvedValue({ ok: false, reason: "error" });
    const response = await call("tk_1", STATIC_ROUTE);
    expect(response.status).toBe(502);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.code).toBeUndefined();
    expect(json.error.message).toContain("Google");
    expect(json.error.message).toContain("bận");
  });

  it("trả 500 thông báo chung khi hàm server ném, không lộ message", async () => {
    mocks.enableTaskCalendar.mockRejectedValue(new Error("secret_column"));
    mocks.disableTaskCalendar.mockRejectedValue(new Error("secret_column"));
    const response = await call("tk_1", STATIC_ROUTE);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("secret_column");
    expect(console.error).toHaveBeenCalled();
  });

  it("reason lạ → 500 chung", async () => {
    mocks.enableTaskCalendar.mockResolvedValue({ ok: false, reason: "something_else" });
    mocks.disableTaskCalendar.mockResolvedValue({ ok: false, reason: "something_else" });
    const response = await call("tk_1", STATIC_ROUTE);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("something_else");
  });

  it("không gọi connection() và không đọc body", async () => {
    const request = new Request(URL_BASE, { method, body: "{ không phải JSON" });
    const route = method === "PUT" ? PUT : DELETE;
    const response = await route(request, context());
    expect(response.status).toBe(200);
    expect(request.bodyUsed).toBe(false);
    expect(mocks.connection).not.toHaveBeenCalled();
  });
});

describe("PUT /api/tasks/[id]/calendar", () => {
  it("trả 200 Task có addToCalendar: true, gọi enable với userId + id", async () => {
    const response = await PUT(putRequest(), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: ENABLED_TASK, error: null });
    expect(mocks.enableTaskCalendar).toHaveBeenCalledTimes(1);
    expect(mocks.enableTaskCalendar).toHaveBeenCalledWith("user_1", "tk_1");
    expect(mocks.disableTaskCalendar).not.toHaveBeenCalled();
  });

  it("no_due_date → 409 code no_due_date", async () => {
    mocks.enableTaskCalendar.mockResolvedValue({ ok: false, reason: "no_due_date" });
    const response = await PUT(putRequest(), context());
    expect(response.status).toBe(409);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.code).toBe("no_due_date");
    expect(json.error.message).toContain("hạn chót");
  });

  it("not_connected → 403 code calendar_events_not_connected", async () => {
    mocks.enableTaskCalendar.mockResolvedValue({ ok: false, reason: "not_connected" });
    const response = await PUT(putRequest(), context());
    expect(response.status).toBe(403);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.code).toBe("calendar_events_not_connected");
    expect(json.error.message).toContain("Google Calendar");
  });
});

describe("DELETE /api/tasks/[id]/calendar", () => {
  it("trả 200 Task có addToCalendar: false, gọi disable với userId + id", async () => {
    const response = await DELETE(deleteRequest(), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: TASK, error: null });
    expect(mocks.disableTaskCalendar).toHaveBeenCalledTimes(1);
    expect(mocks.disableTaskCalendar).toHaveBeenCalledWith("user_1", "tk_1");
    expect(mocks.enableTaskCalendar).not.toHaveBeenCalled();
  });
});
