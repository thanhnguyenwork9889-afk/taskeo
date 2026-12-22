import "server-only";

// Điều phối DB + Google cho việc đẩy hạn chót công việc lên Google Calendar (T030, T031):
// bật / tắt sự kiện, đồng bộ sau PATCH công việc, xoá công việc kèm sự kiện. Xoá không gian kèm sự
// kiện nằm ở `space-calendar.ts` (dùng lại phần xoá theo lô ở đây).
//
// Module Google (`@/modules/tasks/services/server/calendar-task-events`) chỉ được import ĐỘNG trong `defaultDeps`,
// nên route nạp file này (vd. `PATCH /api/tasks/[id]`) không kéo theo module ghi lịch khi không cần.
// Chỉ import **kiểu** từ module đó (bị xoá lúc compile).
//
// Ghi `calendarEventId` luôn có điều kiện trên giá trị đã đọc, để hai request đồng thời không đè id
// của nhau; request thua đua xoá sự kiện thừa của mình (best-effort).
//
// Hạn: bật / tắt (người dùng đang chờ kết quả) dùng hạn mặc định 10 s của module Google; các lời gọi
// best-effort (đồng bộ sau PATCH, xoá công việc / không gian, xoá / patch bù khi bật) dùng
// `CALENDAR_SYNC_TIMEOUT_MS` để ghi DB rẻ không kéo đuôi dài. Xoá không gian còn có ngân sách tổng
// `CALENDAR_BULK_DELETE_BUDGET_MS`: mỗi lời gọi chỉ được chờ tối đa phần ngân sách còn lại, nên phần
// gọi Google không bao giờ vượt ngân sách.
//
// Đồng bộ sau PATCH / xoá công việc: hạn tổng của route chỉ bọc lời gọi Google (`inGooglePhase`), để DB
// chậm không ăn vào thời gian dọn sự kiện. Bật lịch: xoá bù và patch bù (R8) chạy NGOÀI hạn tổng
// (`CALENDAR_SYNC_TIMEOUT_MS`): upsert có thể đã dùng hết hạn, mà bỏ thì sự kiện mồ côi / lệch.
//
// Log: một dòng `{ userId, taskId | spaceId, op, ... }`; không bao giờ log tiêu đề công việc, id sự
// kiện hay `message` của lỗi (có thể chứa dữ liệu / chi tiết Prisma). Lỗi Google đã được module Google log.
import { activityRows, type NewActivityRow } from "@/shared/utils/activity-record";
import { buildTaskCalendarEvent, type TaskCalendarEventBody } from "../calendar-task-event";
import { dueDateFromDb } from "@/shared/utils/project-record";
import { TASK_CALENDAR_ACTIVITY_MESSAGE } from "@/shared/utils/task-update-message";
import type { Task } from "@/shared/types/types";
import type { UpdateTaskInput } from "@/shared/schemas/validation";
import { prisma } from "@/core/db";
import {
  outsideGoogleDeadline,
  remainingGoogleDeadlineMs,
  withoutGoogleDeadline,
  type GooglePhase,
} from "@/core/google/deadline";
import type {
  TaskCalendarEventChangeResult,
  UpsertTaskCalendarEventResult,
} from "./calendar-task-events";
import { deleteTask, getTask } from "./tasks";

/** Hạn tổng (ms) cho mỗi lời gọi Google best-effort (đồng bộ sau PATCH, xoá công việc / không gian). */
export const CALENDAR_SYNC_TIMEOUT_MS = 4000;

/** Số sự kiện xoá song song trong một lô khi xoá không gian. */
export const CALENDAR_BULK_DELETE_CONCURRENCY = 5;

/**
 * Ngân sách tổng (ms) cho việc xoá sự kiện khi xoá không gian. Hạn mỗi lời gọi = min(`CALENDAR_SYNC_TIMEOUT_MS`,
 * phần còn lại), nên tổng không vượt ngân sách; còn dưới `CALENDAR_BULK_DELETE_MIN_CALL_MS` → bỏ các lô còn lại.
 */
export const CALENDAR_BULK_DELETE_BUDGET_MS = 8000;

