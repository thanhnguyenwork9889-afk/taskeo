import "server-only";
import type { TaskStats } from "@/shared/types/types";
import { ACTIVITY_LIST_MAX } from "@/shared/schemas/validation";
import { dueDateToDb } from "@/shared/utils/project-record";
import type { ISODate } from "@/shared/types/types";
import { prisma } from "@/core/db";

/**
 * Số liệu công việc của người dùng cho thẻ Hoạt động (T088), tính bằng truy vấn đếm thay vì tải mọi công việc
 * (trước đây `GET /api/tasks` trả tới `MAX_TASKS_PER_USER` dòng chỉ để đếm ở trình duyệt).
 *
 * - `done` / `todo` / `inProgress`: đếm theo `status` (`groupBy`); trạng thái lạ (không có trong schema) không tính
 *   vào ba số nhưng vẫn tính vào `total`.
 * - `overdue`: `status != DONE` và `dueDate < today` (cùng định nghĩa `isOverdue`; `dueDate` lưu UTC 00:00 nên so
 *   với `dueDateToDb(today)`).
 * - `recentDoneTaskIds`: id việc đang `DONE` có `completedAt >= from`, tối đa `ACTIVITY_LIST_MAX` (đúng bằng trần
 *   hoạt động của cửa sổ biểu đồ, không thể có nhiều hơn số hoạt động `task_done` được tải).
 *
 * Mọi truy vấn lọc `userId`.
 */
export async function taskStats(userId: string, { today, from }: { today: ISODate; from: Date }): Promise<TaskStats> {
  const todayDb = dueDateToDb(today);
  const [byStatus, overdue, recent] = await Promise.all([
    prisma.task.groupBy({ by: ["status"], where: { userId }, _count: { _all: true } }),
    // `today` đã qua schema nên luôn đọc được; vẫn chặn `null` / ngày hỏng để điều kiện không biến thành "mọi việc" hay làm Prisma ném.
    todayDb === null || Number.isNaN(todayDb.getTime())
      ? Promise.resolve(0)
      : prisma.task.count({ where: { userId, status: { not: "DONE" }, dueDate: { lt: todayDb } } }),
    prisma.task.findMany({
      where: { userId, status: "DONE", completedAt: { gte: from } },
      orderBy: [{ completedAt: "desc" }, { id: "desc" }],
      take: ACTIVITY_LIST_MAX,
      select: { id: true },
    }),
  ]);
  const count = (status: string) => byStatus.find((row) => row.status === status)?._count._all ?? 0;
  return {
    total: byStatus.reduce((sum, row) => sum + row._count._all, 0),
    done: count("DONE"),
    todo: count("TODO"),
    inProgress: count("IN_PROGRESS"),
    overdue,
    recentDoneTaskIds: recent.map((row) => row.id),
  };
}
