import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "@/shared/types/types";

const { db, tx, getTask, deleteTask, deleteSpace, google } = vi.hoisted(() => ({
  // Không có `activity` trên `db`: ghi activity phải đi qua `tx` trong `$transaction`.
  db: { task: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() }, $transaction: vi.fn() },
  // `tx.task.updateMany` chuyển tiếp sang `db.task.updateMany` (đặt ở beforeEach), để các kiểm tra cũ trên
  // `task.updateMany` (tham số, số lần, thứ tự) vẫn đúng; kiểm "ghi trong tx" bằng `tx.task.updateMany`.
  tx: { task: { updateMany: vi.fn() }, activity: { createMany: vi.fn() } },
  getTask: vi.fn(),
  deleteTask: vi.fn(),
  deleteSpace: vi.fn(),
  // Module Google giả: chỉ nhóm "deps mặc định" được phép chạm tới (kiểm ở afterEach).
  google: {
    defaultDeps: { marker: "google-default-deps" },
    upsertTaskCalendarEvent: vi.fn(),
    patchTaskCalendarEvent: vi.fn(),
    deleteTaskCalendarEvent: vi.fn(),
  },
}));

vi.mock("@/core/db", () => ({ prisma: db }));
vi.mock("@/modules/tasks/services/server/tasks", () => ({ getTask, deleteTask, MAX_TASKS_PER_USER: 2000 }));
vi.mock("@/modules/spaces/services/server/spaces", () => ({ deleteSpace }));
// Việc nền của `after()`: chạy ngay; `backgroundTasks` giữ promise để test chờ được việc xoá sự kiện (T126).
const backgroundTasks: Promise<void>[] = [];
vi.mock("@/core/google/after-response", () => ({
  keepAliveAfterResponse: (task: () => Promise<void>) => {
    const running = task();
    backgroundTasks.push(running);
    return running;
  },
}));
vi.mock("@/modules/tasks/services/server/calendar-task-events", () => google);

import {
  CALENDAR_BULK_DELETE_BUDGET_MS,
  CALENDAR_BULK_DELETE_MIN_CALL_MS,
  CALENDAR_BULK_DELETE_CONCURRENCY,
  CALENDAR_SYNC_TIMEOUT_MS,
  deleteTaskWithCalendarEvent,
  disableTaskCalendar,
  enableTaskCalendar,
  syncTaskCalendarAfterUpdate,
  type TaskCalendarDeps,
} from "./task-calendar";
import { deleteSpaceWithCalendarEvents as deleteSpaceInBackground } from "@/modules/spaces/services/server/space-calendar";

/** Xoá không gian rồi chờ việc nền xoá sự kiện xong (route thật không chờ; test cần thấy kết quả). */
async function deleteSpaceWithCalendarEvents(...args: Parameters<typeof deleteSpaceInBackground>) {
  const result = await deleteSpaceInBackground(...args);
  await Promise.all(backgroundTasks.splice(0));
  return result;
}
import { runWithDeadline, withGoogleDeadline } from "@/core/google/deadline";

const USER = "user-1";
const ID = "t1";
const TITLE = "Nộp báo cáo bí mật";
const DUE = new Date("2026-12-20T00:00:00.000Z");
const OLD_EVENT = "oldevent00";
const NEW_EVENT = "newevent00";
const SYNC_TIMEOUT = 4000;
const { task } = db;

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: ID,
    spaceId: null,
    projectId: null,
    title: TITLE,
    description: "",
    status: "TODO",
    priority: "MEDIUM",
    dueDate: "2026-12-20",
    completedAt: null,
    addToCalendar: false,
    linkedFileIds: [],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

interface Row {
  id: string;
  title: string;
  dueDate: Date | null;
  calendarEventId: string | null;
}

function row(overrides: Partial<Row> = {}): Row {
  return { id: ID, title: TITLE, dueDate: DUE, calendarEventId: null, ...overrides };
}

function makeDeps() {
  return {
    upsertEvent: vi.fn<TaskCalendarDeps["upsertEvent"]>(),
    patchEvent: vi.fn<TaskCalendarDeps["patchEvent"]>(),
    deleteEvent: vi.fn<TaskCalendarDeps["deleteEvent"]>(),
  };
}

function expectedBody(title = TITLE, start = "2026-12-20", end = "2026-12-21") {
  return {
    summary: title,
    start: { date: start },
    end: { date: end },
    transparency: "transparent",
    extendedProperties: { private: { taskeoTaskId: ID } },
  };
}

/** Mọi lời gọi Prisma phải lọc theo userId. */
function expectAllWhereHaveUserId(): void {
  for (const mock of [task.findFirst, task.findMany, task.updateMany]) {
    for (const [args] of mock.mock.calls) expect(args.where.userId).toBe(USER);
  }
  for (const mock of [getTask, deleteTask, deleteSpace]) {
    for (const call of mock.mock.calls) expect(call[0]).toBe(USER);
  }
}

/** Không dòng log nào chứa tiêu đề công việc. */
function expectLogsWithoutTitle(...spies: Array<ReturnType<typeof vi.spyOn>>): void {
  for (const spy of spies) {
    for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toContain(TITLE);
  }
}

let errorSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;
let allowGoogleModule = false;

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));
  tx.task.updateMany.mockImplementation((args: unknown) => task.updateMany(args));
  tx.activity.createMany.mockImplementation(async ({ data }: { data: unknown[] }) => ({ count: data.length }));
  allowGoogleModule = false;
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  if (!allowGoogleModule) {
    expect(google.upsertTaskCalendarEvent).not.toHaveBeenCalled();
    expect(google.patchTaskCalendarEvent).not.toHaveBeenCalled();
    expect(google.deleteTaskCalendarEvent).not.toHaveBeenCalled();
  }
  expectAllWhereHaveUserId();
  expectLogsWithoutTitle(errorSpy, warnSpy);
  errorSpy.mockRestore();
  warnSpy.mockRestore();
});

