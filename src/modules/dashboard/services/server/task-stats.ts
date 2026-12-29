import "server-only";
import type { TaskStats } from "@/shared/types";
import { ACTIVITY_LIST_MAX } from "@/shared/schemas";
import { prisma } from "@/core/db";

/** Id việc hoàn thành gần đây, khỏi tải mọi công việc về trình duyệt. Mọi truy vấn phải lọc `userId`. */
export async function taskStats(userId: string, { from }: { from: Date }): Promise<TaskStats> {
  const recent = await prisma.task.findMany({
    where: { userId, status: "DONE", completedAt: { gte: from } },
    orderBy: [{ completedAt: "desc" }, { id: "desc" }],
    take: ACTIVITY_LIST_MAX,
    select: { id: true },
  });
  return { recentDoneTaskIds: recent.map((row) => row.id) };
}
