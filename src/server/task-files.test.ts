import { beforeEach, describe, expect, it, vi } from "vitest";
import { DOC_KIND_MIME } from "@/domain/drive-files";
import { MAX_FILES_PER_TASK } from "@/domain/task-files";

const db = vi.hoisted(() => ({
  task: { findFirst: vi.fn() },
  // Không có findMany / findFirst / delete: đọc phải đi qua `task`, xoá phải qua `deleteMany` có `task.userId`.
  taskFile: { create: vi.fn(), deleteMany: vi.fn() },
}));

vi.mock("@/server/db", () => ({ prisma: db }));

// Không được nạp module Google thật trong test (defaultDeps chỉ import động).
vi.mock("@/server/google/drive-target", () => ({ resolveDriveTarget: vi.fn() }));

import { attachTaskFile, detachTaskFile, listTaskFiles, type TaskFilesDeps } from "./task-files";

const USER = "user-1";
const TASK = "task-1";
const INPUT_ID = "shortcut-id-0000000001";
const TARGET_ID = "target-file-id-00000001";
const CREATED = new Date("2026-12-02T08:00:00.000Z");

const RECORD_SELECT = { driveFileId: true, name: true, mimeType: true, createdAt: true };

function prismaError(code: string): Error {
  return Object.assign(new Error(`Prisma ${code}`), { code });
}

const resolveTarget = vi.fn<TaskFilesDeps["resolveTarget"]>();
const deps: TaskFilesDeps = { resolveTarget };

function ownedTask(count: number) {
  db.task.findFirst.mockResolvedValue({ _count: { files: count } });
}

beforeEach(() => {
  vi.resetAllMocks();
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
    db.taskFile.create.mockResolvedValue({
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
    expect(db.taskFile.create).not.toHaveBeenCalled();
  });

  it(`đã có ${MAX_FILES_PER_TASK} file → too_many_files, không gọi Google`, async () => {
    ownedTask(MAX_FILES_PER_TASK);
    const result = await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps);
    expect(result).toEqual({ ok: false, reason: "too_many_files" });
    expect(resolveTarget).not.toHaveBeenCalled();
    expect(db.taskFile.create).not.toHaveBeenCalled();
  });

  it(`${MAX_FILES_PER_TASK - 1} file → vẫn gắn được`, async () => {
    ownedTask(MAX_FILES_PER_TASK - 1);
    resolvesOk();
    db.taskFile.create.mockResolvedValue({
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
    db.taskFile.create.mockResolvedValue({
      driveFileId: TARGET_ID,
      name: "Kế hoạch",
      mimeType: DOC_KIND_MIME.doc,
      createdAt: CREATED,
    });
    const result = await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps);

    expect(resolveTarget).toHaveBeenCalledWith(USER, INPUT_ID);
    expect(db.taskFile.create).toHaveBeenCalledWith({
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
    expect(db.taskFile.create).not.toHaveBeenCalled();
  });

  it("resolve ok nhưng mime lạ → invalid_target, không ghi", async () => {
    ownedTask(0);
    resolveTarget.mockResolvedValue({ status: "ok", id: TARGET_ID, name: "PDF", mimeType: "application/pdf" });
    const result = await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps);
    expect(result).toEqual({ ok: false, reason: "invalid_target" });
    expect(db.taskFile.create).not.toHaveBeenCalled();
  });

  it("P2002 → already_attached", async () => {
    ownedTask(1);
    resolvesOk();
    db.taskFile.create.mockRejectedValue(prismaError("P2002"));
    expect(await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps)).toEqual({
      ok: false,
      reason: "already_attached",
    });
  });

  it("P2003 (công việc bị xoá giữa chừng) → not_found", async () => {
    ownedTask(1);
    resolvesOk();
    db.taskFile.create.mockRejectedValue(prismaError("P2003"));
    expect(await attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps)).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("lỗi khác khi ghi → ném tiếp", async () => {
    ownedTask(1);
    resolvesOk();
    const boom = prismaError("P1001");
    db.taskFile.create.mockRejectedValue(boom);
    await expect(attachTaskFile(USER, TASK, { driveFileId: INPUT_ID }, deps)).rejects.toBe(boom);
  });
});

describe("detachTaskFile", () => {
  it("xoá qua task.userId, có dòng → true", async () => {
    db.taskFile.deleteMany.mockResolvedValue({ count: 1 });
    expect(await detachTaskFile(USER, TASK, TARGET_ID)).toBe(true);
    expect(db.taskFile.deleteMany).toHaveBeenCalledWith({
      where: { taskId: TASK, driveFileId: TARGET_ID, task: { userId: USER } },
    });
  });

  it("count 0 (chưa gắn / công việc lạ) → false", async () => {
    db.taskFile.deleteMany.mockResolvedValue({ count: 0 });
    expect(await detachTaskFile(USER, TASK, TARGET_ID)).toBe(false);
  });
});