describe("enableTaskCalendar", () => {
  it("không có công việc → not_found, không gọi Google, không ghi DB", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(null);

    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "not_found" });

    expect(task.findFirst).toHaveBeenCalledWith({
      where: { id: ID, userId: USER },
      select: { id: true, title: true, dueDate: true, calendarEventId: true },
    });
    expect(deps.upsertEvent).not.toHaveBeenCalled();
    expect(task.updateMany).not.toHaveBeenCalled();
  });

  it("chưa có hạn chót → no_due_date, không gọi Google, không ghi DB", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(row({ dueDate: null }));

    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "no_due_date" });

    expect(deps.upsertEvent).not.toHaveBeenCalled();
    expect(deps.deleteEvent).not.toHaveBeenCalled();
    expect(task.updateMany).not.toHaveBeenCalled();
  });

  it.each(["not_connected", "error"] as const)("Google trả %s → trả lỗi, không ghi DB", async (kind) => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(row());
    deps.upsertEvent.mockResolvedValue({ kind });

    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: kind });

    expect(task.updateMany).not.toHaveBeenCalled();
    expect(getTask).not.toHaveBeenCalled();
  });

  it("chưa có sự kiện → upsert với null + body cả ngày, ghi có điều kiện calendarEventId: null, trả task đọc lại", async () => {
    const deps = makeDeps();
    const stored = makeTask({ addToCalendar: true });
    task.findFirst.mockResolvedValue(row());
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(stored);

    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: true, task: stored });

    expect(deps.upsertEvent).toHaveBeenCalledWith(USER, null, expectedBody());
    expect(task.updateMany).toHaveBeenCalledWith({
      where: { id: ID, userId: USER, calendarEventId: null, dueDate: { not: null } },
      data: { calendarEventId: NEW_EVENT },
    });
    expect(getTask).toHaveBeenCalledWith(USER, ID);
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it("đã có sự kiện → upsert với id cũ, where calendarEventId: id cũ", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(row({ calendarEventId: OLD_EVENT }));
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: OLD_EVENT });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(makeTask({ addToCalendar: true }));

    const result = await enableTaskCalendar(USER, ID, deps);

    expect(result.ok).toBe(true);
    expect(deps.upsertEvent).toHaveBeenCalledWith(USER, OLD_EVENT, expectedBody());
    expect(task.updateMany).toHaveBeenCalledWith({
      where: { id: ID, userId: USER, calendarEventId: OLD_EVENT, dueDate: { not: null } },
      data: { calendarEventId: OLD_EVENT },
    });
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it("thua đua (count 0) → xoá sự kiện vừa tạo rồi trả task đọc lại (của request thắng)", async () => {
    const deps = makeDeps();
    const winner = makeTask({ addToCalendar: true });
    task.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce({ calendarEventId: "winnerevent" });
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 0 });
    getTask.mockResolvedValue(winner);

    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: true, task: winner });

    expect(deps.deleteEvent).toHaveBeenCalledWith(USER, NEW_EVENT, SYNC_TIMEOUT);
    expect(deps.deleteEvent.mock.invocationCallOrder[0]).toBeLessThan(getTask.mock.invocationCallOrder[0]);
  });

  it("count 0 nhưng DB đang trỏ đúng sự kiện này → không xoá", async () => {
    const deps = makeDeps();
    task.findFirst
      .mockResolvedValueOnce(row({ calendarEventId: OLD_EVENT }))
      .mockResolvedValueOnce({ calendarEventId: OLD_EVENT });
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: OLD_EVENT });
    task.updateMany.mockResolvedValue({ count: 0 });
    getTask.mockResolvedValue(makeTask({ addToCalendar: true }));

    expect((await enableTaskCalendar(USER, ID, deps)).ok).toBe(true);

    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it("count 0 và xoá bù ném lỗi → vẫn trả task đọc lại, không ném", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValueOnce(row()).mockResolvedValueOnce({ calendarEventId: null });
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    deps.deleteEvent.mockRejectedValue(new Error("boom"));
    task.updateMany.mockResolvedValue({ count: 0 });
    getTask.mockResolvedValue(makeTask());

    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: true, task: makeTask() });
    expect(deps.deleteEvent).toHaveBeenCalledWith(USER, NEW_EVENT, SYNC_TIMEOUT);
  });

  it("count 0 và công việc đã bị xoá → xoá sự kiện vừa tạo, not_found", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValueOnce(row()).mockResolvedValueOnce(null);
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 0 });
    getTask.mockResolvedValue(null);

    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "not_found" });
    expect(deps.deleteEvent).toHaveBeenCalledWith(USER, NEW_EVENT, SYNC_TIMEOUT);
  });

  it("count 0 vì hạn chót bị xoá đồng thời → xoá sự kiện vừa tạo, no_due_date (không ok với addToCalendar false)", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValueOnce(row()).mockResolvedValueOnce({ calendarEventId: null });
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 0 });
    getTask.mockResolvedValue(makeTask({ dueDate: null, addToCalendar: false }));

    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "no_due_date" });

    expect(deps.deleteEvent).toHaveBeenCalledWith(USER, NEW_EVENT, SYNC_TIMEOUT);
    expect(deps.deleteEvent.mock.invocationCallOrder[0]).toBeLessThan(getTask.mock.invocationCallOrder[0]);
  });

  it("count 1 → trả ok theo task đọc lại (nhánh no_due_date chỉ dành cho thua đua)", async () => {
    const deps = makeDeps();
    const reread = makeTask({ dueDate: null, addToCalendar: true });
    task.findFirst.mockResolvedValue(row());
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(reread);

    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: true, task: reread });
    expect(deps.patchEvent).not.toHaveBeenCalled();
  });

  it("upsert dùng hạn mặc định, xoá bù dùng hạn đồng bộ", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValueOnce(row()).mockResolvedValueOnce({ calendarEventId: "winnerevent" });
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 0 });
    getTask.mockResolvedValue(makeTask({ addToCalendar: true }));

    await enableTaskCalendar(USER, ID, deps);

    expect(deps.upsertEvent.mock.calls[0]).toEqual([USER, null, expectedBody()]);
    expect(deps.deleteEvent.mock.calls[0]).toEqual([USER, NEW_EVENT, SYNC_TIMEOUT]);
  });

  describe("N2: thua đua vì hạn chót bị xoá đồng thời mà DB vẫn trỏ đúng sự kiện vừa ghi", () => {
    function arrangeN2(deps: ReturnType<typeof makeDeps>): void {
      task.findFirst
        .mockResolvedValueOnce(row())
        .mockResolvedValueOnce({ calendarEventId: NEW_EVENT, dueDate: null });
      deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
      task.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
      getTask.mockResolvedValue(makeTask({ dueDate: null, addToCalendar: true }));
    }

    it("xoá sự kiện (hạn đồng bộ), bỏ calendarEventId có điều kiện, trả no_due_date", async () => {
      const deps = makeDeps();
      arrangeN2(deps);
      deps.deleteEvent.mockResolvedValue({ kind: "ok" });

      expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "no_due_date" });

      expect(deps.deleteEvent).toHaveBeenCalledTimes(1);
      expect(deps.deleteEvent).toHaveBeenCalledWith(USER, NEW_EVENT, SYNC_TIMEOUT);
      expect(task.updateMany).toHaveBeenLastCalledWith({
        where: { id: ID, userId: USER, calendarEventId: NEW_EVENT },
        data: { calendarEventId: null },
      });
      expect(deps.deleteEvent.mock.invocationCallOrder[0]).toBeLessThan(
        task.updateMany.mock.invocationCallOrder[1],
      );
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it.each(["not_connected", "error"] as const)(
      "xoá trả %s → vẫn bỏ id, log sự kiện có thể mồ côi (op enable), no_due_date",
      async (kind) => {
        const deps = makeDeps();
        arrangeN2(deps);
        deps.deleteEvent.mockResolvedValue({ kind });

        expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "no_due_date" });

        expect(task.updateMany).toHaveBeenCalledTimes(2);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy.mock.calls[0][1]).toEqual({ userId: USER, taskId: ID, op: "enable", reason: kind });
        expect(JSON.stringify(warnSpy.mock.calls[0])).not.toContain(NEW_EVENT);
      },
    );

    it("xoá ném → không ném, vẫn bỏ id, no_due_date", async () => {
      const deps = makeDeps();
      arrangeN2(deps);
      deps.deleteEvent.mockRejectedValue(new Error("boom"));

      expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "no_due_date" });
      expect(task.updateMany).toHaveBeenCalledTimes(2);
      expect(errorSpy).toHaveBeenCalledTimes(1);
    });

    it("DB trỏ đúng sự kiện và vẫn còn hạn chót → giữ sự kiện, không bỏ id", async () => {
      const deps = makeDeps();
      task.findFirst
        .mockResolvedValueOnce(row({ calendarEventId: OLD_EVENT }))
        .mockResolvedValueOnce({ calendarEventId: OLD_EVENT, dueDate: DUE });
      deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: OLD_EVENT });
      task.updateMany.mockResolvedValue({ count: 0 });
      getTask.mockResolvedValue(makeTask({ addToCalendar: true }));

      expect((await enableTaskCalendar(USER, ID, deps)).ok).toBe(true);
      expect(deps.deleteEvent).not.toHaveBeenCalled();
      expect(task.updateMany).toHaveBeenCalledTimes(1);
    });
  });

  describe("R8: tên / hạn chót đổi đồng thời trong lúc gọi Google", () => {
    function arrangeR8(deps: ReturnType<typeof makeDeps>, reread: Task): void {
      task.findFirst.mockResolvedValue(row());
      deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
      task.updateMany.mockResolvedValue({ count: 1 });
      getTask.mockResolvedValue(reread);
    }

    it("tên đọc lại khác → patch thêm một lần với tên mới (hạn đồng bộ), trả task đọc lại", async () => {
      const deps = makeDeps();
      const reread = makeTask({ title: "Tên mới", addToCalendar: true });
      arrangeR8(deps, reread);
      deps.patchEvent.mockResolvedValue({ kind: "ok" });

      expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: true, task: reread });

      expect(deps.upsertEvent).toHaveBeenCalledWith(USER, null, expectedBody());
      expect(deps.patchEvent).toHaveBeenCalledTimes(1);
      expect(deps.patchEvent).toHaveBeenCalledWith(USER, NEW_EVENT, expectedBody("Tên mới"), SYNC_TIMEOUT);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it("hạn chót đọc lại khác → patch với ngày mới", async () => {
      const deps = makeDeps();
      const reread = makeTask({ dueDate: "2026-12-31", addToCalendar: true });
      arrangeR8(deps, reread);
      deps.patchEvent.mockResolvedValue({ kind: "ok" });

      expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: true, task: reread });

      expect(deps.patchEvent).toHaveBeenCalledWith(
        USER,
        NEW_EVENT,
        expectedBody(TITLE, "2026-12-31", "2027-01-01"),
        SYNC_TIMEOUT,
      );
    });

    it("tên và hạn chót không đổi → không patch thêm", async () => {
      const deps = makeDeps();
      arrangeR8(deps, makeTask({ addToCalendar: true }));

      expect((await enableTaskCalendar(USER, ID, deps)).ok).toBe(true);
      expect(deps.patchEvent).not.toHaveBeenCalled();
    });

    it("hạn chót đọc lại là null → không patch (PATCH đó tự đồng bộ)", async () => {
      const deps = makeDeps();
      arrangeR8(deps, makeTask({ title: "Tên mới", dueDate: null, addToCalendar: true }));

      expect((await enableTaskCalendar(USER, ID, deps)).ok).toBe(true);
      expect(deps.patchEvent).not.toHaveBeenCalled();
      expect(deps.deleteEvent).not.toHaveBeenCalled();
    });

    it.each(["not_connected", "error"] as const)(
      "patch thêm trả %s → vẫn ok, log sự kiện có thể lệch (op enable), không ghi DB thêm",
      async (kind) => {
        const deps = makeDeps();
        const reread = makeTask({ title: "Tên mới", addToCalendar: true });
        arrangeR8(deps, reread);
        deps.patchEvent.mockResolvedValue({ kind });

        expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: true, task: reread });

        expect(task.updateMany).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy.mock.calls[0][1]).toEqual({ userId: USER, taskId: ID, op: "enable" });
        expect(JSON.stringify(warnSpy.mock.calls[0])).not.toContain(NEW_EVENT);
      },
    );

    it("patch thêm ném → vẫn ok, không ném, log một dòng", async () => {
      const deps = makeDeps();
      const reread = makeTask({ title: "Tên mới", addToCalendar: true });
      arrangeR8(deps, reread);
      deps.patchEvent.mockRejectedValue(new Error("boom"));

      expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: true, task: reread });
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy.mock.calls[0][1]).toEqual({ userId: USER, taskId: ID, op: "enable", error: "Error" });
    });

    it("patch thêm trả gone → bỏ id có điều kiện, trả task đọc lại sau khi bỏ", async () => {
      const deps = makeDeps();
      const cleared = makeTask({ title: "Tên mới", addToCalendar: false });
      task.findFirst.mockResolvedValue(row());
      deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
      task.updateMany.mockResolvedValue({ count: 1 });
      getTask
        .mockResolvedValueOnce(makeTask({ title: "Tên mới", addToCalendar: true }))
        .mockResolvedValueOnce(cleared);
      deps.patchEvent.mockResolvedValue({ kind: "gone" });

      expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: true, task: cleared });

      expect(task.updateMany).toHaveBeenLastCalledWith({
        where: { id: ID, userId: USER, calendarEventId: NEW_EVENT },
        data: { calendarEventId: null },
      });
      expect(getTask).toHaveBeenCalledTimes(2);
    });
  });
});

