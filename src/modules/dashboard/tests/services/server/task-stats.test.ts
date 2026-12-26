import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY_LIST_MAX } from "@/shared/schemas";

const db = vi.hoisted(() => ({
  task: { groupBy: vi.fn(), count: vi.fn(), findMany: vi.fn() },
}));

vi.mock("@/core/db", () => ({ prisma: db }));

import { taskStats } from "../../../services/server/task-stats";

const USER = "user-1";
const FROM = new Date("2026-11-24T17:00:00.000Z");

beforeEach(() => {
  vi.resetAllMocks();
  db.task.groupBy.mockResolvedValue([]);
  db.task.count.mockResolvedValue(0);
  db.task.findMany.mockResolvedValue([]);
});

describe("taskStats", () => {
  it("không có công việc → mọi số 0, không có id hoàn thành gần đây", async () => {
    await expect(taskStats(USER, { today: "2026-12-01", from: FROM })).resolves.toEqual({
      total: 0,
      done: 0,
      todo: 0,
      inProgress: 0,
      overdue: 0,
      recentDoneTaskIds: [],
    });
  });

  it("đếm theo trạng thái; total gồm cả trạng thái lạ; overdue và id lấy từ hai truy vấn riêng", async () => {
    db.task.groupBy.mockResolvedValue([
      { status: "TODO", _count: { _all: 4 } },
      { status: "IN_PROGRESS", _count: { _all: 3 } },
      { status: "DONE", _count: { _all: 5 } },
      { status: "ARCHIVED", _count: { _all: 2 } },
    ]);
    db.task.count.mockResolvedValue(2);
    db.task.findMany.mockResolvedValue([{ id: "t9" }, { id: "t2" }]);

    await expect(taskStats(USER, { today: "2026-12-01", from: FROM })).resolves.toEqual({
      total: 14,
      done: 5,
      todo: 4,
      inProgress: 3,
      overdue: 2,
      recentDoneTaskIds: ["t9", "t2"],
    });
  });

  it("mọi truy vấn lọc theo userId; overdue = chưa DONE và hạn trước hôm nay (UTC 00:00)", async () => {
    await taskStats(USER, { today: "2026-12-01", from: FROM });

    expect(db.task.groupBy).toHaveBeenCalledExactlyOnceWith({ by: ["status"], where: { userId: USER }, _count: { _all: true } });
    expect(db.task.count).toHaveBeenCalledExactlyOnceWith({
      where: { userId: USER, status: { not: "DONE" }, dueDate: { lt: new Date("2026-12-01T00:00:00.000Z") } },
    });
    expect(db.task.findMany).toHaveBeenCalledExactlyOnceWith({
      where: { userId: USER, status: "DONE", completedAt: { gte: FROM } },
      orderBy: [{ completedAt: "desc" }, { id: "desc" }],
      take: ACTIVITY_LIST_MAX,
      select: { id: true },
    });
  });

  it("`today` không đọc được → overdue 0 và không chạy truy vấn đếm (không bao giờ thành `lt: undefined` = mọi việc)", async () => {
    const stats = await taskStats(USER, { today: "không phải ngày" as never, from: FROM });
    expect(stats.overdue).toBe(0);
    expect(db.task.count).not.toHaveBeenCalled();
  });

  it("lỗi DB được ném lại (route trả 500 chung)", async () => {
    const error = new Error("DB hỏng");
    db.task.groupBy.mockRejectedValue(error);
    await expect(taskStats(USER, { today: "2026-12-01", from: FROM })).rejects.toBe(error);
  });
});
