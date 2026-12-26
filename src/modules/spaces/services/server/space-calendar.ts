import "server-only";

// Xoá không gian kèm sự kiện lịch của mọi công việc trong đó (cascade trong DB không chạm tới Google).
import { prisma } from "@/core/db";
import { keepAliveAfterResponse } from "@/core/google/after-response";
import { deleteSpace } from "./spaces";
import {
  defaultDeps,
  deleteEventsInChunks,
  LOG_PREFIX,
  MAX_TASKS_PER_USER,
  type CalendarOp,
  type TaskCalendarDeps,
} from "@/modules/tasks/server";

/**
 * Xoá không gian (cascade công việc trong DB) rồi xoá sự kiện Google của các công việc đó (best-effort). Kết
 * quả = kết quả `deleteSpace`; lỗi DB vẫn ném như `deleteSpace`.
 */
export async function deleteSpaceWithCalendarEvents(
  userId: string,
  spaceId: string,
  deps: TaskCalendarDeps = defaultDeps,
): Promise<boolean> {
  const rows = await prisma.task.findMany({
    where: { userId, spaceId, calendarEventId: { not: null } },
    select: { id: true, calendarEventId: true },
    take: MAX_TASKS_PER_USER,
  });
  const deleted = await deleteSpace(userId, spaceId);
  if (!deleted) return false;

  const eventIds = rows.flatMap((row) => (row.calendarEventId === null ? [] : [row.calendarEventId]));
  if (eventIds.length === 0) return true;

  void keepAliveAfterResponse(async () => {
    const { failed, skipped } = await deleteEventsInChunks(userId, eventIds, deps);
    if (failed > 0 || skipped > 0) {
      const op: CalendarOp = "delete-space";
      console.warn(`${LOG_PREFIX} Chưa xoá hết sự kiện của không gian đã xoá, sự kiện có thể còn`, {
        userId,
        spaceId,
        op,
        failed,
        skipped,
      });
    }
  }, "Không xoá được sự kiện lịch của không gian đã xoá");
  return true;
}