describe("enableTaskCalendar ghi activity task_updated (T044)", () => {
  function arrangeWin(deps: ReturnType<typeof makeDeps>, existing: string | null = null): void {
    task.findFirst.mockResolvedValue(row({ calendarEventId: existing }));
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: existing ?? NEW_EVENT });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(makeTask({ addToCalendar: true }));
  }

  function expectEnabledRow(): void {
    expect(tx.activity.createMany).toHaveBeenCalledTimes(1);
    const { data } = tx.activity.createMany.mock.calls[0][0] as { data: unknown[] };
    expect(data).toEqual([
      {
        userId: USER,
        type: "task_updated",
        entityId: ID,
        meta: { message: "Bật đồng bộ lịch" },
        createdAt: expect.any(Date),
      },
    ]);
  }

  it("count > 0 → ghi id + 1 dòng \"Bật đồng bộ lịch\" trong cùng transaction, sau updateMany", async () => {
    const deps = makeDeps();
    arrangeWin(deps);

    expect((await enableTaskCalendar(USER, ID, deps)).ok).toBe(true);

    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.task.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.task.updateMany).toHaveBeenCalledWith({
      where: { id: ID, userId: USER, calendarEventId: null, dueDate: { not: null } },
      data: { calendarEventId: NEW_EVENT },
    });
    expectEnabledRow();
    expect(tx.task.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.activity.createMany.mock.invocationCallOrder[0],
    );
  });

  it("bật lại công việc đang bật (đã có id) → vẫn ghi 1 dòng", async () => {
    const deps = makeDeps();
    arrangeWin(deps, OLD_EVENT);

    expect((await enableTaskCalendar(USER, ID, deps)).ok).toBe(true);

    expectEnabledRow();
  });

  it("count 0 (thua đua) → không ghi activity", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValueOnce(row()).mockResolvedValueOnce({ calendarEventId: "winnerevent" });
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 0 });
    getTask.mockResolvedValue(makeTask({ addToCalendar: true }));

    expect((await enableTaskCalendar(USER, ID, deps)).ok).toBe(true);

    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("not_found / no_due_date → không mở transaction, không ghi", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(row({ dueDate: null }));

    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "not_found" });
    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "no_due_date" });

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it.each(["not_connected", "error"] as const)("Google trả %s → không mở transaction, không ghi", async (kind) => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(row());
    deps.upsertEvent.mockResolvedValue({ kind });

    expect(await enableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: kind });

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("transaction ném + sự kiện vừa tạo mới → xoá best-effort sự kiện mới rồi ném lại lỗi gốc", async () => {
    const deps = makeDeps();
    arrangeWin(deps);
    const failure = new Error("db down");
    tx.activity.createMany.mockRejectedValue(failure);
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });

    await expect(enableTaskCalendar(USER, ID, deps)).rejects.toBe(failure);

    expect(deps.deleteEvent).toHaveBeenCalledTimes(1);
    expect(deps.deleteEvent).toHaveBeenCalledWith(USER, NEW_EVENT, SYNC_TIMEOUT);
    expect(getTask).not.toHaveBeenCalled();
  });

  it("transaction ném + xoá bù cũng ném → vẫn ném lỗi gốc, log một dòng (op enable)", async () => {
    const deps = makeDeps();
    arrangeWin(deps);
    const failure = new Error("db down");
    db.$transaction.mockRejectedValue(failure);
    deps.deleteEvent.mockRejectedValue(new Error("google down"));

    await expect(enableTaskCalendar(USER, ID, deps)).rejects.toBe(failure);

    expect(deps.deleteEvent).toHaveBeenCalledWith(USER, NEW_EVENT, SYNC_TIMEOUT);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][1]).toEqual({ userId: USER, taskId: ID, op: "enable", error: "Error" });
  });

  it("transaction ném nhưng DB đã trỏ tới sự kiện vừa tạo (commit thành công, lỗi tới sau) → KHÔNG xoá bù, ném lại (T126)", async () => {
    const deps = makeDeps();
    arrangeWin(deps);
    const failure = new Error("connection reset");
    db.$transaction.mockRejectedValue(failure);
    // Lần đọc đầu (source): chưa có sự kiện. Lần đọc lại sau lỗi: DB đã trỏ tới NEW_EVENT.
    task.findFirst.mockResolvedValueOnce(row({ calendarEventId: null })).mockResolvedValueOnce({ calendarEventId: NEW_EVENT });

    await expect(enableTaskCalendar(USER, ID, deps)).rejects.toBe(failure);

    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it("transaction ném và đọc lại DB cũng lỗi → không biết commit hay chưa, giữ cách cũ: xoá bù rồi ném lỗi gốc (T126)", async () => {
    const deps = makeDeps();
    arrangeWin(deps);
    const failure = new Error("db down");
    db.$transaction.mockRejectedValue(failure);
    task.findFirst.mockResolvedValueOnce(row({ calendarEventId: null })).mockRejectedValueOnce(new Error("still down"));
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });

    await expect(enableTaskCalendar(USER, ID, deps)).rejects.toBe(failure);

    expect(deps.deleteEvent).toHaveBeenCalledWith(USER, NEW_EVENT, SYNC_TIMEOUT);
  });

  it("transaction ném khi source đã có sự kiện (cập nhật sự kiện cũ) → không xoá, ném lại", async () => {
    const deps = makeDeps();
    arrangeWin(deps, OLD_EVENT);
    const failure = new Error("db down");
    tx.activity.createMany.mockRejectedValue(failure);

    await expect(enableTaskCalendar(USER, ID, deps)).rejects.toBe(failure);

    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it("transaction ném khi source có sự kiện cũ nhưng upsert trả id khác (tạo / khôi phục id cố định) → xoá sự kiện trả về, ném lại", async () => {
    const deps = makeDeps();
    arrangeWin(deps, OLD_EVENT);
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    const failure = new Error("db down");
    tx.activity.createMany.mockRejectedValue(failure);
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });

    await expect(enableTaskCalendar(USER, ID, deps)).rejects.toBe(failure);

    expect(deps.upsertEvent).toHaveBeenCalledWith(USER, OLD_EVENT, expectedBody());
    expect(deps.deleteEvent).toHaveBeenCalledTimes(1);
    expect(deps.deleteEvent).toHaveBeenCalledWith(USER, NEW_EVENT, SYNC_TIMEOUT);
    expect(getTask).not.toHaveBeenCalled();
  });
});

