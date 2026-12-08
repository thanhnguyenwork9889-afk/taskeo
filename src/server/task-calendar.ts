import "server-only";

// Điều phối DB + Google cho việc đẩy hạn chót công việc lên Google Calendar (T030):
// bật / tắt sự kiện, đồng bộ sau PATCH công việc, xoá công việc kèm sự kiện.
//
// Module Google (`@/server/google/calendar-task-events`) chỉ được import ĐỘNG trong `defaultDeps`,
// nên route nạp file này (vd. `PATCH /api/tasks/[id]`) không kéo theo module ghi lịch khi không cần.
// Chỉ import **kiểu** từ module đó (bị xoá lúc compile).
//
// Ghi `calendarEventId` luôn có điều kiện trên giá trị đã đọc, để hai request đồng thời không đè id
// của nhau; request thua đua xoá sự kiện thừa của mình (best-effort).
//
// Log: một dòng `{ userId, taskId, op, ... }`; không bao giờ log tiêu đề công việc, id sự kiện hay
// `message` của lỗi (có thể chứa dữ liệu / chi tiết Prisma). Lỗi Google đã được module Google log.
import { buildTaskCalendarEvent, type TaskCalendarEventBody } from "@/domain/calendar-task-event";
import { dueDateFromDb } from "@/domain/project-record";
import type { Task } from "@/domain/types";
import type { UpdateTaskInput } from "@/domain/validation";
import { prisma } from "@/server/db";
import type {
  TaskCalendarEventChangeResult,
  UpsertTaskCalendarEventResult,
} from "@/server/google/calendar-task-events";
import { deleteTask, getTask } from "@/server/tasks";

/** Các thao tác Google mà file này cần; mặc định là `@/server/google/calendar-task-events`. */
export interface TaskCalendarDeps {
  upsertEvent(
    userId: string,
    existingEventId: string | null,
    body: Readonly<TaskCalendarEventBody>,
  ): Promise<UpsertTaskCalendarEventResult>;
  patchEvent(userId: string, eventId: string, body: Readonly<TaskCalendarEventBody>): Promise<TaskCalendarEventChangeResult>;
  deleteEvent(userId: string, eventId: string): Promise<TaskCalendarEventChangeResult>;
}

const loadGoogle = () => import("@/server/google/calendar-task-events");

const defaultDeps: TaskCalendarDeps = {
  upsertEvent: async (userId, existingEventId, body) =>
    (await loadGoogle()).upsertTaskCalendarEvent(userId, existingEventId, body),
  patchEvent: async (userId, eventId, body) => (await loadGoogle()).patchTaskCalendarEvent(userId, eventId, body),
  deleteEvent: async (userId, eventId) => (await loadGoogle()).deleteTaskCalendarEvent(userId, eventId),
};

export type EnableTaskCalendarResult =
  | { ok: true; task: Task }
  | { ok: false; reason: "not_found" | "no_due_date" | "not_connected" | "error" };

export type DisableTaskCalendarResult = { ok: true; task: Task } | { ok: false; reason: "not_found" | "error" };

type CalendarOp = "enable" | "disable" | "sync" | "delete";

const LOG_PREFIX = "[task-calendar]";

const calendarSourceSelect = { id: true, title: true, dueDate: true, calendarEventId: true } as const;
const eventIdSelect = { calendarEventId: true } as const;

/** Tên lớp lỗi, không `message`. */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}

function logFailure(message: string, userId: string, taskId: string, op: CalendarOp, error: unknown): void {
  console.error(`${LOG_PREFIX} ${message}`, { userId, taskId, op, error: errorName(error) });
}

/** Token bị thu hồi / mất scope: DB vẫn bỏ `calendarEventId`, sự kiện có thể còn trên Google. */
function logEventMaybeOrphaned(userId: string, taskId: string, op: CalendarOp): void {
  console.warn(`${LOG_PREFIX} Chưa xoá được sự kiện trên Google (chưa cấp quyền), sự kiện có thể còn`, {
    userId,
    taskId,
    op,
  });
}

async function readStoredEventId(userId: string, id: string): Promise<{ calendarEventId: string | null } | null> {
  return prisma.task.findFirst({ where: { id, userId }, select: eventIdSelect });
}

/** Bỏ `calendarEventId` chỉ khi DB vẫn trỏ đúng sự kiện đã xử lý. */
async function clearEventIdIfUnchanged(userId: string, id: string, eventId: string): Promise<void> {
  await prisma.task.updateMany({ where: { id, userId, calendarEventId: eventId }, data: { calendarEventId: null } });
}

/** Xoá sự kiện, không bao giờ ném (module Google đã tự log lỗi Google). */
async function deleteEventBestEffort(
  userId: string,
  taskId: string,
  eventId: string,
  op: CalendarOp,
  deps: TaskCalendarDeps,
): Promise<void> {
  try {
    await deps.deleteEvent(userId, eventId);
  } catch (error) {
    logFailure("Không xoá được sự kiện hạn chót", userId, taskId, op, error);
  }
}

/**
 * Thua đua khi ghi id: xoá sự kiện vừa tạo / cập nhật nếu DB hiện không trỏ tới nó (sự kiện mồ côi).
 * DB đang trỏ đúng id đó (request khác đã patch cùng sự kiện) → giữ.
 */
async function discardLosingEvent(userId: string, id: string, eventId: string, deps: TaskCalendarDeps): Promise<void> {
  const stored = await readStoredEventId(userId, id);
  if (stored?.calendarEventId === eventId) return;
  await deleteEventBestEffort(userId, id, eventId, "enable", deps);
}

