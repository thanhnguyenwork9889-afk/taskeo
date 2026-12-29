import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY_LIST_MAX } from "@/shared/schemas";

const db = vi.hoisted(() => ({
  task: { findMany: vi.fn() },
}));

vi.mock("@/core/db", () => ({ prisma: db }));

import { taskStats } from "../../../services/server/task-stats";

const USER = "user-1";
const FROM = new Date("2026-11-24T17:00:00.000Z");

beforeEach(() => {
  vi.resetAllMocks();
  db.task.findMany.mockResolvedValue([]);
});

describe("taskStats", () => {
  it("không có việc hoàn thành gần đây → danh sách rỗng", async () => {
    await expect(taskStats(USER, { from: FROM })).resolves.toEqual({ recentDoneTaskIds: [] });
  });

  it("trả id theo thứ tự truy vấn", async () => {
    db.task.findMany.mockResolvedValue([{ id: "t9" }, { id: "t2" }]);
    await expect(taskStats(USER, { from: FROM })).resolves.toEqual({ recentDoneTaskIds: ["t9", "t2"] });
  });

  it("lọc theo userId (không bao giờ thấy việc của người khác), có trần", async () => {
    await taskStats(USER, { from: FROM });

    expect(db.task.findMany).toHaveBeenCalledExactlyOnceWith({
      where: { userId: USER, status: "DONE", completedAt: { gte: FROM } },
      orderBy: [{ completedAt: "desc" }, { id: "desc" }],
      take: ACTIVITY_LIST_MAX,
      select: { id: true },
    });
  });

  it("lỗi DB được ném lại (route trả 500 chung)", async () => {
    const error = new Error("DB hỏng");
    db.task.findMany.mockRejectedValue(error);
    await expect(taskStats(USER, { from: FROM })).rejects.toBe(error);
  });
});