describe("disableTaskCalendar", () => {
  it("không có công việc → not_found, không gọi Google", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(null);

    expect(await disableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "not_found" });
    expect(task.findFirst).toHaveBeenCalledWith({ where: { id: ID, userId: USER }, select: { calendarEventId: true } });
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it("chưa có calendarEventId → không gọi Google, không ghi DB, trả task", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: null });
    getTask.mockResolvedValue(makeTask());

    expect(await disableTaskCalendar(USER, ID, deps)).toEqual({ ok: true, task: makeTask() });
    expect(deps.deleteEvent).not.toHaveBeenCalled();
    expect(task.updateMany).not.toHaveBeenCalled();
  });

  it.each(["ok", "gone", "not_connected"] as const)(
    "delete trả %s → calendarEventId = null có điều kiện, trả task đọc lại",
    async (kind) => {
      const deps = makeDeps();
      const stored = makeTask({ addToCalendar: false });
      task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
      deps.deleteEvent.mockResolvedValue({ kind });
      task.updateMany.mockResolvedValue({ count: 1 });
      getTask.mockResolvedValue(stored);

      expect(await disableTaskCalendar(USER, ID, deps)).toEqual({ ok: true, task: stored });

      expect(deps.deleteEvent).toHaveBeenCalledWith(USER, OLD_EVENT);
      expect(task.updateMany).toHaveBeenCalledWith({
        where: { id: ID, userId: USER, calendarEventId: OLD_EVENT },
        data: { calendarEventId: null },
      });
    },
  );

  it("not_connected → log đúng một dòng ngắn (không title, không id sự kiện)", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "not_connected" });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(makeTask());

    await disableTaskCalendar(USER, ID, deps);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warnSpy.mock.calls[0])).not.toContain(OLD_EVENT);
    expect(warnSpy.mock.calls[0][1]).toMatchObject({ userId: USER, taskId: ID });
  });

  it("dùng hạn mặc định: deleteEvent không nhận timeout", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(makeTask());

    await disableTaskCalendar(USER, ID, deps);

    expect(deps.deleteEvent.mock.calls[0]).toEqual([USER, OLD_EVENT]);
  });

  it("delete lỗi → error, DB giữ nguyên", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "error" });

    expect(await disableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "error" });
    expect(task.updateMany).not.toHaveBeenCalled();
    expect(getTask).not.toHaveBeenCalled();
  });

  it("công việc bị xoá giữa chừng → not_found", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 0 });
    getTask.mockResolvedValue(null);

    expect(await disableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("disableTaskCalendar · transaction lỗi sau khi Google đã xoá (T126)", () => {
  // Cửa sổ đã biết: Google xoá xong mà DB lỗi → 500, DB còn id. Thử lại tự lành vì xoá sự kiện đã mất = `gone` = thành công.
  it("lần 1 transaction ném (id vẫn ở DB) → ném; lần 2 Google trả gone → tắt thành công, id bỏ", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deps.deleteEvent.mockResolvedValueOnce({ kind: "ok" }).mockResolvedValueOnce({ kind: "gone" });
    const failure = new Error("db down");
    db.$transaction.mockRejectedValueOnce(failure);
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(makeTask({ addToCalendar: false }));

    await expect(disableTaskCalendar(USER, ID, deps)).rejects.toBe(failure);
    expect(getTask).not.toHaveBeenCalled();

    expect((await disableTaskCalendar(USER, ID, deps)).ok).toBe(true);
    expect(deps.deleteEvent).toHaveBeenCalledTimes(2);
    expect(db.$transaction).toHaveBeenCalledTimes(2);
  });
});

