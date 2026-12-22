import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskRecord } from "@/modules/tasks/services/task-record";

const { db, tx } = vi.hoisted(() => ({
  db: {
    space: { findFirst: vi.fn() },
    project: { findFirst: vi.fn() },
    // Không có create / updateMany: ghi phải đi qua `tx` trong `$transaction`.
    task: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      aggregate: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
  tx: {
    task: { create: vi.fn(), updateMany: vi.fn() },
    activity: { createMany: vi.fn() },
  },
}));

vi.mock("@/core/db", () => ({ prisma: db }));

import { createTask, deleteTask, getTask, listTasks, MAX_TASKS_PER_USER, updateTask } from "./tasks";

const USER = "user-1";
const NOW = new Date("2026-11-25T08:00:00.000Z");
const CREATED = new Date("2026-11-01T00:00:00.000Z");
const { space, project, task } = db;

const TASK_SELECT = {
  id: true,
  spaceId: true,
  projectId: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  dueDate: true,
  completedAt: true,
  calendarEventId: true,
  createdAt: true,
  updatedAt: true,
  files: {
    select: { driveFileId: true },
    orderBy: [{ createdAt: "asc" }, { driveFileId: "asc" }],
    take: 50,
  },
};

/** `files` như Prisma trả theo `TASK_SELECT.files.orderBy` (thứ tự gắn), cố ý không theo thứ tự chữ cái. */
const FILES = [{ driveFileId: "file-c" }, { driveFileId: "file-a" }, { driveFileId: "file-b" }];
const LINKED = ["file-c", "file-a", "file-b"];

function record(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: "t1",
    spaceId: "s1",
    projectId: null,
    title: "Việc",
    description: null,
    status: "TODO",
    priority: "MEDIUM",
    dueDate: null,
    completedAt: null,
    calendarEventId: null,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  };
}

function prismaError(code: string): Error {
  return Object.assign(new Error(`Prisma ${code}`), { code });
}

/** Mọi lời gọi Prisma (trừ create / createMany, có userId trong data) phải lọc theo userId. */
function expectAllWhereHaveUserId(): void {
  const mocks = [
    space.findFirst,
    project.findFirst,
    task.findMany,
    task.findFirst,
    task.count,
    task.aggregate,
    tx.task.updateMany,
    task.deleteMany,
  ];
  for (const mock of mocks) {
    for (const [args] of mock.mock.calls) {
      expect(args.where.userId).toBe(USER);
    }
  }
  for (const [args] of tx.task.create.mock.calls) {
    expect(args.data.userId).toBe(USER);
  }
  for (const [args] of tx.activity.createMany.mock.calls) {
    expect(args.data.length).toBeGreaterThan(0);
    for (const row of args.data) {
      expect(row.userId).toBe(USER);
    }
  }
}

/** Các dòng activity đã ghi (gộp mọi lời gọi `tx.activity.createMany`). */
function activityRowsWritten(): Array<Record<string, unknown>> {
  return tx.activity.createMany.mock.calls.flatMap(([args]) => args.data);
}

function expectNoUndefinedValues(data: Record<string, unknown>): void {
  for (const value of Object.values(data)) {
    expect(value).not.toBeUndefined();
  }
}

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));
  tx.activity.createMany.mockImplementation(async ({ data }: { data: unknown[] }) => ({ count: data.length }));
});

describe("listTasks", () => {
  it("lọc theo userId, sắp order rồi createdAt, take = MAX_TASKS_PER_USER, trả Task", async () => {
    task.findMany.mockResolvedValue([record(), record({ id: "t2", description: "Mô tả", status: "lạ" })]);

    const result = await listTasks(USER, {});

    const args = task.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ userId: USER });
    expect(args.orderBy).toEqual([{ order: "asc" }, { createdAt: "asc" }]);
    expect(args.take).toBe(MAX_TASKS_PER_USER);
    expect(MAX_TASKS_PER_USER).toBe(2000);
    expect(args.select).toEqual(TASK_SELECT);
    expect(result).toHaveLength(2);
    expect(result[0].description).toBe("");
    expect(result[1]).toMatchObject({ id: "t2", description: "Mô tả", status: "TODO" });
    expectAllWhereHaveUserId();
  });

  it("chỉ thêm các khoá filter có mặt", async () => {
    task.findMany.mockResolvedValue([]);

    await listTasks(USER, { spaceId: "s1", status: "DONE" });
    await listTasks(USER, { projectId: "p1" });
    await listTasks(USER, { spaceId: undefined, projectId: undefined, status: undefined });

    expect(task.findMany.mock.calls[0][0].where).toEqual({ userId: USER, spaceId: "s1", status: "DONE" });
    expect(task.findMany.mock.calls[1][0].where).toEqual({ userId: USER, projectId: "p1" });
    expect(task.findMany.mock.calls[2][0].where).toEqual({ userId: USER });
    expect(Object.keys(task.findMany.mock.calls[2][0].where)).toEqual(["userId"]);
  });

  it("không gian / dự án của người khác → [] (không kiểm thêm)", async () => {
    task.findMany.mockResolvedValue([]);

    expect(await listTasks(USER, { spaceId: "s-other" })).toEqual([]);
    expect(space.findFirst).not.toHaveBeenCalled();
    expect(project.findFirst).not.toHaveBeenCalled();
  });
});

