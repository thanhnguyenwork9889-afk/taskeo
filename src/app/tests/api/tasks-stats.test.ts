import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskStats } from "@/shared/types";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  taskStats: vi.fn(),
  serverModuleLoaded: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
const serverStatsModule = vi.hoisted(() => () => {
  mocks.serverModuleLoaded();
  return { taskStats: mocks.taskStats };
});
vi.mock("@/modules/dashboard/services/server/task-stats", serverStatsModule);

import { GET } from "../../api/tasks/stats/route";

const STATS: TaskStats = { total: 3, done: 1, todo: 1, inProgress: 1, overdue: 1, recentDoneTaskIds: ["tk_1"] };
const QUERY = "?today=2026-12-01&from=2026-11-24T17:00:00.000Z";

function getRequest(query = QUERY): Request {
  return new Request(`http://localhost/api/tasks/stats${query}`);
}

async function freshRoute(): Promise<typeof import("../../api/tasks/stats/route")> {
  vi.resetModules();
  vi.doMock("@/modules/dashboard/services/server/task-stats", serverStatsModule);
  return import("../../api/tasks/stats/route");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.taskStats.mockResolvedValue(STATS);
});

describe("GET /api/tasks/stats", () => {
  it("chờ connection() rồi trả 200 { data: TaskStats, error: null }", async () => {
    const response = await GET(getRequest());
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: STATS, error: null });
  });

  it("truyền userId của phiên, today và from (đã thành Date) cho hàm server — không nhận userId từ query", async () => {
    await GET(getRequest(`${QUERY}&userId=user_khac`));
    expect(mocks.taskStats).toHaveBeenCalledExactlyOnceWith("user_1", {
      today: "2026-12-01",
      from: new Date("2026-11-24T17:00:00.000Z"),
    });
  });

  it("from có múi giờ ±hh:mm (encode %2B) được chuẩn hoá", async () => {
    await GET(getRequest("?today=2026-12-01&from=2026-12-01T00:00:00%2B07:00"));
    expect(mocks.taskStats).toHaveBeenCalledWith("user_1", { today: "2026-12-01", from: new Date("2026-11-30T17:00:00.000Z") });
  });

  it("401 khi chưa đăng nhập: không nạp module server, không gọi hàm", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 401 });
    const { GET: freshGet } = await freshRoute();
    const response = await freshGet(getRequest());
    expect(response.status).toBe(401);
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
    expect(mocks.taskStats).not.toHaveBeenCalled();
  });

  it("503 ở chế độ demo, không nạp module server", async () => {
    mocks.getApiUserId.mockResolvedValue({ ok: false, status: 503 });
    const { GET: freshGet } = await freshRoute();
    expect((await freshGet(getRequest())).status).toBe(503);
    expect(mocks.serverModuleLoaded).not.toHaveBeenCalled();
  });

  it.each([
    ["thiếu hết", ""],
    ["thiếu today", "?from=2026-11-24T17:00:00.000Z"],
    ["thiếu from", "?today=2026-12-01"],
    ["today không có thật", "?today=2026-02-30&from=2026-11-24T17:00:00.000Z"],
    ["today có giờ", "?today=2026-12-01T00:00:00Z&from=2026-11-24T17:00:00.000Z"],
    ["from không có múi giờ", "?today=2026-12-01&from=2026-11-24T17:00:00"],
    ["from rác", "?today=2026-12-01&from=hom-qua"],
    ["today rỗng", "?today=&from=2026-11-24T17:00:00.000Z"],
  ])("400 khi %s, không gọi hàm server", async (_label, query) => {
    const response = await GET(getRequest(query));
    expect(response.status).toBe(400);
    expect((await response.json()).data).toBeNull();
    expect(mocks.taskStats).not.toHaveBeenCalled();
  });

  it("400 khi key lặp", async () => {
    const response = await GET(getRequest(`${QUERY}&today=2026-12-02`));
    expect(response.status).toBe(400);
    expect(mocks.taskStats).not.toHaveBeenCalled();
  });

  it("500 thông báo chung khi hàm server ném, không lộ message", async () => {
    mocks.taskStats.mockRejectedValue(new Error("PrismaClientKnownRequestError: bảng bí mật"));
    const response = await GET(getRequest());
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain("Prisma");
    expect(text).not.toContain("bí mật");
  });
});