describe("disableTaskCalendar ghi activity task_updated (T044)", () => {
  it.each(["ok", "gone", "not_connected"] as const)(
    "có id, delete %s, count > 0 → bỏ id + 1 dòng \"Tắt đồng bộ lịch\" trong cùng transaction",
    async (kind) => {
      const deps = makeDeps();
      task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
      deps.deleteEvent.mockResolvedValue({ kind });
      task.updateMany.mockResolvedValue({ count: 1 });
      getTask.mockResolvedValue(makeTask());

      expect((await disableTaskCalendar(USER, ID, deps)).ok).toBe(true);

      expect(db.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.task.updateMany).toHaveBeenCalledTimes(1);
      expect(tx.task.updateMany).toHaveBeenCalledWith({
        where: { id: ID, userId: USER, calendarEventId: OLD_EVENT },
        data: { calendarEventId: null },
      });
      expect(tx.activity.createMany).toHaveBeenCalledTimes(1);
      expect(tx.activity.createMany.mock.calls[0][0]).toEqual({
        data: [
          {
            userId: USER,
            type: "task_updated",
            entityId: ID,
            meta: { message: "Tắt đồng bộ lịch" },
            createdAt: expect.any(Date),
          },
        ],
      });
      expect(deps.deleteEvent.mock.invocationCallOrder[0]).toBeLessThan(db.$transaction.mock.invocationCallOrder[0]);
      expect(tx.task.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
        tx.activity.createMany.mock.invocationCallOrder[0],
      );
    },
  );

  it("không có id → không mở transaction, không ghi", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: null });
    getTask.mockResolvedValue(makeTask());

    expect((await disableTaskCalendar(USER, ID, deps)).ok).toBe(true);

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("count 0 (đã đổi đồng thời) → không ghi", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 0 });
    getTask.mockResolvedValue(makeTask());

    expect((await disableTaskCalendar(USER, ID, deps)).ok).toBe(true);

    expect(tx.task.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("delete error → không mở transaction, không ghi", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "error" });

    expect(await disableTaskCalendar(USER, ID, deps)).toEqual({ ok: false, reason: "error" });

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("transaction ném → ném lại, không đọc lại task", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 1 });
    const failure = new Error("db down");
    tx.activity.createMany.mockRejectedValue(failure);

    await expect(disableTaskCalendar(USER, ID, deps)).rejects.toBe(failure);

    expect(getTask).not.toHaveBeenCalled();
  });
});