/** Phần ngân sách tối thiểu (ms) để còn bắt đầu một lô xoá (dưới mức này lời gọi Google gần như chắc quá hạn). */
export const CALENDAR_BULK_DELETE_MIN_CALL_MS = 1000;

/**
 * Các thao tác Google mà file này cần; mặc định là `@/modules/tasks/services/server/calendar-task-events`.
 * `timeoutMs` bỏ trống → hạn mặc định của module Google (10 s).
 */
export interface TaskCalendarDeps {
  upsertEvent(
    userId: string,
    existingEventId: string | null,
    body: Readonly<TaskCalendarEventBody>,
  ): Promise<UpsertTaskCalendarEventResult>;
  patchEvent(
    userId: string,
    eventId: string,
    body: Readonly<TaskCalendarEventBody>,
    timeoutMs?: number,
  ): Promise<TaskCalendarEventChangeResult>;
  deleteEvent(userId: string, eventId: string, timeoutMs?: number): Promise<TaskCalendarEventChangeResult>;
  /** Đồng hồ (ms) cho ngân sách xoá hàng loạt; bỏ trống → `Date.now`. */
  now?: () => number;
}

type GoogleModule = typeof import("./calendar-task-events");

const loadGoogle = (): Promise<GoogleModule> => import("./calendar-task-events");

/** Deps của module Google, ghi đè hạn tổng nếu có `timeoutMs`. */
function googleDepsWithTimeout(google: GoogleModule, timeoutMs: number | undefined): GoogleModule["defaultDeps"] {
  return timeoutMs === undefined ? google.defaultDeps : { ...google.defaultDeps, totalTimeoutMs: timeoutMs };
}

export const defaultDeps: TaskCalendarDeps = {
  upsertEvent: async (userId, existingEventId, body) =>
    (await loadGoogle()).upsertTaskCalendarEvent(userId, existingEventId, body),
  async patchEvent(userId, eventId, body, timeoutMs) {
    const google = await loadGoogle();
    return google.patchTaskCalendarEvent(userId, eventId, body, googleDepsWithTimeout(google, timeoutMs));
  },
  async deleteEvent(userId, eventId, timeoutMs) {
    const google = await loadGoogle();
    return google.deleteTaskCalendarEvent(userId, eventId, googleDepsWithTimeout(google, timeoutMs));
  },
};

export type EnableTaskCalendarResult =
  | { ok: true; task: Task }
  | { ok: false; reason: "not_found" | "no_due_date" | "not_connected" | "error" };

export type DisableTaskCalendarResult = { ok: true; task: Task } | { ok: false; reason: "not_found" | "error" };

export type CalendarOp = "enable" | "disable" | "sync" | "delete" | "delete-space";

export const LOG_PREFIX = "[task-calendar]";

const calendarSourceSelect = { id: true, title: true, dueDate: true, calendarEventId: true } as const;
const eventIdSelect = { calendarEventId: true } as const;

/** Tên lớp lỗi, không `message`. */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}

function logFailure(message: string, userId: string, taskId: string, op: CalendarOp, error: unknown): void {
  console.error(`${LOG_PREFIX} ${message}`, { userId, taskId, op, error: errorName(error) });
}

/**
 * Xoá sự kiện không thành (`not_connected`: token bị thu hồi / mất scope; `error`: Google lỗi / quá hạn)
 * trong khi DB đã / sẽ bỏ `calendarEventId`: sự kiện có thể còn trên Google.
 */
function logEventMaybeOrphaned(
  userId: string,
  taskId: string,
  op: CalendarOp,
  reason: "not_connected" | "error",
): void {
  console.warn(`${LOG_PREFIX} Chưa xoá được sự kiện trên Google, sự kiện có thể còn`, { userId, taskId, op, reason });
}

/** Patch đồng bộ không thành: sự kiện trên Google có thể lệch tên / ngày với công việc. */
function logEventMaybeStale(userId: string, taskId: string, op: CalendarOp): void {
  console.warn(`${LOG_PREFIX} Chưa đồng bộ được sự kiện hạn chót, sự kiện có thể lệch`, { userId, taskId, op });
}

