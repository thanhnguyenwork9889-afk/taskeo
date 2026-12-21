import { beforeEach, describe, expect, it, vi } from "vitest";
import { DOC_KIND_MIME } from "@/shared/utils/drive-files";
import { MAX_FILES_PER_TASK } from "@/modules/tasks/services/task-files";

const { db, tx } = vi.hoisted(() => ({
  db: {
    task: { findFirst: vi.fn() },
    taskFile: { findMany: vi.fn(), updateMany: vi.fn() },
    // Không có taskFile / activity ở client gốc: ghi phải đi qua `tx` trong `$transaction`.
    $transaction: vi.fn(),
  },
  tx: {
    // Không có findMany / delete: tìm phải lọc `task.userId`, xoá phải qua `deleteMany` có `task.userId`.
    taskFile: { create: vi.fn(), findFirst: vi.fn(), deleteMany: vi.fn() },
    activity: { createMany: vi.fn() },
  },
}));

vi.mock("@/core/db", () => ({ prisma: db }));

// Không được nạp module Google thật trong test (defaultDeps chỉ import động).
vi.mock("@/modules/docs/services/server/drive-target", () => ({ resolveDriveTarget: vi.fn() }));

import {
  attachTaskFile,
  detachTaskFile,
  listTaskFiles,
  MAX_NAME_SYNC_FILES,
  syncTaskFileNames,
  type TaskFilesDeps,
} from "./task-files";

const USER = "user-1";
const TASK = "task-1";
const INPUT_ID = "shortcut-id-0000000001";
const TARGET_ID = "target-file-id-00000001";
const CREATED = new Date("2026-12-02T08:00:00.000Z");
const NOW = new Date("2026-12-10T09:30:00.000Z");

const RECORD_SELECT = { driveFileId: true, name: true, mimeType: true, createdAt: true };

function prismaError(code: string): Error {
  return Object.assign(new Error(`Prisma ${code}`), { code });
}

const resolveTarget = vi.fn<TaskFilesDeps["resolveTarget"]>();
const deps: TaskFilesDeps = { resolveTarget };

function ownedTask(count: number) {
  db.task.findFirst.mockResolvedValue({ _count: { files: count } });
}

/** Các dòng activity đã ghi (gộp mọi lời gọi `tx.activity.createMany`). */
function writtenActivities() {
  return tx.activity.createMany.mock.calls.flatMap(([args]) => args.data);
}

/** Thứ tự gọi (invocationCallOrder) đầu tiên của một mock; Infinity nếu chưa gọi. */
function order(fn: { mock: { invocationCallOrder: number[] } }): number {
  return fn.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY;
}

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));
  tx.activity.createMany.mockImplementation(async ({ data }: { data: unknown[] }) => ({ count: data.length }));
});

describe("listTaskFiles", () => {
  it("lọc theo id + userId, sắp mới nhất trước, có giới hạn", async () => {
    db.task.findFirst.mockResolvedValue({ files: [] });
    await listTaskFiles(USER, TASK);
    expect(db.task.findFirst).toHaveBeenCalledWith({
      where: { id: TASK, userId: USER },
      select: {
        files: {
          select: RECORD_SELECT,
          orderBy: [{ createdAt: "desc" }, { driveFileId: "asc" }],
          take: MAX_FILES_PER_TASK,
        },
      },
    });
  });

  it("công việc không có / của người khác → null", async () => {
    db.task.findFirst.mockResolvedValue(null);
    expect(await listTaskFiles(USER, TASK)).toBeNull();
  });

  it("map và giữ thứ tự Prisma trả, bỏ mimeType lạ", async () => {
    db.task.findFirst.mockResolvedValue({
      files: [
        { driveFileId: "file-c", name: "C", mimeType: DOC_KIND_MIME.sheet, createdAt: CREATED },
        { driveFileId: "file-x", name: "X", mimeType: "application/pdf", createdAt: CREATED },
        { driveFileId: "file-a", name: "A", mimeType: DOC_KIND_MIME.doc, createdAt: CREATED },
      ],
    });
    const files = await listTaskFiles(USER, TASK);
    expect(files?.map((f) => [f.driveFileId, f.kind])).toEqual([
      ["file-c", "sheet"],
      ["file-a", "doc"],
    ]);
    expect(files?.[0]?.createdAt).toBe(CREATED.toISOString());
  });

  it("công việc không có file → []", async () => {
    db.task.findFirst.mockResolvedValue({ files: [] });
    expect(await listTaskFiles(USER, TASK)).toEqual([]);
  });
});

