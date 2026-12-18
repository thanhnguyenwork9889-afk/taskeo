import "server-only";

// Xoá không gian kèm sự kiện lịch của mọi công việc trong đó (cascade trong DB không chạm tới Google).
// Tách khỏi task-calendar.ts để chiều phụ thuộc là spaces → tasks, không vòng lại (T054).
import { prisma } from "@/core/db";
import { withoutGoogleDeadline, type GooglePhase } from "@/core/google/deadline";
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
 * Xoá không gian (cascade công việc trong DB) rồi xoá sự kiện Google của các công việc đó (best-effort).
 * Đọc id sự kiện TRƯỚC khi xoá (sau cascade không còn). Xoá theo lô, mỗi lời gọi hạn
 * `CALENDAR_SYNC_TIMEOUT_MS`, tổng ngân sách `CALENDAR_BULK_DELETE_BUDGET_MS`; lỗi / quá hạn / chưa kết
 * nối / bị bỏ vì hết ngân sách → một dòng log số lượng, không ném. Kết quả = kết quả `deleteSpace`;
 * lỗi DB vẫn ném như `deleteSpace`.
 */
export async function deleteSpaceWithCalendarEvents(
  userId: string,
  spaceId: string,
  deps: TaskCalendarDeps = defaultDeps,
  inGooglePhase: GooglePhase = withoutGoogleDeadline,
): Promise<boolean> {
  const rows = await prisma.task.findMany({
    where: { userId, spaceId, calendarEventId: { not: null } },
    select: { id: true, calendarEventId: true },
    take: MAX_TASKS_PER_USER,
  });
  const deleted = await deleteSpace(userId, spaceId, inGooglePhase);
  if (!deleted) return false;

  const eventIds = rows.flatMap((row) => (row.calendarEventId === null ? [] : [row.calendarEventId]));
  if (eventIds.length === 0) return true;

  // Hai phần Google (gỡ thư mục, xoá sự kiện) mỗi phần một hạn tổng; hạn bước và ngân sách lô giữ tổng ≤ 18 s.
  const { failed, skipped } = await inGooglePhase(() => deleteEventsInChunks(userId, eventIds, deps));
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
  return true;
}