async function readStoredEventId(userId: string, id: string): Promise<{ calendarEventId: string | null } | null> {
  return prisma.task.findFirst({ where: { id, userId }, select: eventIdSelect });
}

/** Bỏ `calendarEventId` chỉ khi DB vẫn trỏ đúng sự kiện đã xử lý. */
async function clearEventIdIfUnchanged(userId: string, id: string, eventId: string): Promise<void> {
  await prisma.task.updateMany({ where: { id, userId, calendarEventId: eventId }, data: { calendarEventId: null } });
}

/** Dòng activity `task_updated` mô tả bật / tắt lịch, `createdAt = new Date()` lấy một lần. */
function calendarActivityRows(userId: string, id: string, message: string): NewActivityRow[] {
  return activityRows(userId, id, ["task_updated"], new Date(), { task_updated: message });
}

/**
 * Ghi `calendarEventId = eventId` có điều kiện (id như lúc đọc, còn hạn chót) và, khi ghi được
 * (`count > 0`), một dòng `task_updated` "Bật đồng bộ lịch" — cùng một transaction. Trả `count`.
 */
async function writeEnabledEventId(
  userId: string,
  id: string,
  expectedEventId: string | null,
  eventId: string,
): Promise<number> {
  const rows = calendarActivityRows(userId, id, TASK_CALENDAR_ACTIVITY_MESSAGE.enabled);
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.task.updateMany({
      where: { id, userId, calendarEventId: expectedEventId, dueDate: { not: null } },
      data: { calendarEventId: eventId },
    });
    if (count > 0) await tx.activity.createMany({ data: rows });
    return count;
  });
}

/**
 * Bỏ `calendarEventId` chỉ khi DB vẫn trỏ đúng `eventId` và, khi bỏ được (`count > 0`), ghi một dòng
 * `task_updated` "Tắt đồng bộ lịch" — cùng một transaction. Lỗi DB ném ra.
 */
async function clearEventIdAndRecordDisabled(userId: string, id: string, eventId: string): Promise<void> {
  const rows = calendarActivityRows(userId, id, TASK_CALENDAR_ACTIVITY_MESSAGE.disabled);
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.task.updateMany({
      where: { id, userId, calendarEventId: eventId },
      data: { calendarEventId: null },
    });
    if (count > 0) await tx.activity.createMany({ data: rows });
  });
}

/** Chạy `remove` (xoá sự kiện), không bao giờ ném; ném → log, trả `null`. */
async function deleteEventBestEffort(
  userId: string,
  taskId: string,
  op: CalendarOp,
  remove: () => Promise<TaskCalendarEventChangeResult>,
): Promise<TaskCalendarEventChangeResult | null> {
  try {
    return await remove();
  } catch (error) {
    logFailure("Không xoá được sự kiện hạn chót", userId, taskId, op, error);
    return null;
  }
}

/**
 * DB đang trỏ tới `eventId` không? Dùng trước khi xoá bù sau một transaction ném lỗi: lỗi có thể đến sau
 * khi commit đã thành công (đứt kết nối đúng lúc trả lời), khi đó sự kiện là sự kiện sống của công việc,
 * xoá nó sẽ để DB trỏ vào sự kiện đã mất. Đọc lỗi → `false` (không biết thì giữ cách cũ: xoá bù, vì id sự
 * kiện xác định theo công việc nên bật lại sẽ tạo / khôi phục đúng sự kiện đó).
 */
async function dbPointsTo(userId: string, id: string, eventId: string): Promise<boolean> {
  try {
    return (await readStoredEventId(userId, id))?.calendarEventId === eventId;
  } catch {
    return false;
  }
}

/**
 * Xoá bù sự kiện vừa ghi khi bật lịch: ngoài hạn tổng của request, hạn `CALENDAR_SYNC_TIMEOUT_MS`, không
 * ném. Không xoá được → log sự kiện có thể mồ côi.
 */