describe("attachTaskFile", () => {
  function resolvesOk() {
    resolveTarget.mockResolvedValue({ status: "ok", id: TARGET_ID, name: "Kế hoạch", mimeType: DOC_KIND_MIME.doc });
  }

  it("kiểm sở hữu bằng id + userId và đếm file", async () => {
    ownedTask(0);
    resolvesOk();
    tx.taskFile.create.mockResolvedValue({
      driveFileId: TARGET_ID,
      name: "Kế hoạch",
      mimeType: DOC_KIND_MIME.doc,
      createdAt: CREATED,
    });
    await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps);
    expect(db.task.findFirst).toHaveBeenCalledWith({
      where: { id: TASK, userId: USER },
      select: { _count: { select: { files: true } } },
    });
  });

  it("công việc lạ / của người khác → not_found, không gọi Google, không ghi", async () => {
    db.task.findFirst.mockResolvedValue(null);
    const result = await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps);
    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(resolveTarget).not.toHaveBeenCalled();
    expect(tx.taskFile.create).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it(`đã có ${MAX_FILES_PER_TASK} file → too_many_files, không gọi Google`, async () => {
    ownedTask(MAX_FILES_PER_TASK);
    const result = await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps);
    expect(result).toEqual({ ok: false, reason: "too_many_files" });
    expect(resolveTarget).not.toHaveBeenCalled();
    expect(tx.taskFile.create).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it(`${MAX_FILES_PER_TASK - 1} file → vẫn gắn được`, async () => {
    ownedTask(MAX_FILES_PER_TASK - 1);
    resolvesOk();
    tx.taskFile.create.mockResolvedValue({
      driveFileId: TARGET_ID,
      name: "Kế hoạch",
      mimeType: DOC_KIND_MIME.doc,
      createdAt: CREATED,
    });
    const result = await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps);
    expect(result.ok).toBe(true);
  });

  it("lối tắt → lưu id file đích, tên + mime từ Drive; trả TaskFileItem", async () => {
    ownedTask(3);
    resolvesOk();
    tx.taskFile.create.mockResolvedValue({
      driveFileId: TARGET_ID,
      name: "Kế hoạch",
      mimeType: DOC_KIND_MIME.doc,
      createdAt: CREATED,
    });
    const result = await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps);

    expect(resolveTarget).toHaveBeenCalledWith(USER, INPUT_ID);
    expect(tx.taskFile.create).toHaveBeenCalledWith({
      data: { taskId: TASK, driveFileId: TARGET_ID, name: "Kế hoạch", mimeType: DOC_KIND_MIME.doc },
      select: RECORD_SELECT,
    });
    expect(result).toEqual({
      ok: true,
      file: {
        driveFileId: TARGET_ID,
        name: "Kế hoạch",
        kind: "doc",
        url: `https://docs.google.com/document/d/${TARGET_ID}/edit`,
        createdAt: CREATED.toISOString(),
      },
    });
  });

  it.each([
    ["not_connected", "drive_not_connected"],
    ["invalid_target", "invalid_target"],
    ["error", "drive_error"],
  ] as const)("resolve %s → %s, không ghi", async (status, reason) => {
    ownedTask(0);
    resolveTarget.mockResolvedValue({ status });
    const result = await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps);
    expect(result).toEqual({ ok: false, reason });
    expect(tx.taskFile.create).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("resolve ok nhưng mime lạ → invalid_target, không ghi", async () => {
    ownedTask(0);
    resolveTarget.mockResolvedValue({ status: "ok", id: TARGET_ID, name: "PDF", mimeType: "application/pdf" });
    const result = await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps);
    expect(result).toEqual({ ok: false, reason: "invalid_target" });
    expect(tx.taskFile.create).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("P2002 → already_attached", async () => {
    ownedTask(1);
    resolvesOk();
    tx.taskFile.create.mockRejectedValue(prismaError("P2002"));
    expect(await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps)).toEqual({
      ok: false,
      reason: "already_attached",
    });
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("P2003 (công việc bị xoá giữa chừng) → not_found", async () => {
    ownedTask(1);
    resolvesOk();
    tx.taskFile.create.mockRejectedValue(prismaError("P2003"));
    expect(await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("lỗi khác khi ghi → ném tiếp", async () => {
    ownedTask(1);
    resolvesOk();
    const boom = prismaError("P1001");
    tx.taskFile.create.mockRejectedValue(boom);
    await expect(attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps)).rejects.toBe(boom);
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("thành công → create rồi createMany 1 dòng task_updated \"Liên kết <tên Drive>\" trong cùng transaction", async () => {
    ownedTask(0);
    // Tên lấy từ Drive (khác id client gửi); có dấu và emoji, giữ nguyên.
    resolveTarget.mockResolvedValue({ status: "ok", id: TARGET_ID, name: "Báo cáo 📊", mimeType: DOC_KIND_MIME.sheet });
    tx.taskFile.create.mockResolvedValue({
      driveFileId: TARGET_ID,
      name: "Báo cáo 📊",
      mimeType: DOC_KIND_MIME.sheet,
      createdAt: CREATED,
    });
    const result = await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps, NOW);

    expect(result.ok).toBe(true);
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.activity.createMany).toHaveBeenCalledTimes(1);
    expect(writtenActivities()).toEqual([
      { userId: USER, type: "task_updated", entityId: TASK, meta: { message: "Liên kết Báo cáo 📊" }, createdAt: NOW },
    ]);
    expect(order(tx.taskFile.create)).toBeLessThan(order(tx.activity.createMany));
  });

  it("createMany reject → ném lại, không trả kết quả", async () => {
    ownedTask(0);
    resolvesOk();
    tx.taskFile.create.mockResolvedValue({
      driveFileId: TARGET_ID,
      name: "Kế hoạch",
      mimeType: DOC_KIND_MIME.doc,
      createdAt: CREATED,
    });
    const boom = prismaError("P1001");
    tx.activity.createMany.mockRejectedValue(boom);
    await expect(attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps)).rejects.toBe(boom);
  });

  it.each(["P2003", "P2002"])("createMany reject %s (P2003: user bị xoá) → ném lại, không ánh xạ thành not_found / already_attached", async (code) => {
    ownedTask(0);
    resolvesOk();
    tx.taskFile.create.mockResolvedValue({
      driveFileId: TARGET_ID,
      name: "Kế hoạch",
      mimeType: DOC_KIND_MIME.doc,
      createdAt: CREATED,
    });
    const boom = prismaError(code);
    tx.activity.createMany.mockRejectedValue(boom);
    await expect(attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps)).rejects.toBe(boom);
  });
});

describe("detachTaskFile", () => {
  const WHERE = { taskId: TASK, driveFileId: TARGET_ID, task: { userId: USER } };

  it("tìm thấy → đọc tên, deleteMany qua task.userId, ghi 1 dòng \"Bỏ liên kết <tên>\", true", async () => {
    tx.taskFile.findFirst.mockResolvedValue({ name: "Kế hoạch Q4" });
    tx.taskFile.deleteMany.mockResolvedValue({ count: 1 });
    expect(await detachTaskFile(USER, TASK, TARGET_ID, NOW)).toBe(true);

    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.taskFile.findFirst).toHaveBeenCalledWith({ where: WHERE, select: { name: true } });
    expect(tx.taskFile.deleteMany).toHaveBeenCalledWith({ where: WHERE });
    expect(writtenActivities()).toEqual([
      { userId: USER, type: "task_updated", entityId: TASK, meta: { message: "Bỏ liên kết Kế hoạch Q4" }, createdAt: NOW },
    ]);
    expect(order(tx.taskFile.findFirst)).toBeLessThan(order(tx.taskFile.deleteMany));
    expect(order(tx.taskFile.deleteMany)).toBeLessThan(order(tx.activity.createMany));
  });

  it("không tìm thấy (chưa gắn / công việc lạ / của người khác) → false, không xoá, không ghi", async () => {
    tx.taskFile.findFirst.mockResolvedValue(null);
    expect(await detachTaskFile(USER, TASK, TARGET_ID)).toBe(false);
    expect(tx.taskFile.deleteMany).not.toHaveBeenCalled();
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("deleteMany count 0 (thua đua) → false, không ghi", async () => {
    tx.taskFile.findFirst.mockResolvedValue({ name: "Kế hoạch" });
    tx.taskFile.deleteMany.mockResolvedValue({ count: 0 });
    expect(await detachTaskFile(USER, TASK, TARGET_ID)).toBe(false);
    expect(tx.activity.createMany).not.toHaveBeenCalled();
  });

  it("createMany reject → ném lại", async () => {
    tx.taskFile.findFirst.mockResolvedValue({ name: "Kế hoạch" });
    tx.taskFile.deleteMany.mockResolvedValue({ count: 1 });
    const boom = prismaError("P2003");
    tx.activity.createMany.mockRejectedValue(boom);
    await expect(detachTaskFile(USER, TASK, TARGET_ID)).rejects.toBe(boom);
  });
});

describe("syncTaskFileNames (T082)", () => {
  beforeEach(() => {
    db.taskFile.findMany.mockReset();
    db.taskFile.updateMany.mockReset();
    db.$transaction.mockReset();
    db.$transaction.mockImplementation(async (operations: Promise<unknown>[]) => Promise.all(operations));
    db.taskFile.updateMany.mockResolvedValue({ count: 1 });
  });

  it("đọc theo id + task.userId, chỉ ghi dòng có tên khác, mỗi file một updateMany có điều kiện tên", async () => {
    db.taskFile.findMany.mockResolvedValue([
      { driveFileId: "file-a", name: "Tên cũ" },
      { driveFileId: "file-a", name: "Tên cũ" },
      { driveFileId: "file-b", name: "Giữ nguyên" },
    ]);

    const changed = await syncTaskFileNames(USER, [
      { id: "file-a", name: "Tên mới" },
      { id: "file-b", name: "Giữ nguyên" },
      { id: "file-lạ", name: "Không có dòng nào" },
    ]);

    expect(db.taskFile.findMany).toHaveBeenCalledExactlyOnceWith({
      where: { driveFileId: { in: ["file-a", "file-b", "file-lạ"] }, task: { userId: USER } },
      select: { driveFileId: true, name: true },
    });
    expect(db.taskFile.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { driveFileId: "file-a", task: { userId: USER }, name: { not: "Tên mới" } },
      data: { name: "Tên mới" },
    });
    expect(changed).toBe(1);
  });

  it("không có gì đổi → không mở transaction, không ghi", async () => {
    db.taskFile.findMany.mockResolvedValue([{ driveFileId: "file-a", name: "Y hệt" }]);
    expect(await syncTaskFileNames(USER, [{ id: "file-a", name: "Y hệt" }])).toBe(0);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.taskFile.updateMany).not.toHaveBeenCalled();
  });

  it("danh sách rỗng, tên rỗng / chỉ khoảng trắng → không đụng DB; id lặp lấy tên đầu tiên", async () => {
    expect(await syncTaskFileNames(USER, [])).toBe(0);
    expect(await syncTaskFileNames(USER, [{ id: "file-a", name: "   " }])).toBe(0);
    expect(db.taskFile.findMany).not.toHaveBeenCalled();

    db.taskFile.findMany.mockResolvedValue([{ driveFileId: "file-a", name: "Cũ" }]);
    await syncTaskFileNames(USER, [
      { id: "file-a", name: "Đầu tiên" },
      { id: "file-a", name: "Thứ hai" },
    ]);
    expect(db.taskFile.updateMany.mock.calls[0][0].data).toEqual({ name: "Đầu tiên" });
  });

  it("chỉ xét tối đa MAX_NAME_SYNC_FILES file", async () => {
    db.taskFile.findMany.mockResolvedValue([]);
    const many = Array.from({ length: MAX_NAME_SYNC_FILES + 20 }, (_, index) => ({ id: `file-${index}`, name: `Tên ${index}` }));
    await syncTaskFileNames(USER, many);
    expect(db.taskFile.findMany.mock.calls[0][0].where.driveFileId.in).toHaveLength(MAX_NAME_SYNC_FILES);
  });

  it("lỗi DB được ném lại (route bắt và chỉ ghi log)", async () => {
    const error = prismaError("P1001");
    db.taskFile.findMany.mockRejectedValue(error);
    await expect(syncTaskFileNames(USER, [{ id: "file-a", name: "Tên" }])).rejects.toBe(error);
  });
});