/**
 * Bật lịch cho công việc: chưa có sự kiện → tạo, đã có → cập nhật (mất rồi → tạo lại).
 * Không có công việc / chưa có hạn chót → lỗi, không gọi Google. Google `not_connected` / `error`
 * → lỗi, DB giữ nguyên. Ghi có điều kiện (`calendarEventId` như lúc đọc, `dueDate` khác null).
 */
export async function enableTaskCalendar(
  userId: string,
  id: string,
  deps: TaskCalendarDeps = defaultDeps,
): Promise<EnableTaskCalendarResult> {
  const source = await prisma.task.findFirst({ where: { id, userId }, select: calendarSourceSelect });
  if (!source) return { ok: false, reason: "not_found" };
  const dueDate = dueDateFromDb(source.dueDate);
  if (dueDate === null) return { ok: false, reason: "no_due_date" };

  const body = buildTaskCalendarEvent({ id: source.id, title: source.title, dueDate });
  const result = await deps.upsertEvent(userId, source.calendarEventId, body);
  if (result.kind !== "ok") return { ok: false, reason: result.kind };

  const { count } = await prisma.task.updateMany({
    where: { id, userId, calendarEventId: source.calendarEventId, dueDate: { not: null } },
    data: { calendarEventId: result.eventId },
  });
  if (count === 0) await discardLosingEvent(userId, id, result.eventId, deps);

  const task = await getTask(userId, id);
  return task ? { ok: true, task } : { ok: false, reason: "not_found" };
}

/**
 * Tắt lịch: xoá sự kiện rồi bỏ `calendarEventId` (có điều kiện). Sự kiện đã mất hoặc chưa cấp quyền
 * (token bị thu hồi) → vẫn tắt. Google lỗi khác → `error`, DB giữ nguyên.
 */
export async function disableTaskCalendar(
  userId: string,
  id: string,
  deps: TaskCalendarDeps = defaultDeps,
): Promise<DisableTaskCalendarResult> {
  const stored = await readStoredEventId(userId, id);
  if (!stored) return { ok: false, reason: "not_found" };

  const eventId = stored.calendarEventId;
  if (eventId !== null) {
    const result = await deps.deleteEvent(userId, eventId);
    if (result.kind === "error") return { ok: false, reason: "error" };
    if (result.kind === "not_connected") logEventMaybeOrphaned(userId, id, "disable");
    await clearEventIdIfUnchanged(userId, id, eventId);
  }

  const task = await getTask(userId, id);
  return task ? { ok: true, task } : { ok: false, reason: "not_found" };
}

/** Task sau khi đã bỏ `calendarEventId`: đọc lại, không còn thì suy từ `task`. */
async function rereadAfterClear(userId: string, task: Task): Promise<Task> {
  return (await getTask(userId, task.id)) ?? { ...task, addToCalendar: false };
}

async function syncStoredEvent(userId: string, task: Task, deps: TaskCalendarDeps): Promise<Task> {
  const source = await prisma.task.findFirst({ where: { id: task.id, userId }, select: calendarSourceSelect });
  if (!source) return task;
  const eventId = source.calendarEventId;
  if (eventId === null) return { ...task, addToCalendar: false };

  const dueDate = dueDateFromDb(source.dueDate);
  if (dueDate === null) {
    // Quyết định đã chốt: xoá lỗi vẫn bỏ id (không để công việc "bật lịch" mà không có hạn chót).
    const result = await deps.deleteEvent(userId, eventId);
    if (result.kind === "not_connected") logEventMaybeOrphaned(userId, task.id, "sync");
    await clearEventIdIfUnchanged(userId, task.id, eventId);
    return rereadAfterClear(userId, task);
  }

  const body = buildTaskCalendarEvent({ id: source.id, title: source.title, dueDate });
  const result = await deps.patchEvent(userId, eventId, body);
  if (result.kind !== "gone") return task;
  await clearEventIdIfUnchanged(userId, task.id, eventId);
  return rereadAfterClear(userId, task);
}

/**
 * Đồng bộ sự kiện sau khi PATCH công việc đã ghi xong (best-effort). Chỉ chạy khi công việc đang bật
 * lịch và input đổi `title` / `dueDate`; dùng giá trị đọc lại từ DB. Không bao giờ ném: lỗi bất kỳ
 * → trả `task` gốc + log một dòng an toàn.
 */
export async function syncTaskCalendarAfterUpdate(
  userId: string,
  task: Task,
  input: UpdateTaskInput,
  deps: TaskCalendarDeps = defaultDeps,
): Promise<Task> {
  if (!task.addToCalendar) return task;
  if (input.title === undefined && input.dueDate === undefined) return task;
  try {
    return await syncStoredEvent(userId, task, deps);
  } catch (error) {
    logFailure("Không đồng bộ được sự kiện hạn chót", userId, task.id, "sync", error);
    return task;
  }
}

/**
 * Xoá công việc rồi xoá sự kiện của nó (best-effort, không ném). Kết quả = kết quả `deleteTask`.
 * Lỗi DB vẫn ném như `deleteTask`.
 */
export async function deleteTaskWithCalendarEvent(
  userId: string,
  id: string,
  deps: TaskCalendarDeps = defaultDeps,
): Promise<boolean> {
  const stored = await readStoredEventId(userId, id);
  const deleted = await deleteTask(userId, id);
  const eventId = stored?.calendarEventId ?? null;
  if (deleted && eventId !== null) await deleteEventBestEffort(userId, id, eventId, "delete", deps);
  return deleted;
}