async function deleteCompensatingEvent(
  userId: string,
  taskId: string,
  eventId: string,
  deps: TaskCalendarDeps,
): Promise<void> {
  const result = await deleteEventBestEffort(userId, taskId, "enable", () =>
    outsideGoogleDeadline(() => deps.deleteEvent(userId, eventId, CALENDAR_SYNC_TIMEOUT_MS)),
  );
  if (result?.kind === "not_connected" || result?.kind === "error") {
    logEventMaybeOrphaned(userId, taskId, "enable", result.kind);
  }
}

/**
 * Thua đua khi ghi id (`count` 0). DB không trỏ tới sự kiện vừa tạo / cập nhật → xoá nó (mồ côi).
 * DB trỏ đúng id đó (request khác đã ghi cùng sự kiện): còn hạn chót → giữ; hạn chót đã bị xoá đồng
 * thời (N2) → xoá sự kiện + bỏ id, trả `"no_due_date"`.
 */
async function resolveLostWrite(
  userId: string,
  id: string,
  eventId: string,
  deps: TaskCalendarDeps,
): Promise<"no_due_date" | null> {
  const stored = await prisma.task.findFirst({
    where: { id, userId },
    select: { calendarEventId: true, dueDate: true },
  });
  if (stored?.calendarEventId !== eventId) {
    await deleteCompensatingEvent(userId, id, eventId, deps);
    return null;
  }
  if (stored.dueDate !== null) return null;
  await deleteCompensatingEvent(userId, id, eventId, deps);
  await clearEventIdIfUnchanged(userId, id, eventId);
  return "no_due_date";
}

/**
 * Sau khi ghi id thành công (R8): body gửi Google dựng từ tên / hạn chót đọc TRƯỚC lời gọi Google; PATCH
 * đồng thời lúc đó bỏ qua đồng bộ (id còn null). Tên / hạn chót đọc lại khác → patch thêm một lần
 * (best-effort, không ném, ngoài hạn tổng của request). Hạn chót đọc lại là null → không làm gì: PATCH đó chạy sau lần ghi id nên
 * tự đồng bộ. Sự kiện mất (`gone`) → bỏ id có điều kiện, trả task đọc lại.
 * Khe còn lại (chấp nhận): một PATCH khác ghi + đồng bộ giữa lúc đọc lại và lúc patch này tới Google →
 * patch này mang giá trị cũ hơn, sự kiện lệch tới lần sửa sau.
 */
async function patchIfChangedSince(
  userId: string,
  task: Task,
  sent: Readonly<{ title: string; dueDate: string }>,
  eventId: string,
  deps: TaskCalendarDeps,
): Promise<Task> {
  if (task.dueDate === null) return task;
  if (task.title === sent.title && task.dueDate === sent.dueDate) return task;

  const body = buildTaskCalendarEvent({ id: task.id, title: task.title, dueDate: task.dueDate });
  const result = await outsideGoogleDeadline(() =>
    deps.patchEvent(userId, eventId, body, CALENDAR_SYNC_TIMEOUT_MS),
  ).catch((error: unknown) => {
    logFailure("Không đồng bộ được sự kiện hạn chót", userId, task.id, "enable", error);
    return null;
  });
  if (result === null) return task;
  if (result.kind === "not_connected" || result.kind === "error") logEventMaybeStale(userId, task.id, "enable");
  if (result.kind !== "gone") return task;
  await clearEventIdIfUnchanged(userId, task.id, eventId);
  return rereadAfterClear(userId, task);
}

