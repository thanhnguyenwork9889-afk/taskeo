import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Activity } from "@/shared/types/types";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  listActivities: vi.fn(),
  serverModuleLoaded: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
// Factory đặt tên để `freshRoute` đăng ký lại bằng `vi.doMock` (xoá kết quả mock đã cache).
const serverActivitiesModule = vi.hoisted(() => () => {
  mocks.serverModuleLoaded();
  return { listActivities: mocks.listActivities };
});

vi.mock("@/modules/dashboard/services/server/activities", serverActivitiesModule);

import { GET } from "./route";

const ACTIVITY: Activity = {
  id: "ac_1",
  type: "task_done",
  entityId: "tk_1",
  message: "Hoàn thành công việc",
  createdAt: "2026-11-26T08:00:00.000Z",
};

const URL_BASE = "http://localhost/api/activities";

function getRequest(query = ""): Request {
  return new Request(`${URL_BASE}${query}`);
}

/**
 * Nạp lại route với module cache sạch: factory `vi.mock("@/modules/dashboard/services/server/activities")` chạy lại nếu
 * route import `@/modules/dashboard/services/server/activities`, nên `serverModuleLoaded` phản ánh đúng lần gọi này.
 */
async function freshRoute(): Promise<typeof import("./route")> {
  vi.resetModules();
  vi.doMock("@/modules/dashboard/services/server/activities", serverActivitiesModule);
  return import("./route");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.listActivities.mockResolvedValue([]);
});

describe("GET /api/activities — phiên", () => {
  it("chờ connection() trước khi đọc phiên", async () => {
    await GET(getRequest());
    expect(mocks.connection).toHaveBeenCalledTimes(1);
  });

  it("trả 401 khi chưa đăng nhập, không import và không gọi hàm server", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    const { GET: freshGet } = await freshRoute();
    const response = await freshGet(getRequest());
    expect(response.status).toBe(401);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.listActivities).not.toHaveBeenCalled();
  });

  it("trả 503 ở chế độ demo và không import @/modules/dashboard/services/server/activities", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 503 });
    const { GET: freshGet } = await freshRoute();
    const response = await freshGet(getRequest());
    expect(response.status).toBe(503);
    expect((await response.json()).data).toBeNull();
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.listActivities).not.toHaveBeenCalled();
  });
});

describe("GET /api/activities — query", () => {
  it.each(["0", "201", "1.5", "-1", "abc", "1e2"])("trả 400 khi limit=%s", async (limit) => {
    const response = await GET(getRequest(`?limit=${limit}`));
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.details.fieldErrors.limit).toBeDefined();
    expect(mocks.listActivities).not.toHaveBeenCalled();
  });

  it("trả 400 nêu key khi limit bị gửi lặp", async () => {
    const response = await GET(getRequest("?limit=10&limit=20"));
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.message).toContain("limit");
    expect(mocks.listActivities).not.toHaveBeenCalled();
  });

  it("dùng limit mặc định 50 khi không gửi", async () => {
    const response = await GET(getRequest());
    expect(response.status).toBe(200);
    expect(mocks.listActivities).toHaveBeenCalledWith("user_1", { limit: 50, from: undefined });
  });

  it("coi ?limit= rỗng như không gửi", async () => {
    await GET(getRequest("?limit="));
    expect(mocks.listActivities).toHaveBeenCalledWith("user_1", { limit: 50, from: undefined });
  });

  it("nhận limit=200 (tối đa)", async () => {
    const response = await GET(getRequest("?limit=200"));
    expect(response.status).toBe(200);
    expect(mocks.listActivities).toHaveBeenCalledWith("user_1", { limit: 200, from: undefined });
  });

  it("bỏ qua key lạ trong query", async () => {
    const response = await GET(getRequest("?limit=5&userId=user_2&foo=a&foo=b"));
    expect(response.status).toBe(200);
    expect(mocks.listActivities).toHaveBeenCalledWith("user_1", { limit: 5, from: undefined });
  });
});

describe("GET /api/activities — from", () => {
  it.each([
    ["abc"],
    ["2026-12-03"],
    ["2026-12-03T00:00:00"],
    ["2026-02-31T00:00:00Z"],
    ["2026-12-03T00:00Z"],
  ])("trả 400 khi from=%s", async (from) => {
    const response = await GET(getRequest(`?limit=200&from=${encodeURIComponent(from)}`));
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.details.fieldErrors.from).toBeDefined();
    expect(mocks.listActivities).not.toHaveBeenCalled();
  });

  it("trả 400 nêu key khi from bị gửi lặp", async () => {
    const response = await GET(getRequest("?from=2026-12-03T00:00:00Z&from=2026-12-04T00:00:00Z"));
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.data).toBeNull();
    expect(json.error.message).toContain("from");
    expect(mocks.listActivities).not.toHaveBeenCalled();
  });

  it.each([["?limit=200&from="], ["?limit=200"]])("%s → gọi không kèm from", async (query) => {
    const response = await GET(getRequest(query));
    expect(response.status).toBe(200);
    expect(mocks.listActivities).toHaveBeenCalledTimes(1);
    expect(mocks.listActivities).toHaveBeenCalledWith("user_1", { limit: 200, from: undefined });
  });

  it("from có múi giờ +07:00 (đã encode %2B) → truyền đúng Date UTC xuống hàm server (AC1)", async () => {
    const response = await GET(getRequest("?limit=200&from=2026-12-03T00:00:00%2B07:00"));
    expect(response.status).toBe(200);
    expect(mocks.listActivities).toHaveBeenCalledTimes(1);
    const [userId, options] = mocks.listActivities.mock.calls[0] as [string, { limit: number; from?: Date }];
    expect(userId).toBe("user_1");
    expect(options.limit).toBe(200);
    expect(options.from).toBeInstanceOf(Date);
    expect(options.from?.toISOString()).toBe("2026-12-02T17:00:00.000Z");
  });
});

describe("GET /api/activities — kết quả", () => {
  it("trả 200 { data: Activity[], error: null } đủ 5 trường", async () => {
    mocks.listActivities.mockResolvedValue([ACTIVITY]);
    const response = await GET(getRequest());
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual({ data: [ACTIVITY], error: null });
    expect(Object.keys(json.data[0]).sort()).toEqual(["createdAt", "entityId", "id", "message", "type"]);
  });

  it("trả 500 thông báo chung khi DB lỗi, không lộ message", async () => {
    mocks.listActivities.mockRejectedValue(new Error("PrismaClientKnownRequestError: secret table"));
    const response = await GET(getRequest());
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain("Prisma");
    expect(text).not.toContain("secret");
    expect(JSON.parse(text).data).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });
});