describe("syncTaskCalendarAfterUpdate", () => {
  const enabled = makeTask({ addToCalendar: true });

  it("addToCalendar false → trả task, không đọc DB, không gọi Google", async () => {
    const deps = makeDeps();
    const plain = makeTask();

    expect(await syncTaskCalendarAfterUpdate(USER, plain, { title: "Mới" }, deps)).toBe(plain);
    expect(task.findFirst).not.toHaveBeenCalled();
    expect(deps.patchEvent).not.toHaveBeenCalled();
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it("chỉ đổi priority → không gọi Google", async () => {
    const deps = makeDeps();

    expect(await syncTaskCalendarAfterUpdate(USER, enabled, { priority: "HIGH" }, deps)).toBe(enabled);
    expect(task.findFirst).not.toHaveBeenCalled();
    expect(deps.patchEvent).not.toHaveBeenCalled();
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it("đổi title → patch với giá trị đọc lại từ DB (không phải input), trả task gốc", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(
      row({ title: "Tên trong DB", dueDate: new Date("2026-12-31T00:00:00.000Z"), calendarEventId: OLD_EVENT }),
    );
    deps.patchEvent.mockResolvedValue({ kind: "ok" });

    expect(await syncTaskCalendarAfterUpdate(USER, enabled, { title: "Tên trong input" }, deps)).toBe(enabled);

    expect(task.findFirst).toHaveBeenCalledWith({
      where: { id: ID, userId: USER },
      select: { id: true, title: true, dueDate: true, calendarEventId: true },
    });
    expect(deps.patchEvent).toHaveBeenCalledWith(
      USER,
      OLD_EVENT,
      expectedBody("Tên trong DB", "2026-12-31", "2027-01-01"),
      SYNC_TIMEOUT,
    );
    expect(task.updateMany).not.toHaveBeenCalled();
  });

  it("đổi dueDate → patch", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(row({ calendarEventId: OLD_EVENT }));
    deps.patchEvent.mockResolvedValue({ kind: "ok" });

    await syncTaskCalendarAfterUpdate(USER, enabled, { dueDate: "2026-12-20" }, deps);

    expect(deps.patchEvent).toHaveBeenCalledWith(USER, OLD_EVENT, expectedBody(), SYNC_TIMEOUT);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("dueDate null → delete sự kiện, null có điều kiện, trả task đọc lại (addToCalendar false)", async () => {
    const deps = makeDeps();
    const cleared = makeTask({ dueDate: null, addToCalendar: false });
    task.findFirst.mockResolvedValue(row({ dueDate: null, calendarEventId: OLD_EVENT }));
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(cleared);

    const result = await syncTaskCalendarAfterUpdate(USER, makeTask({ dueDate: null, addToCalendar: true }), { dueDate: null }, deps);

    expect(result).toEqual(cleared);
    expect(result.addToCalendar).toBe(false);
    expect(deps.deleteEvent).toHaveBeenCalledWith(USER, OLD_EVENT, SYNC_TIMEOUT);
    expect(deps.patchEvent).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    expect(task.updateMany).toHaveBeenCalledWith({
      where: { id: ID, userId: USER, calendarEventId: OLD_EVENT },
      data: { calendarEventId: null },
    });
  });

  it.each(["error", "not_connected"] as const)("dueDate null mà delete trả %s → vẫn đặt null", async (kind) => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(row({ dueDate: null, calendarEventId: OLD_EVENT }));
    deps.deleteEvent.mockResolvedValue({ kind });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(makeTask({ dueDate: null }));

    const result = await syncTaskCalendarAfterUpdate(USER, makeTask({ dueDate: null, addToCalendar: true }), { dueDate: null }, deps);

    expect(result.addToCalendar).toBe(false);
    expect(task.updateMany).toHaveBeenCalledWith({
      where: { id: ID, userId: USER, calendarEventId: OLD_EVENT },
      data: { calendarEventId: null },
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toEqual({ userId: USER, taskId: ID, op: "sync", reason: kind });
    expect(JSON.stringify(warnSpy.mock.calls[0])).not.toContain(OLD_EVENT);
  });

  it("patch gone → null có điều kiện, trả task đọc lại", async () => {
    const deps = makeDeps();
    const reread = makeTask({ addToCalendar: false, title: "Mới" });
    task.findFirst.mockResolvedValue(row({ calendarEventId: OLD_EVENT }));
    deps.patchEvent.mockResolvedValue({ kind: "gone" });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(reread);

    expect(await syncTaskCalendarAfterUpdate(USER, enabled, { title: "Mới" }, deps)).toEqual(reread);
    expect(task.updateMany).toHaveBeenCalledWith({
      where: { id: ID, userId: USER, calendarEventId: OLD_EVENT },
      data: { calendarEventId: null },
    });
  });

  it.each(["error", "not_connected"] as const)("patch %s → trả task gốc, không ghi DB", async (kind) => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(row({ calendarEventId: OLD_EVENT }));
    deps.patchEvent.mockResolvedValue({ kind });

    expect(await syncTaskCalendarAfterUpdate(USER, enabled, { title: "Mới" }, deps)).toBe(enabled);
    expect(task.updateMany).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toEqual({ userId: USER, taskId: ID, op: "sync" });
    expect(JSON.stringify(warnSpy.mock.calls[0])).not.toContain(OLD_EVENT);
  });

  it("prisma ném → trả task gốc, không ném, log một dòng an toàn", async () => {
    const deps = makeDeps();
    task.findFirst.mockRejectedValue(Object.assign(new Error(`P1001 ${TITLE}`), { code: "P1001" }));

    expect(await syncTaskCalendarAfterUpdate(USER, enabled, { title: "Mới" }, deps)).toBe(enabled);

    expect(deps.patchEvent).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][1]).toEqual({ userId: USER, taskId: ID, op: "sync", error: "Error" });
  });

  it("deps ném (vd. import lỗi) → trả task gốc, không ném", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(row({ calendarEventId: OLD_EVENT }));
    deps.patchEvent.mockRejectedValue(new TypeError("boom"));

    expect(await syncTaskCalendarAfterUpdate(USER, enabled, { title: "Mới" }, deps)).toBe(enabled);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it("DB không còn calendarEventId (tắt đồng thời) → không gọi Google, addToCalendar false", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(row({ calendarEventId: null }));

    const result = await syncTaskCalendarAfterUpdate(USER, enabled, { title: "Mới" }, deps);

    expect(result).toEqual({ ...enabled, addToCalendar: false });
    expect(deps.patchEvent).not.toHaveBeenCalled();
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it("công việc không còn trong DB → trả task gốc, không gọi Google", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(null);

    expect(await syncTaskCalendarAfterUpdate(USER, enabled, { title: "Mới" }, deps)).toBe(enabled);
    expect(deps.patchEvent).not.toHaveBeenCalled();
  });
});

describe("deleteTaskWithCalendarEvent", () => {
  it("có sự kiện → deleteTask rồi xoá sự kiện, true", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deleteTask.mockResolvedValue(true);
    deps.deleteEvent.mockResolvedValue({ kind: "ok" });

    expect(await deleteTaskWithCalendarEvent(USER, ID, deps)).toBe(true);

    expect(task.findFirst).toHaveBeenCalledWith({ where: { id: ID, userId: USER }, select: { calendarEventId: true } });
    expect(deleteTask).toHaveBeenCalledWith(USER, ID);
    expect(deps.deleteEvent).toHaveBeenCalledWith(USER, OLD_EVENT, SYNC_TIMEOUT);
    expect(deleteTask.mock.invocationCallOrder[0]).toBeLessThan(deps.deleteEvent.mock.invocationCallOrder[0]);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each(["not_connected", "error"] as const)(
    "Google trả %s → vẫn true, log sự kiện có thể mồ côi (không title, không id sự kiện)",
    async (kind) => {
      const deps = makeDeps();
      task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
      deleteTask.mockResolvedValue(true);
      deps.deleteEvent.mockResolvedValue({ kind });

      expect(await deleteTaskWithCalendarEvent(USER, ID, deps)).toBe(true);

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0][1]).toEqual({ userId: USER, taskId: ID, op: "delete", reason: kind });
      expect(JSON.stringify(warnSpy.mock.calls[0])).not.toContain(OLD_EVENT);
    },
  );

  it("Google gone → true, không log", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deleteTask.mockResolvedValue(true);
    deps.deleteEvent.mockResolvedValue({ kind: "gone" });

    expect(await deleteTaskWithCalendarEvent(USER, ID, deps)).toBe(true);
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["trả error", () => Promise.resolve({ kind: "error" as const })],
    ["ném", () => Promise.reject(new Error("boom"))],
  ])("Google %s → vẫn true, không ném", async (_label, impl) => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deleteTask.mockResolvedValue(true);
    deps.deleteEvent.mockImplementation(impl);

    expect(await deleteTaskWithCalendarEvent(USER, ID, deps)).toBe(true);
  });

  it("không có calendarEventId → không gọi Google", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: null });
    deleteTask.mockResolvedValue(true);

    expect(await deleteTaskWithCalendarEvent(USER, ID, deps)).toBe(true);
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it("deleteTask false → false, không gọi Google", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deleteTask.mockResolvedValue(false);

    expect(await deleteTaskWithCalendarEvent(USER, ID, deps)).toBe(false);
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it("không tìm thấy công việc → kết quả deleteTask, không gọi Google", async () => {
    const deps = makeDeps();
    task.findFirst.mockResolvedValue(null);
    deleteTask.mockResolvedValue(false);

    expect(await deleteTaskWithCalendarEvent(USER, ID, deps)).toBe(false);
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });
});