describe("linkedFileIds theo TaskFile", () => {
  it("listTasks: files trong select → linkedFileIds đúng thứ tự gắn; không có file → []", async () => {
    task.findMany.mockResolvedValue([record({ files: FILES }), record({ id: "t2", files: [] })]);

    const result = await listTasks(USER, {});

    expect(task.findMany.mock.calls[0][0].select.files).toEqual(TASK_SELECT.files);
    expect(result[0].linkedFileIds).toEqual(LINKED);
    expect(result[1].linkedFileIds).toEqual([]);
  });

  it("getTask: linkedFileIds đúng thứ tự gắn", async () => {
    task.findFirst.mockResolvedValue(record({ files: FILES }));

    const result = await getTask(USER, "t1");

    expect(task.findFirst.mock.calls[0][0].select).toEqual(TASK_SELECT);
    expect(result?.linkedFileIds).toEqual(LINKED);
  });

  it("createTask: select trong transaction có files → linkedFileIds từ bản ghi tạo", async () => {
    task.count.mockResolvedValue(0);
    task.aggregate.mockResolvedValue({ _max: { order: null } });
    tx.task.create.mockResolvedValue(record({ id: "new", files: [] }));

    const result = await createTask(USER, { title: "Việc" }, NOW);

    expect(tx.task.create.mock.calls[0][0].select).toEqual(TASK_SELECT);
    expect(result.ok && result.task.linkedFileIds).toEqual([]);
  });

  it("updateTask: đọc lại bằng TASK_SELECT → linkedFileIds đúng thứ tự gắn", async () => {
    task.findFirst
      .mockResolvedValueOnce({ status: "TODO", completedAt: null })
      .mockResolvedValueOnce(record({ title: "Đã sửa", files: FILES }));
    tx.task.updateMany.mockResolvedValue({ count: 1 });

    const result = await updateTask(USER, "t1", { title: "Đã sửa" }, NOW);

    expect(task.findFirst.mock.calls[1][0].select).toEqual(TASK_SELECT);
    expect(result.ok && result.task.linkedFileIds).toEqual(LINKED);
  });
});

describe("getTask", () => {
  it("tìm theo id + userId, trả Task không có userId / order", async () => {
    task.findFirst.mockResolvedValue(record({ dueDate: new Date("2026-12-01T00:00:00.000Z") }));

    const result = await getTask(USER, "t1");

    expect(task.findFirst.mock.calls[0][0].where).toEqual({ id: "t1", userId: USER });
    expect(task.findFirst.mock.calls[0][0].select).toEqual(TASK_SELECT);
    expect(result).toEqual({
      id: "t1",
      spaceId: "s1",
      projectId: null,
      title: "Việc",
      description: "",
      status: "TODO",
      priority: "MEDIUM",
      dueDate: "2026-12-01",
      completedAt: null,
      addToCalendar: false,
      linkedFileIds: [],
      createdAt: CREATED.toISOString(),
      updatedAt: CREATED.toISOString(),
    });
    expect(result).not.toHaveProperty("userId");
    expect(result).not.toHaveProperty("order");
  });

  it("trả null khi công việc của người khác / không có", async () => {
    task.findFirst.mockResolvedValue(null);

    expect(await getTask(USER, "t-other")).toBeNull();
  });
});