/**
 * Bật lịch cho công việc: chưa có sự kiện → tạo, đã có → cập nhật (mất rồi → tạo lại).
 * Không có công việc / chưa có hạn chót → lỗi, không gọi Google. Google `not_connected` / `error`
 * → lỗi, DB giữ nguyên. Ghi có điều kiện (`calendarEventId` như lúc đọc, `dueDate` khác null).
 * Thua đua vì hạn chót bị xoá đồng thời → xoá sự kiện vừa ghi (và bỏ id nếu DB trỏ tới nó), trả
 * `no_due_date`. Ghi thành công mà tên / hạn chót đã đổi trong lúc gọi Google → patch thêm (R8).
 * Ghi id và Activity `task_updated` "Bật đồng bộ lịch" trong cùng transaction, chỉ khi ghi được id
 * (`count > 0`; bật lại công việc đang bật vẫn ghi, thua đua thì không). Transaction ném → sự kiện
 * upsert trả về mà KHÁC id DB đang trỏ lúc đọc (tạo mới, hoặc tạo / khôi phục id cố định khi patch id cũ
 * thất bại) bị xoá best-effort rồi ném lại lỗi gốc; upsert trả lại đúng id cũ thì giữ (DB vẫn trỏ tới nó).
 * Trước khi xoá bù, đọc lại DB: nếu đã trỏ tới sự kiện đó (commit thành công nhưng lỗi tới sau) thì không xoá.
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

  const eventId = result.eventId;
  let count: number;
  try {
    count = await writeEnabledEventId(userId, id, source.calendarEventId, eventId);
  } catch (error) {
    if (eventId !== source.calendarEventId && !(await dbPointsTo(userId, id, eventId))) {
      await deleteCompensatingEvent(userId, id, eventId, deps);
    }
    throw error;
  }
  if (count === 0) {
    const lost = await resolveLostWrite(userId, id, eventId, deps);
    if (lost !== null) return { ok: false, reason: lost };
  }

  const task = await getTask(userId, id);
  if (!task) return { ok: false, reason: "not_found" };
  if (count === 0) return task.dueDate === null ? { ok: false, reason: "no_due_date" } : { ok: true, task };
  const synced = await patchIfChangedSince(userId, task, { title: source.title, dueDate }, eventId, deps);
  return { ok: true, task: synced };
}

/**
 * Tắt lịch: xoá sự kiện rồi bỏ `calendarEventId` (có điều kiện). Sự kiện đã mất hoặc chưa cấp quyền
 * (token bị thu hồi) → vẫn tắt. Google lỗi khác → `error`, DB giữ nguyên.
 * Bỏ id và Activity `task_updated` "Tắt đồng bộ lịch" trong cùng transaction, chỉ khi bỏ được id
 * (`count > 0`). Chưa có sự kiện → không ghi gì. Lỗi DB ném ra (route trả 500).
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
    if (result.kind === "not_connected") logEventMaybeOrphaned(userId, id, "disable", "not_connected");
    await clearEventIdAndRecordDisabled(userId, id, eventId);
  }

  const task = await getTask(userId, id);
  return task ? { ok: true, task } : { ok: false, reason: "not_found" };
}

/** Task sau khi đã bỏ `calendarEventId`: đọc lại, không còn thì suy từ `task`. */
async function rereadAfterClear(userId: string, task: Task): Promise<Task> {
  return (await getTask(userId, task.id)) ?? { ...task, addToCalendar: false };
}

async function syncStoredEvent(
  userId: string,
  task: Task,
  deps: TaskCalendarDeps,
  inGooglePhase: GooglePhase,
): Promise<Task> {
  const source = await prisma.task.findFirst({ where: { id: task.id, userId }, select: calendarSourceSelect });
  if (!source) return task;
  const eventId = source.calendarEventId;
  if (eventId === null) return { ...task, addToCalendar: false };

  const dueDate = dueDateFromDb(source.dueDate);
  if (dueDate === null) {
    // Quyết định đã chốt: xoá lỗi vẫn bỏ id (không để công việc "bật lịch" mà không có hạn chót).
    const result = await inGooglePhase(() => deps.deleteEvent(userId, eventId, CALENDAR_SYNC_TIMEOUT_MS));
    if (result.kind === "not_connected" || result.kind === "error") {
      logEventMaybeOrphaned(userId, task.id, "sync", result.kind);
    }
    await clearEventIdIfUnchanged(userId, task.id, eventId);
    return rereadAfterClear(userId, task);
  }

  const body = buildTaskCalendarEvent({ id: source.id, title: source.title, dueDate });
  const result = await inGooglePhase(() => deps.patchEvent(userId, eventId, body, CALENDAR_SYNC_TIMEOUT_MS));
  if (result.kind === "not_connected" || result.kind === "error") logEventMaybeStale(userId, task.id, "sync");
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
  inGooglePhase: GooglePhase = withoutGoogleDeadline,
): Promise<Task> {
  if (!task.addToCalendar) return task;
  if (input.title === undefined && input.dueDate === undefined) return task;
  try {
    return await syncStoredEvent(userId, task, deps, inGooglePhase);
  } catch (error) {
    logFailure("Không đồng bộ được sự kiện hạn chót", userId, task.id, "sync", error);
    return task;
  }
}

