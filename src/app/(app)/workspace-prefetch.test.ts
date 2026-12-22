import { beforeEach, describe, expect, it, vi } from "vitest";
import { WORKSPACE_QUERY_KEYS } from "@/shared/constants/query-keys";
import { ACTIVITY_LIST_MAX } from "@/shared/schemas/validation";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getApiUserId: vi.fn(),
  listSpaces: vi.fn(),
  listAllProjects: vi.fn(),
  listTasks: vi.fn(),
  listActivities: vi.fn(),
  order: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
vi.mock("@/modules/spaces/server", () => ({ listSpaces: mocks.listSpaces }));
vi.mock("@/modules/projects/server", () => ({ listAllProjects: mocks.listAllProjects }));
vi.mock("@/modules/tasks/server", () => ({ listTasks: mocks.listTasks }));
vi.mock("@/modules/dashboard/server", () => ({ listActivities: mocks.listActivities }));

import { prefetchWorkspace } from "./workspace-prefetch";

const W = WORKSPACE_QUERY_KEYS;

function queryData(state: Awaited<ReturnType<typeof prefetchWorkspace>>, key: readonly string[]) {
  return state?.queries.find((query) => JSON.stringify(query.queryKey) === JSON.stringify(key))?.state.data;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.getApiUserId.mockResolvedValue({ ok: true, userId: "user_1" });
  mocks.listSpaces.mockResolvedValue([{ id: "s1" }]);
  mocks.listAllProjects.mockResolvedValue([{ id: "p1" }]);
  mocks.listTasks.mockResolvedValue([{ id: "t1" }]);
  mocks.listActivities.mockResolvedValue([{ id: "a1" }]);
});

describe("prefetchWorkspace (T089)", () => {
  it("đăng nhập hợp lệ → trạng thái dehydrate có đủ bốn danh sách đúng khoá WORKSPACE_QUERY_KEYS", async () => {
    const state = await prefetchWorkspace();

    expect(state?.queries).toHaveLength(4);
    expect(queryData(state, W.spaces)).toEqual([{ id: "s1" }]);
    expect(queryData(state, W.projects)).toEqual([{ id: "p1" }]);
    expect(queryData(state, W.tasks)).toEqual([{ id: "t1" }]);
    expect(queryData(state, W.activities)).toEqual([{ id: "a1" }]);
  });

  it("đọc theo userId của phiên (không nhận từ nơi nào khác), activities lấy trần ACTIVITY_LIST_MAX, tasks không lọc", async () => {
    await prefetchWorkspace();

    expect(mocks.listSpaces).toHaveBeenCalledExactlyOnceWith("user_1");
    expect(mocks.listAllProjects).toHaveBeenCalledExactlyOnceWith("user_1");
    expect(mocks.listTasks).toHaveBeenCalledExactlyOnceWith("user_1", {});
    expect(mocks.listActivities).toHaveBeenCalledExactlyOnceWith("user_1", { limit: ACTIVITY_LIST_MAX });
  });

  it("gọi connection() trước khi đọc phiên và đứng ngoài try/catch (lỗi của nó được ném lại cho Next)", async () => {
    const sentinel = new Error("prerender-bail");
    mocks.connection.mockRejectedValueOnce(sentinel);

    await expect(prefetchWorkspace()).rejects.toBe(sentinel);
    expect(mocks.getApiUserId).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each([
    ["demo / cấu hình thiếu (503)", { ok: false, status: 503 }],
    ["chưa đăng nhập (401)", { ok: false, status: 401 }],
  ])("%s → null, không đọc DB", async (_label, result) => {
    mocks.getApiUserId.mockResolvedValue(result);

    await expect(prefetchWorkspace()).resolves.toBeNull();
    expect(mocks.listSpaces).not.toHaveBeenCalled();
    expect(mocks.listTasks).not.toHaveBeenCalled();
  });

  it("một danh sách lỗi → vắng trong trạng thái (client tải riêng), các danh sách khác vẫn có, log chỉ có tên lỗi", async () => {
    mocks.listTasks.mockRejectedValue(new Error("PrismaClientKnownRequestError: bảng bí mật"));

    const state = await prefetchWorkspace();

    expect(state?.queries).toHaveLength(3);
    expect(queryData(state, W.tasks)).toBeUndefined();
    expect(queryData(state, W.spaces)).toEqual([{ id: "s1" }]);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain("tasks");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("bí mật");
  });

  it("phiên ném lỗi (DB hỏng) → null và không ném, log chỉ có tên lỗi", async () => {
    mocks.getApiUserId.mockRejectedValue(Object.assign(new Error("chuỗi kết nối bí mật"), { name: "PrismaClientInitializationError" }));

    await expect(prefetchWorkspace()).resolves.toBeNull();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain("PrismaClientInitializationError");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("bí mật");
  });

  it("trạng thái chỉ chứa dữ liệu JSON thuần (qua được ranh giới server → client)", async () => {
    const state = await prefetchWorkspace();
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});