describe("createTask", () => {
  function arrangeCreate(count = 3, maxOrder: number | null = null): void {
    task.count.mockResolvedValue(count);
    task.aggregate.mockResolvedValue({ _max: { order: maxOrder } });
    tx.task.create.mockImplementation(async ({ data }) =>
      record({
        id: "new",
        spaceId: data.spaceId,
        projectId: data.projectId,
        title: data.title,
        description: data.description,
        status: data.status ?? "TODO",
        priority: data.priority ?? "MEDIUM",
        dueDate: data.dueDate ?? null,
        completedAt: data.completedAt,
      }),
    );
  }

  it("không có cả spaceId lẫn projectId → spaceId / projectId null, order 0, mô tả rỗng → null", async () => {
    arrangeCreate(0, null);

    const result = await createTask(USER, { title: "Việc", description: "" }, NOW);

    expect(space.findFirst).not.toHaveBeenCalled();
    expect(project.findFirst).not.toHaveBeenCalled();
    const args = tx.task.create.mock.calls[0][0];
    expect(args.data).toEqual({
      userId: USER,
      spaceId: null,
      projectId: null,
      title: "Việc",
      description: null,
      completedAt: null,
      order: 0,
    });
    expect(args.select).toEqual(TASK_SELECT);
    expectNoUndefinedValues(args.data);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.task).toMatchObject({ id: "new", spaceId: null, projectId: null, description: "" });
      expect(result.task).not.toHaveProperty("userId");
      expect(result.task).not.toHaveProperty("order");
    }
    expectAllWhereHaveUserId();
  });

  it("order = max(order) + 1; count / aggregate lọc userId", async () => {
    arrangeCreate(5, 9);

    await createTask(USER, { title: "Việc" }, NOW);

    expect(task.count.mock.calls[0][0].where).toEqual({ userId: USER });
    expect(task.aggregate.mock.calls[0][0]).toEqual({ where: { userId: USER }, _max: { order: true } });
    expect(tx.task.create.mock.calls[0][0].data.order).toBe(10);
  });

  it("chỉ gửi status / priority / dueDate khi có mặt; dueDate qua UTC", async () => {
    arrangeCreate();

    await createTask(USER, { title: "Việc", priority: "HIGH", status: "IN_PROGRESS", dueDate: "2026-12-01" }, NOW);

    const data = tx.task.create.mock.calls[0][0].data;
    expect(data.priority).toBe("HIGH");
    expect(data.status).toBe("IN_PROGRESS");
    expect(data.dueDate).toEqual(new Date("2026-12-01T00:00:00.000Z"));
    expect(data.completedAt).toBeNull();
  });

  it("status DONE khi tạo → completedAt = now", async () => {
    arrangeCreate();

    const result = await createTask(USER, { title: "Việc", status: "DONE" }, NOW);

    expect(tx.task.create.mock.calls[0][0].data.completedAt).toEqual(NOW);
    expect(result.ok && result.task.completedAt).toBe(NOW.toISOString());
  });

  it("chỉ projectId → spaceId theo dự án; kiểm dự án theo userId", async () => {
    arrangeCreate();
    project.findFirst.mockResolvedValue({ spaceId: "s9" });

    const result = await createTask(USER, { title: "Việc", projectId: "p1" }, NOW);

    expect(project.findFirst.mock.calls[0][0]).toEqual({ where: { id: "p1", userId: USER }, select: { spaceId: true, name: true } });
    expect(space.findFirst).not.toHaveBeenCalled();
    expect(tx.task.create.mock.calls[0][0].data).toMatchObject({ projectId: "p1", spaceId: "s9" });
    expect(result.ok && result.task.spaceId).toBe("s9");
    expectAllWhereHaveUserId();
  });

  it("projectId + spaceId: null → spaceId theo dự án", async () => {
    arrangeCreate();
    project.findFirst.mockResolvedValue({ spaceId: "s9" });

    await createTask(USER, { title: "Việc", projectId: "p1", spaceId: null }, NOW);

    expect(tx.task.create.mock.calls[0][0].data).toMatchObject({ projectId: "p1", spaceId: "s9" });
  });

  it("projectId + spaceId trùng không gian của dự án → hợp lệ", async () => {
    arrangeCreate();
    project.findFirst.mockResolvedValue({ spaceId: "s9" });

    const result = await createTask(USER, { title: "Việc", projectId: "p1", spaceId: "s9" }, NOW);

    expect(result.ok).toBe(true);
    expect(tx.task.create.mock.calls[0][0].data).toMatchObject({ projectId: "p1", spaceId: "s9" });
  });

  it("spaceId khác không gian của dự án → space_mismatch, không tạo", async () => {
    project.findFirst.mockResolvedValue({ spaceId: "s9" });

    const result = await createTask(USER, { title: "Việc", projectId: "p1", spaceId: "s1" }, NOW);

    expect(result).toEqual({ ok: false, reason: "space_mismatch" });
    expect(tx.task.create).not.toHaveBeenCalled();
  });

  it("dự án của người khác / không có → invalid_project, không tạo", async () => {
    project.findFirst.mockResolvedValue(null);

    const result = await createTask(USER, { title: "Việc", projectId: "p-other" }, NOW);

    expect(result).toEqual({ ok: false, reason: "invalid_project" });
    expect(tx.task.create).not.toHaveBeenCalled();
    expectAllWhereHaveUserId();
  });

  it("chỉ spaceId của người dùng → projectId null; kiểm không gian theo userId", async () => {
    arrangeCreate();
    space.findFirst.mockResolvedValue({ id: "s1" });

    await createTask(USER, { title: "Việc", spaceId: "s1" }, NOW);

    expect(space.findFirst.mock.calls[0][0].where).toEqual({ id: "s1", userId: USER });
    expect(project.findFirst).not.toHaveBeenCalled();
    expect(tx.task.create.mock.calls[0][0].data).toMatchObject({ spaceId: "s1", projectId: null });
    expectAllWhereHaveUserId();
  });

  it("không gian của người khác → invalid_space, không tạo", async () => {
    space.findFirst.mockResolvedValue(null);

    const result = await createTask(USER, { title: "Việc", spaceId: "s-other" }, NOW);

    expect(result).toEqual({ ok: false, reason: "invalid_space" });
    expect(tx.task.create).not.toHaveBeenCalled();
  });

  it("projectId: null + spaceId: null → cả hai null, không kiểm gì", async () => {
    arrangeCreate();

    await createTask(USER, { title: "Việc", projectId: null, spaceId: null }, NOW);

    expect(space.findFirst).not.toHaveBeenCalled();
    expect(project.findFirst).not.toHaveBeenCalled();
    expect(tx.task.create.mock.calls[0][0].data).toMatchObject({ spaceId: null, projectId: null });
  });

  it("đủ MAX_TASKS_PER_USER → limit, không tạo", async () => {
    arrangeCreate(MAX_TASKS_PER_USER);

    const result = await createTask(USER, { title: "Việc" }, NOW);

    expect(result).toEqual({ ok: false, reason: "limit" });
    expect(tx.task.create).not.toHaveBeenCalled();
  });

  it("P2003 khi có projectId → invalid_project", async () => {
    arrangeCreate();
    project.findFirst.mockResolvedValue({ spaceId: "s9" });
    tx.task.create.mockRejectedValue(prismaError("P2003"));

    expect(await createTask(USER, { title: "Việc", projectId: "p1" }, NOW)).toEqual({
      ok: false,
      reason: "invalid_project",
    });
  });

  it("P2003 khi chỉ có spaceId → invalid_space", async () => {
    arrangeCreate();
    space.findFirst.mockResolvedValue({ id: "s1" });
    tx.task.create.mockRejectedValue(prismaError("P2003"));

    expect(await createTask(USER, { title: "Việc", spaceId: "s1" }, NOW)).toEqual({
      ok: false,
      reason: "invalid_space",
    });
  });

  it("lỗi khác ném tiếp", async () => {
    arrangeCreate();
    const error = prismaError("P1001");
    tx.task.create.mockRejectedValue(error);

    await expect(createTask(USER, { title: "Việc" }, NOW)).rejects.toBe(error);
  });

  describe("activity", () => {
    it("tạo → task.create và activity.createMany cùng một tx; 1 task_created đúng trường", async () => {
      arrangeCreate();

      const result = await createTask(USER, { title: "Việc" }, NOW);

      expect(db.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.task.create).toHaveBeenCalledTimes(1);
      expect(tx.activity.createMany).toHaveBeenCalledTimes(1);
      expect(activityRowsWritten()).toEqual([
        { userId: USER, type: "task_created", entityId: "new", meta: { message: "Tạo công việc" }, createdAt: NOW },
      ]);
      expect(tx.task.create.mock.invocationCallOrder[0]).toBeLessThan(
        tx.activity.createMany.mock.invocationCallOrder[0],
      );
      expect(result.ok && result.task.id).toBe("new");
      expectAllWhereHaveUserId();
    });

    it("tạo DONE → task_created rồi task_done", async () => {
      arrangeCreate();

      await createTask(USER, { title: "Việc", status: "DONE" }, NOW);

      expect(activityRowsWritten()).toEqual([
        { userId: USER, type: "task_created", entityId: "new", meta: { message: "Tạo công việc" }, createdAt: NOW },
        { userId: USER, type: "task_done", entityId: "new", meta: { message: "Hoàn thành công việc" }, createdAt: NOW },
      ]);
      expectAllWhereHaveUserId();
    });

    it("P2003 từ task.create → reason cũ, không ghi activity", async () => {
      arrangeCreate();
      project.findFirst.mockResolvedValue({ spaceId: "s9" });
      tx.task.create.mockRejectedValue(prismaError("P2003"));

      expect(await createTask(USER, { title: "Việc", projectId: "p1" }, NOW)).toEqual({
        ok: false,
        reason: "invalid_project",
      });
      expect(tx.activity.createMany).not.toHaveBeenCalled();
    });

    it("activity.createMany reject → hàm ném lại đúng lỗi đó", async () => {
      arrangeCreate();
      const error = prismaError("P1001");
      tx.activity.createMany.mockRejectedValue(error);

      await expect(createTask(USER, { title: "Việc" }, NOW)).rejects.toBe(error);
      expect(tx.task.create).toHaveBeenCalledTimes(1);
    });

    it("space_mismatch / invalid_project / invalid_space / limit → không mở $transaction", async () => {
      project.findFirst.mockResolvedValueOnce({ spaceId: "s9" }).mockResolvedValueOnce(null);
      space.findFirst.mockResolvedValue(null);
      arrangeCreate(MAX_TASKS_PER_USER);

      expect(await createTask(USER, { title: "Việc", projectId: "p1", spaceId: "s1" }, NOW)).toEqual({
        ok: false,
        reason: "space_mismatch",
      });
      expect(await createTask(USER, { title: "Việc", projectId: "p-other" }, NOW)).toEqual({
        ok: false,
        reason: "invalid_project",
      });
      expect(await createTask(USER, { title: "Việc", spaceId: "s-other" }, NOW)).toEqual({
        ok: false,
        reason: "invalid_space",
      });
      expect(await createTask(USER, { title: "Việc" }, NOW)).toEqual({ ok: false, reason: "limit" });

      expect(db.$transaction).not.toHaveBeenCalled();
      expect(tx.activity.createMany).not.toHaveBeenCalled();
    });
  });
});