/**
 * Xoá công việc rồi xoá sự kiện của nó (best-effort, hạn `CALENDAR_SYNC_TIMEOUT_MS`, không ném).
 * Xoá sự kiện không thành → log sự kiện có thể mồ côi. Kết quả = kết quả `deleteTask`.
 * Lỗi DB vẫn ném như `deleteTask`.
 */
export async function deleteTaskWithCalendarEvent(
  userId: string,
  id: string,
  deps: TaskCalendarDeps = defaultDeps,
  inGooglePhase: GooglePhase = withoutGoogleDeadline,
): Promise<boolean> {
  const stored = await readStoredEventId(userId, id);
  const deleted = await deleteTask(userId, id);
  const eventId = stored?.calendarEventId ?? null;
  if (!deleted || eventId === null) return deleted;

  const result = await deleteEventBestEffort(userId, id, "delete", () =>
    inGooglePhase(() => deps.deleteEvent(userId, eventId, CALENDAR_SYNC_TIMEOUT_MS)),
  );
  if (result?.kind === "not_connected" || result?.kind === "error") {
    logEventMaybeOrphaned(userId, id, "delete", result.kind);
  }
  return deleted;
}

interface BulkDeleteOutcome {
  failed: number;
  skipped: number;
}

/** Xoá một sự kiện, không bao giờ ném: `true` khi `ok` / `gone`, `false` khi lỗi / chưa kết nối / ném. */
async function deleteEventQuietly(
  userId: string,
  eventId: string,
  timeoutMs: number,
  deps: TaskCalendarDeps,
): Promise<boolean> {
  try {
    const result = await deps.deleteEvent(userId, eventId, timeoutMs);
    return result.kind === "ok" || result.kind === "gone";
  } catch {
    return false;
  }
}

/**
 * Xoá các sự kiện theo lô `CALENDAR_BULK_DELETE_CONCURRENCY`, tuần tự giữa các lô. Trước mỗi lô tính phần
 * còn lại = min(phần còn của `CALENDAR_BULK_DELETE_BUDGET_MS`, phần còn của hạn tổng request nếu có —
 * `remainingGoogleDeadlineMs`): dưới `CALENDAR_BULK_DELETE_MIN_CALL_MS` → dừng, phần còn lại tính là `skipped`
 * (không phải `failed`); không thì hạn mỗi lời gọi trong lô = min(`CALENDAR_SYNC_TIMEOUT_MS`, phần còn lại).
 */
export async function deleteEventsInChunks(
  userId: string,
  eventIds: readonly string[],
  deps: TaskCalendarDeps,
): Promise<BulkDeleteOutcome> {
  const now = deps.now ?? Date.now;
  const startedAt = now();
  let failed = 0;
  for (let start = 0; start < eventIds.length; start += CALENDAR_BULK_DELETE_CONCURRENCY) {
    const budgetMs = CALENDAR_BULK_DELETE_BUDGET_MS - (now() - startedAt);
    const remainingMs = Math.min(budgetMs, remainingGoogleDeadlineMs() ?? budgetMs);
    if (remainingMs < CALENDAR_BULK_DELETE_MIN_CALL_MS) return { failed, skipped: eventIds.length - start };
    const timeoutMs = Math.min(CALENDAR_SYNC_TIMEOUT_MS, remainingMs);
    const chunk = eventIds.slice(start, start + CALENDAR_BULK_DELETE_CONCURRENCY);
    const results = await Promise.all(chunk.map((eventId) => deleteEventQuietly(userId, eventId, timeoutMs, deps)));
    failed += results.filter((deleted) => !deleted).length;
  }
  return { failed, skipped: 0 };
}