describe("deleteSpaceWithCalendarEvents", () => {
  const SPACE = "sp1";

  function eventRows(count: number): Array<{ id: string; calendarEventId: string }> {
    return Array.from({ length: count }, (_, i) => ({ id: `t${i}`, calendarEventId: `event${i}` }));
  }

  /** Deps có đồng hồ giả: mỗi lời gọi xoá sự kiện "tốn" `costMs`. */
  function depsWithClock(costMs = 0) {
    let clock = 0;
    const deps = { ...makeDeps(), now: vi.fn(() => clock) };
    deps.deleteEvent.mockImplementation(async () => {
      clock += costMs;
      return { kind: "ok" };
    });
    return deps;
  }

  it("đọc công việc có sự kiện TRƯỚC khi xoá, rồi xoá sự kiện của từng công việc (hạn đồng bộ), true", async () => {
    const deps = depsWithClock();
    task.findMany.mockResolvedValue(eventRows(3));
    deleteSpace.mockResolvedValue(true);

    expect(await deleteSpaceWithCalendarEvents(USER, SPACE, deps)).toBe(true);

    expect(task.findMany).toHaveBeenCalledWith({
      where: { userId: USER, spaceId: SPACE, calendarEventId: { not: null } },
      select: { id: true, calendarEventId: true },
      take: 2000,
    });
    expect(deleteSpace).toHaveBeenCalledWith(USER, SPACE);
    expect(task.findMany.mock.invocationCallOrder[0]).toBeLessThan(deleteSpace.mock.invocationCallOrder[0]);
    expect(deleteSpace.mock.invocationCallOrder[0]).toBeLessThan(deps.deleteEvent.mock.invocationCallOrder[0]);
    expect(deps.deleteEvent.mock.calls).toEqual([
      [USER, "event0", SYNC_TIMEOUT],
      [USER, "event1", SYNC_TIMEOUT],
      [USER, "event2", SYNC_TIMEOUT],
    ]);
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("không tìm thấy không gian → false, không gọi Google", async () => {
    const deps = depsWithClock();
    task.findMany.mockResolvedValue(eventRows(2));
    deleteSpace.mockResolvedValue(false);

    expect(await deleteSpaceWithCalendarEvents(USER, SPACE, deps)).toBe(false);
    expect(deps.deleteEvent).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("không có công việc bật lịch → true, không gọi Google", async () => {
    const deps = depsWithClock();
    task.findMany.mockResolvedValue([]);
    deleteSpace.mockResolvedValue(true);

    expect(await deleteSpaceWithCalendarEvents(USER, SPACE, deps)).toBe(true);
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });

  it(`xoá song song theo lô tối đa ${CALENDAR_BULK_DELETE_CONCURRENCY}`, async () => {
    const deps = depsWithClock();
    let inFlight = 0;
    let maxInFlight = 0;
    deps.deleteEvent.mockImplementation(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 0));
      inFlight -= 1;
      return { kind: "ok" };
    });
    task.findMany.mockResolvedValue(eventRows(12));
    deleteSpace.mockResolvedValue(true);

    expect(await deleteSpaceWithCalendarEvents(USER, SPACE, deps)).toBe(true);

    expect(CALENDAR_BULK_DELETE_CONCURRENCY).toBe(5);
    expect(deps.deleteEvent).toHaveBeenCalledTimes(12);
    expect(maxInFlight).toBe(5);
  });

  it("vượt ngân sách → dừng gọi Google, log một dòng số còn lại (không id sự kiện)", async () => {
    // Mỗi lời gọi tốn 1 s: lô 1 → 5 s, lô 2 → 10 s ≥ 8 s → lô 3 (2 sự kiện) bị bỏ.
    const deps = depsWithClock(1000);
    task.findMany.mockResolvedValue(eventRows(12));
    deleteSpace.mockResolvedValue(true);

    expect(await deleteSpaceWithCalendarEvents(USER, SPACE, deps)).toBe(true);

    expect(CALENDAR_BULK_DELETE_BUDGET_MS).toBe(8000);
    expect(deps.deleteEvent).toHaveBeenCalledTimes(10);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toEqual({
      userId: USER,
      spaceId: SPACE,
      op: "delete-space",
      failed: 0,
      skipped: 2,
    });
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain("event");
  });

  it("hạn mỗi lời gọi = min(hạn đồng bộ, ngân sách còn lại): tổng không vượt ngân sách", async () => {
    // Mỗi lời gọi tốn 0,5 s: lô 1 ở 0 s (hạn 4 s), lô 2 ở 2,5 s (còn 5,5 s → hạn 4 s), lô 3 ở 5 s (còn 3 s → hạn 3 s).
    const deps = depsWithClock(500);
    task.findMany.mockResolvedValue(eventRows(12));
    deleteSpace.mockResolvedValue(true);

    expect(await deleteSpaceWithCalendarEvents(USER, SPACE, deps)).toBe(true);

    const timeouts = deps.deleteEvent.mock.calls.map((call) => call[2]);
    expect(timeouts).toEqual([...Array(10).fill(SYNC_TIMEOUT), 3000, 3000]);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it(`ngân sách còn dưới ${CALENDAR_BULK_DELETE_MIN_CALL_MS} ms → không bắt đầu lô mới`, async () => {
    // Mỗi lời gọi tốn 1,5 s: lô 1 xong ở 7,5 s, còn 0,5 s → lô 2 (2 sự kiện) bị bỏ.
    const deps = depsWithClock(1500);
    task.findMany.mockResolvedValue(eventRows(7));
    deleteSpace.mockResolvedValue(true);

    expect(await deleteSpaceWithCalendarEvents(USER, SPACE, deps)).toBe(true);

    expect(CALENDAR_BULK_DELETE_MIN_CALL_MS).toBe(1000);
    expect(deps.deleteEvent).toHaveBeenCalledTimes(5);
    expect(warnSpy.mock.calls[0][1]).toMatchObject({ failed: 0, skipped: 2 });
  });

  it("Google ném / error / not_connected → không ném, đếm là thất bại; ok / gone là thành công", async () => {
    const deps = depsWithClock();
    deps.deleteEvent
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ kind: "error" })
      .mockResolvedValueOnce({ kind: "not_connected" })
      .mockResolvedValueOnce({ kind: "gone" })
      .mockResolvedValueOnce({ kind: "ok" })
      .mockResolvedValueOnce({ kind: "error" });
    task.findMany.mockResolvedValue(eventRows(6));
    deleteSpace.mockResolvedValue(true);

    expect(await deleteSpaceWithCalendarEvents(USER, SPACE, deps)).toBe(true);

    expect(deps.deleteEvent).toHaveBeenCalledTimes(6);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toEqual({
      userId: USER,
      spaceId: SPACE,
      op: "delete-space",
      failed: 4,
      skipped: 0,
    });
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain("event");
  });

  it("lỗi DB khi xoá không gian vẫn ném, không gọi Google", async () => {
    const deps = depsWithClock();
    task.findMany.mockResolvedValue(eventRows(1));
    deleteSpace.mockRejectedValue(new Error("P1001"));

    await expect(deleteSpaceWithCalendarEvents(USER, SPACE, deps)).rejects.toThrow("P1001");
    expect(deps.deleteEvent).not.toHaveBeenCalled();
  });
});

describe("deps mặc định (module Google nạp động)", () => {
  beforeEach(() => {
    allowGoogleModule = true;
  });

  it("hằng hạn đồng bộ = 4000 ms", () => {
    expect(CALENDAR_SYNC_TIMEOUT_MS).toBe(SYNC_TIMEOUT);
  });

  it("sync patch → patchTaskCalendarEvent với defaultDeps + totalTimeoutMs 4000", async () => {
    task.findFirst.mockResolvedValue(row({ calendarEventId: OLD_EVENT }));
    google.patchTaskCalendarEvent.mockResolvedValue({ kind: "ok" });

    await syncTaskCalendarAfterUpdate(USER, makeTask({ addToCalendar: true }), { title: "Mới" });

    expect(google.patchTaskCalendarEvent).toHaveBeenCalledWith(USER, OLD_EVENT, expectedBody(), {
      ...google.defaultDeps,
      totalTimeoutMs: SYNC_TIMEOUT,
    });
  });

  it("sync dueDate null → deleteTaskCalendarEvent với totalTimeoutMs 4000", async () => {
    task.findFirst.mockResolvedValue(row({ dueDate: null, calendarEventId: OLD_EVENT }));
    google.deleteTaskCalendarEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(makeTask({ dueDate: null }));

    await syncTaskCalendarAfterUpdate(USER, makeTask({ dueDate: null, addToCalendar: true }), { dueDate: null });

    expect(google.deleteTaskCalendarEvent).toHaveBeenCalledWith(USER, OLD_EVENT, {
      ...google.defaultDeps,
      totalTimeoutMs: SYNC_TIMEOUT,
    });
  });

  it("xoá công việc → deleteTaskCalendarEvent với totalTimeoutMs 4000", async () => {
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    deleteTask.mockResolvedValue(true);
    google.deleteTaskCalendarEvent.mockResolvedValue({ kind: "ok" });

    await deleteTaskWithCalendarEvent(USER, ID);

    expect(google.deleteTaskCalendarEvent).toHaveBeenCalledWith(USER, OLD_EVENT, {
      ...google.defaultDeps,
      totalTimeoutMs: SYNC_TIMEOUT,
    });
  });

  it("xoá không gian → deleteTaskCalendarEvent với totalTimeoutMs 4000 (đồng hồ mặc định)", async () => {
    task.findMany.mockResolvedValue([{ id: ID, calendarEventId: OLD_EVENT }]);
    deleteSpace.mockResolvedValue(true);
    google.deleteTaskCalendarEvent.mockResolvedValue({ kind: "ok" });

    expect(await deleteSpaceWithCalendarEvents(USER, "sp1")).toBe(true);

    expect(google.deleteTaskCalendarEvent).toHaveBeenCalledWith(USER, OLD_EVENT, {
      ...google.defaultDeps,
      totalTimeoutMs: SYNC_TIMEOUT,
    });
  });

  it("enable → upsertTaskCalendarEvent không kèm deps (hạn mặc định 10 s)", async () => {
    task.findFirst.mockResolvedValue(row());
    google.upsertTaskCalendarEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(makeTask({ addToCalendar: true }));

    await enableTaskCalendar(USER, ID);

    expect(google.upsertTaskCalendarEvent.mock.calls[0]).toEqual([USER, null, expectedBody()]);
  });

  it("disable → deleteTaskCalendarEvent với defaultDeps nguyên bản (không totalTimeoutMs)", async () => {
    task.findFirst.mockResolvedValue({ calendarEventId: OLD_EVENT });
    google.deleteTaskCalendarEvent.mockResolvedValue({ kind: "ok" });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(makeTask());

    await disableTaskCalendar(USER, ID);

    expect(google.deleteTaskCalendarEvent.mock.calls[0]).toEqual([USER, OLD_EVENT, google.defaultDeps]);
    expect(google.deleteTaskCalendarEvent.mock.calls[0][2]).not.toHaveProperty("totalTimeoutMs");
  });
});

describe("xoá bù khi bật lịch (R3)", () => {
  /** Giả lời gọi Google thật: đi qua `runWithDeadline`, nên hạn tổng đã hết thì không gọi gì. */
  function hangUpsertThenCheckDelete(deps: ReturnType<typeof makeDeps>, outcomes: boolean[]) {
    deps.deleteEvent.mockImplementation(async () => {
      const outcome = await runWithDeadline(async () => true, SYNC_TIMEOUT, "quá hạn");
      outcomes.push(outcome.ok);
      return { kind: outcome.ok ? "ok" : "error" };
    });
  }

  async function runExpired(run: () => Promise<unknown>): Promise<void> {
    await withGoogleDeadline(0, undefined, run);
  }

  it.each([
    ["transaction ném", () => db.$transaction.mockRejectedValueOnce(new Error("db"))],
    [
      "thua đua, DB trỏ id khác",
      () => {
        task.updateMany.mockResolvedValue({ count: 0 });
        task.findFirst.mockResolvedValue(row({ calendarEventId: OLD_EVENT }));
      },
    ],
    [
      "hạn chót bị xoá đồng thời",
      () => {
        task.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValue({ count: 1 });
        task.findFirst.mockResolvedValue(row({ calendarEventId: NEW_EVENT, dueDate: null }));
      },
    ],
  ])("%s, hạn tổng đã hết → xoá bù vẫn chạy", async (_name, arrange) => {
    const deps = makeDeps();
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    const outcomes: boolean[] = [];
    hangUpsertThenCheckDelete(deps, outcomes);
    task.findFirst.mockResolvedValueOnce(row());
    arrange();
    getTask.mockResolvedValue(makeTask());

    await runExpired(() => enableTaskCalendar(USER, ID, deps).catch(() => undefined));

    expect(outcomes).toEqual([true]);
    expect(deps.deleteEvent).toHaveBeenCalledWith(USER, NEW_EVENT, SYNC_TIMEOUT);
  });

  it.each(["not_connected", "error"] as const)("xoá bù trả %s → log sự kiện có thể mồ côi", async (kind) => {
    const deps = makeDeps();
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    deps.deleteEvent.mockResolvedValue({ kind });
    task.findFirst.mockResolvedValueOnce(row()).mockResolvedValue(row({ calendarEventId: OLD_EVENT }));
    task.updateMany.mockResolvedValue({ count: 0 });
    getTask.mockResolvedValue(makeTask());

    await enableTaskCalendar(USER, ID, deps);

    expect(warnSpy.mock.calls[0]?.[1]).toEqual({ userId: USER, taskId: ID, op: "enable", reason: kind });
  });
});

describe("patch bù R8 khi bật lịch chạy ngoài hạn tổng (T066)", () => {
  it("hạn tổng đã hết → vẫn patch tên mới", async () => {
    const deps = makeDeps();
    const reread = makeTask({ title: "Tên mới", addToCalendar: true });
    task.findFirst.mockResolvedValue(row());
    deps.upsertEvent.mockResolvedValue({ kind: "ok", eventId: NEW_EVENT });
    task.updateMany.mockResolvedValue({ count: 1 });
    getTask.mockResolvedValue(reread);
    const outcomes: boolean[] = [];
    // Như lời gọi Google thật: đi qua `runWithDeadline`, hạn tổng đã hết thì không gọi gì.
    deps.patchEvent.mockImplementation(async () => {
      const outcome = await runWithDeadline(async () => true, SYNC_TIMEOUT, "quá hạn");
      outcomes.push(outcome.ok);
      return { kind: outcome.ok ? "ok" : "error" };
    });

    const result = await withGoogleDeadline(0, undefined, () => enableTaskCalendar(USER, ID, deps));

    expect(result).toEqual({ ok: true, task: reread });
    expect(outcomes).toEqual([true]);
    expect(deps.patchEvent).toHaveBeenCalledWith(USER, NEW_EVENT, expectedBody("Tên mới"), SYNC_TIMEOUT);
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