describe("updateTask", () => {
  /** Hiện trạng đọc trước khi sửa; mặc định khác giá trị các test gửi lên để trường nào cũng tính là "có đổi". */
  const CURRENT_DEFAULTS = {
    status: "TODO",
    completedAt: null,
    title: "Tên cũ",
    description: "Mô tả cũ",
    priority: "MEDIUM",
    dueDate: new Date("2026-06-01T00:00:00.000Z"),
    projectId: "p-hien-tai",
  };

  function arrangeUpdate(current: Record<string, unknown> = {}): void {
    current = { ...CURRENT_DEFAULTS, ...current };
    task.findFirst.mockResolvedValueOnce(current).mockResolvedValueOnce(record({ title: "Đã sửa" }));
    tx.task.updateMany.mockResolvedValue({ count: 1 });
  }

  function updateData(): Record<string, unknown> {
    return tx.task.updateMany.mock.calls[0][0].data;
  }

  it("đọc hiện trạng theo id + userId, một updateMany theo id + userId, đọc lại bằng getTask", async () => {
    arrangeUpdate();

    const result = await updateTask(USER, "t1", { title: "Đã sửa" }, NOW);

    expect(task.findFirst.mock.calls[0][0]).toEqual({
      where: { id: "t1", userId: USER },
      select: {
        status: true,
        completedAt: true,
        title: true,
        description: true,
        priority: true,
        dueDate: true,
        projectId: true,
      },
    });
    expect(tx.task.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.task.updateMany.mock.calls[0][0].where).toEqual({ id: "t1", userId: USER });
    expect(updateData()).toEqual({ title: "Đã sửa" });
    expect(task.findFirst.mock.calls[1][0]).toEqual({ where: { id: "t1", userId: USER }, select: TASK_SELECT });
    expect(result.ok && result.task.title).toBe("Đã sửa");
    if (result.ok) {
      expect(result.task).not.toHaveProperty("userId");
      expect(result.task).not.toHaveProperty("order");
    }
    expectAllWhereHaveUserId();
  });

  it("không gửi undefined, không có completedAt khi không đổi status; mô tả rỗng → null", async () => {
    arrangeUpdate({ status: "DONE", completedAt: CREATED });

    await updateTask(USER, "t1", { description: "", priority: "LOW", dueDate: null }, NOW);

    expect(updateData()).toEqual({ description: null, priority: "LOW", dueDate: null });
    expect(updateData()).not.toHaveProperty("completedAt");
    expectNoUndefinedValues(updateData());
  });

  it("bỏ khoá lạ (không spread input)", async () => {
    arrangeUpdate();
    const input = { title: "Đã sửa", userId: "other", spaceId: "s-x" } as unknown as Parameters<typeof updateTask>[2];

    await updateTask(USER, "t1", input, NOW);

    expect(updateData()).toEqual({ title: "Đã sửa" });
  });

  it("dueDate qua UTC", async () => {
    arrangeUpdate();

    await updateTask(USER, "t1", { dueDate: "2026-12-01" }, NOW);

    expect(updateData()).toEqual({ dueDate: new Date("2026-12-01T00:00:00.000Z") });
  });

  it("TODO → DONE → completedAt = now", async () => {
    arrangeUpdate();

    await updateTask(USER, "t1", { status: "DONE" }, NOW);

    expect(updateData()).toEqual({ status: "DONE", completedAt: NOW });
  });

  it("DONE → TODO → completedAt: null", async () => {
    arrangeUpdate({ status: "DONE", completedAt: CREATED });

    await updateTask(USER, "t1", { status: "TODO" }, NOW);

    expect(updateData()).toEqual({ status: "TODO", completedAt: null });
  });

  it("status gửi lên trùng status hiện tại → data không có status lẫn completedAt", async () => {
    arrangeUpdate({ status: "DONE", completedAt: CREATED });

    await updateTask(USER, "t1", { status: "DONE", title: "Đã sửa" }, NOW);

    expect(updateData()).toEqual({ title: "Đã sửa" });
  });

  it("chỉ gửi status như cũ → không gọi updateMany (data rỗng), đọc lại và trả task", async () => {
    arrangeUpdate({ status: "DONE", completedAt: CREATED });

    const result = await updateTask(USER, "t1", { status: "DONE" }, NOW);

    expect(tx.task.updateMany).not.toHaveBeenCalled();
    expect(task.findFirst).toHaveBeenCalledTimes(2);
    expect(task.findFirst.mock.calls[1][0].where).toEqual({ id: "t1", userId: USER });
    expect(result.ok).toBe(true);
  });

  it("gửi lại đúng giá trị cũ của mọi trường → không updateMany, không ghi activity", async () => {
    const same = {
      status: "TODO",
      completedAt: null,
      title: "Việc",
      description: null,
      priority: "MEDIUM",
      dueDate: new Date("2026-12-01T00:00:00.000Z"),
      projectId: "p1",
    };
    arrangeUpdate(same);

    const result = await updateTask(
      USER,
      "t1",
      { title: "Việc", description: "", priority: "MEDIUM", dueDate: "2026-12-01", projectId: "p1", status: "TODO" },
      NOW,
    );

    expect(result.ok).toBe(true);
    expect(tx.task.updateMany).not.toHaveBeenCalled();
    expect(tx.activity.createMany).not.toHaveBeenCalled();
    expect(project.findFirst).not.toHaveBeenCalled();
  });

  it("chỉ trường khác giá trị cũ mới vào data và vào câu activity", async () => {
    arrangeUpdate({ status: "TODO", completedAt: null, title: "Việc", description: null, priority: "MEDIUM", dueDate: null, projectId: null });

    await updateTask(USER, "t1", { title: "Việc", priority: "HIGH" }, NOW);

    expect(updateData()).toEqual({ priority: "HIGH" });
    expect(tx.activity.createMany.mock.calls[0][0].data[0].meta.message).toBe("Đặt ưu tiên: Cao");
  });

  it("projectId: null khi đã không có dự án → không ghi gì", async () => {
    arrangeUpdate({ status: "TODO", completedAt: null, title: "Việc", description: null, priority: "MEDIUM", dueDate: null, projectId: null });

    await updateTask(USER, "t1", { projectId: null }, NOW);

    expect(tx.task.updateMany).not.toHaveBeenCalled();
  });

  it("chỉ gửi status như cũ, đọc lại không thấy (bị xoá giữa chừng) → not_found", async () => {
    task.findFirst.mockResolvedValueOnce({ status: "DONE", completedAt: CREATED }).mockResolvedValueOnce(null);

    expect(await updateTask(USER, "t1", { status: "DONE" }, NOW)).toEqual({ ok: false, reason: "not_found" });
    expect(tx.task.updateMany).not.toHaveBeenCalled();
  });

  it("projectId mới → spaceId theo dự án; kiểm dự án theo userId", async () => {
    arrangeUpdate();
    project.findFirst.mockResolvedValue({ spaceId: "s9", name: "Dự án" });

    await updateTask(USER, "t1", { projectId: "p2" }, NOW);

    expect(project.findFirst.mock.calls[0][0]).toEqual({ where: { id: "p2", userId: USER }, select: { spaceId: true, name: true } });
    expect(updateData()).toEqual({ projectId: "p2", spaceId: "s9" });
    expectAllWhereHaveUserId();
  });

  it("projectId: null → chỉ projectId null, không đụng spaceId", async () => {
    arrangeUpdate();

    await updateTask(USER, "t1", { projectId: null }, NOW);

    expect(project.findFirst).not.toHaveBeenCalled();
    expect(updateData()).toEqual({ projectId: null });
    expect(updateData()).not.toHaveProperty("spaceId");
  });

  it("dự án của người khác → invalid_project, không gọi updateMany", async () => {
    arrangeUpdate();
    project.findFirst.mockResolvedValue(null);

    const result = await updateTask(USER, "t1", { projectId: "p-other" }, NOW);

    expect(result).toEqual({ ok: false, reason: "invalid_project" });
    expect(tx.task.updateMany).not.toHaveBeenCalled();
  });

  it("công việc của người khác / không có → not_found, không gọi updateMany", async () => {
    task.findFirst.mockResolvedValue(null);

    const result = await updateTask(USER, "t-other", { title: "x" }, NOW);

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(tx.task.updateMany).not.toHaveBeenCalled();
    expectAllWhereHaveUserId();
  });

  it("updateMany count 0 → not_found", async () => {
    task.findFirst.mockResolvedValueOnce({ status: "TODO", completedAt: null });
    tx.task.updateMany.mockResolvedValue({ count: 0 });

    expect(await updateTask(USER, "t1", { title: "x" }, NOW)).toEqual({ ok: false, reason: "not_found" });
    expect(task.findFirst).toHaveBeenCalledTimes(1);
  });

  it("đọc lại không thấy (bị xoá giữa chừng) → not_found", async () => {
    task.findFirst.mockResolvedValueOnce({ status: "TODO", completedAt: null }).mockResolvedValueOnce(null);
    tx.task.updateMany.mockResolvedValue({ count: 1 });

    expect(await updateTask(USER, "t1", { title: "x" }, NOW)).toEqual({ ok: false, reason: "not_found" });
  });

  it("P2003 → invalid_project", async () => {
    task.findFirst.mockResolvedValueOnce({ status: "TODO", completedAt: null });
    project.findFirst.mockResolvedValue({ spaceId: "s9" });
    tx.task.updateMany.mockRejectedValue(prismaError("P2003"));

    expect(await updateTask(USER, "t1", { projectId: "p2" }, NOW)).toEqual({ ok: false, reason: "invalid_project" });
  });

  it("lỗi khác ném tiếp", async () => {
    task.findFirst.mockResolvedValueOnce({ status: "TODO", completedAt: null });
    const error = prismaError("P2025");
    tx.task.updateMany.mockRejectedValue(error);

    await expect(updateTask(USER, "t1", { title: "x" }, NOW)).rejects.toBe(error);
  });

  describe("activity", () => {
    function rowFor(message: string, type = "task_updated"): Record<string, unknown> {
      return { userId: USER, type, entityId: "t1", meta: { message }, createdAt: NOW };
    }

    it("TODO → DONE → 1 createMany [task_updated, task_done] cùng createdAt sau updateMany trong tx", async () => {
      arrangeUpdate();

      const result = await updateTask(USER, "t1", { status: "DONE" }, NOW);

      expect(db.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.activity.createMany).toHaveBeenCalledTimes(1);
      expect(activityRowsWritten()).toEqual([
        rowFor("Chuyển sang xong"),
        rowFor("Hoàn thành công việc", "task_done"),
      ]);
      expect(tx.task.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
        tx.activity.createMany.mock.invocationCallOrder[0],
      );
      expect(task.findFirst.mock.invocationCallOrder[1]).toBeGreaterThan(
        tx.activity.createMany.mock.invocationCallOrder[0],
      );
      expect(result.ok).toBe(true);
      expectAllWhereHaveUserId();
    });

    it("IN_PROGRESS → DONE kèm title → [task_updated câu chung, task_done]", async () => {
      arrangeUpdate({ status: "IN_PROGRESS", completedAt: null });

      await updateTask(USER, "t1", { status: "DONE", title: "Đã sửa" }, NOW);

      expect(activityRowsWritten()).toEqual([
        rowFor("Cập nhật công việc"),
        rowFor("Hoàn thành công việc", "task_done"),
      ]);
      expectAllWhereHaveUserId();
    });

    // Trước T040: sửa trường khác status không ghi gì. Nay mỗi PATCH có ghi DB → đúng 1 task_updated.
    it.each([
      ["title", { title: "Đã sửa" }, "Cập nhật tên công việc"],
      ["description", { description: "Mô tả mới" }, "Cập nhật mô tả"],
      ["description rỗng", { description: "" }, "Cập nhật mô tả"],
      ["priority", { priority: "HIGH" }, "Đặt ưu tiên: Cao"],
      ["dueDate", { dueDate: "2026-12-01" }, "Cập nhật hạn chót"],
      ["dueDate null", { dueDate: null }, "Cập nhật hạn chót"],
      ["projectId null", { projectId: null }, "Bỏ gắn dự án"],
      ["status TODO → IN_PROGRESS", { status: "IN_PROGRESS" }, "Chuyển sang đang tiến hành"],
    ] as const)("chỉ %s → đúng 1 dòng task_updated với câu riêng", async (_name, input, message) => {
      arrangeUpdate();

      await updateTask(USER, "t1", input, NOW);

      expect(tx.activity.createMany).toHaveBeenCalledTimes(1);
      expect(activityRowsWritten()).toEqual([rowFor(message)]);
      expect(tx.task.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
        tx.activity.createMany.mock.invocationCallOrder[0],
      );
      expectAllWhereHaveUserId();
    });

    it("chỉ projectId chuỗi → \"Chuyển đến dự án <tên>\", tên lấy từ chính truy vấn kiểm dự án (1 lần)", async () => {
      arrangeUpdate();
      project.findFirst.mockResolvedValue({ spaceId: "s9", name: "Dự án Alpha" });

      await updateTask(USER, "t1", { projectId: "p2" }, NOW);

      expect(project.findFirst).toHaveBeenCalledTimes(1);
      expect(activityRowsWritten()).toEqual([rowFor("Chuyển đến dự án Dự án Alpha")]);
      expectAllWhereHaveUserId();
    });

    it("DONE → TODO → 1 task_updated \"Chuyển sang chưa bắt đầu\", không task_done", async () => {
      arrangeUpdate({ status: "DONE", completedAt: CREATED });

      await updateTask(USER, "t1", { status: "TODO" }, NOW);

      expect(activityRowsWritten()).toEqual([rowFor("Chuyển sang chưa bắt đầu")]);
    });

    it("nhiều trường → câu chung \"Cập nhật công việc\"", async () => {
      arrangeUpdate();

      await updateTask(USER, "t1", { title: "Đã sửa", priority: "HIGH" }, NOW);

      expect(tx.task.updateMany).toHaveBeenCalledTimes(1);
      expect(activityRowsWritten()).toEqual([rowFor("Cập nhật công việc")]);
    });

    it("title + status trùng cũ → status không tính, câu \"Cập nhật tên công việc\"", async () => {
      arrangeUpdate({ status: "DONE", completedAt: CREATED });

      await updateTask(USER, "t1", { status: "DONE", title: "Đã sửa" }, NOW);

      expect(tx.task.updateMany).toHaveBeenCalledTimes(1);
      expect(activityRowsWritten()).toEqual([rowFor("Cập nhật tên công việc")]);
    });

    it("DONE → DONE (data rỗng) → không mở tx, không ghi activity", async () => {
      arrangeUpdate({ status: "DONE", completedAt: CREATED });

      await updateTask(USER, "t1", { status: "DONE" }, NOW);

      expect(db.$transaction).not.toHaveBeenCalled();
      expect(tx.activity.createMany).not.toHaveBeenCalled();
    });

    it("updateMany count 0, status vẫn như cũ → not_found, không ghi activity, không getTask", async () => {
      task.findFirst.mockResolvedValueOnce({ status: "TODO", completedAt: null }).mockResolvedValueOnce({ status: "TODO" });
      tx.task.updateMany.mockResolvedValue({ count: 0 });

      expect(await updateTask(USER, "t1", { status: "DONE" }, NOW)).toEqual({ ok: false, reason: "not_found" });
      expect(tx.activity.createMany).not.toHaveBeenCalled();
      expect(task.findFirst).toHaveBeenCalledTimes(2);
    });

    it("đổi status: updateMany có điều kiện status đã đọc (chặn hai PATCH cùng ghi task_done)", async () => {
      arrangeUpdate({ status: "IN_PROGRESS", completedAt: null });

      await updateTask(USER, "t1", { status: "DONE" }, NOW);

      expect(tx.task.updateMany.mock.calls[0][0].where).toEqual({ id: "t1", userId: USER, status: "IN_PROGRESS" });
    });

    it("không đổi status: updateMany không thêm điều kiện status", async () => {
      arrangeUpdate();

      await updateTask(USER, "t1", { title: "Đã sửa" }, NOW);

      expect(tx.task.updateMany.mock.calls[0][0].where).toEqual({ id: "t1", userId: USER });
    });

    it("status bị PATCH khác đổi giữa chừng (count 0) → đọc lại, tính lại; bên thua đã DONE nên không ghi task_done nữa", async () => {
      task.findFirst
        .mockResolvedValueOnce({ status: "TODO", completedAt: null }) // lần 1: đọc hiện trạng
        .mockResolvedValueOnce({ status: "DONE" }) // sau count 0: status đã bị đổi
        .mockResolvedValueOnce({ status: "DONE", completedAt: NOW }) // lần 2: đọc hiện trạng
        .mockResolvedValueOnce(record({ status: "DONE" })); // getTask
      tx.task.updateMany.mockResolvedValueOnce({ count: 0 });

      const result = await updateTask(USER, "t1", { status: "DONE" }, NOW);

      expect(result.ok).toBe(true);
      expect(tx.task.updateMany).toHaveBeenCalledTimes(1);
      expect(tx.activity.createMany).not.toHaveBeenCalled();
    });

    it("status bị đổi sang giá trị khác (count 0) → ghi lại với status mới đọc được", async () => {
      task.findFirst
        .mockResolvedValueOnce({ status: "TODO", completedAt: null })
        .mockResolvedValueOnce({ status: "IN_PROGRESS" })
        .mockResolvedValueOnce({ status: "IN_PROGRESS", completedAt: null })
        .mockResolvedValueOnce(record({ status: "DONE" }));
      tx.task.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });

      const result = await updateTask(USER, "t1", { status: "DONE" }, NOW);

      expect(result.ok).toBe(true);
      expect(tx.task.updateMany).toHaveBeenCalledTimes(2);
      expect(tx.task.updateMany.mock.calls[1][0].where).toEqual({ id: "t1", userId: USER, status: "IN_PROGRESS" });
      expect(tx.activity.createMany).toHaveBeenCalledTimes(1);
    });

    it("P2003 từ updateMany → invalid_project, không ghi activity", async () => {
      task.findFirst.mockResolvedValueOnce({ status: "TODO", completedAt: null });
      project.findFirst.mockResolvedValue({ spaceId: "s9", name: "Dự án" });
      tx.task.updateMany.mockRejectedValue(prismaError("P2003"));

      expect(await updateTask(USER, "t1", { projectId: "p2", status: "DONE" }, NOW)).toEqual({
        ok: false,
        reason: "invalid_project",
      });
      expect(tx.activity.createMany).not.toHaveBeenCalled();
    });

    // Mock `$transaction` không rollback thật: chỉ kiểm được lỗi ném lại từ trong callback (Prisma rollback
    // khi callback ném — đã kiểm trên DB thật ở T008) và không đọc lại công việc.
    it.each([
      ["status DONE", { status: "DONE" }],
      ["chỉ title", { title: "Đã sửa" }],
    ] as const)("activity.createMany reject (%s) → hàm ném lại đúng lỗi đó, không getTask", async (_name, input) => {
      arrangeUpdate();
      const error = prismaError("P1001");
      tx.activity.createMany.mockRejectedValue(error);

      await expect(updateTask(USER, "t1", input, NOW)).rejects.toBe(error);
      expect(task.findFirst).toHaveBeenCalledTimes(1);
    });

    it("P2003 từ activity.createMany (user bị xoá) → ném lại đúng lỗi đó, không invalid_project, không getTask", async () => {
      arrangeUpdate();
      const error = prismaError("P2003");
      tx.activity.createMany.mockRejectedValue(error);

      await expect(updateTask(USER, "t1", { status: "DONE" }, NOW)).rejects.toBe(error);
      expect(task.findFirst).toHaveBeenCalledTimes(1);
    });

    it("not_found / invalid_project trước tx → không mở $transaction, không ghi activity", async () => {
      task.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ status: "TODO", completedAt: null });
      project.findFirst.mockResolvedValue(null);

      expect(await updateTask(USER, "t-other", { title: "x" }, NOW)).toEqual({ ok: false, reason: "not_found" });
      expect(await updateTask(USER, "t1", { status: "DONE", projectId: "p-other" }, NOW)).toEqual({
        ok: false,
        reason: "invalid_project",
      });
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(tx.activity.createMany).not.toHaveBeenCalled();
    });
  });
});

describe("deleteTask", () => {
  it("deleteMany theo id + userId, true khi xoá được", async () => {
    task.deleteMany.mockResolvedValue({ count: 1 });

    expect(await deleteTask(USER, "t1")).toBe(true);
    expect(task.deleteMany.mock.calls[0][0]).toEqual({ where: { id: "t1", userId: USER } });
  });

  it("false khi công việc của người khác / không có", async () => {
    task.deleteMany.mockResolvedValue({ count: 0 });

    expect(await deleteTask(USER, "t-other")).toBe(false);
    expectAllWhereHaveUserId();
  });
});
