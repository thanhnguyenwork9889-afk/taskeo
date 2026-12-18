// T066 R1: DB chậm không được ăn vào hạn tổng của bước dọn Google. Route và service thật; chỉ giả
// phiên, DB (chậm) và lời gọi Google (treo, để đo nó được chờ bao lâu).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runWithDeadline } from "@/core/google/deadline";
// Nạp sẵn các module mà route import động, để đồng hồ giả không chạy trước khi chúng nạp xong.
import "@/modules/projects/server";
import "@/modules/spaces/server";
import "@/modules/tasks/server";

/** Thời gian mỗi lệnh DB được làm chậm: dài hơn mọi hạn route ngắn (5–10 s). */
const DB_DELAY_MS = 16_000;

const mocks = vi.hoisted(() => ({
  db: {
    task: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    space: { findFirst: vi.fn(), updateMany: vi.fn(), delete: vi.fn() },
    project: { findFirst: vi.fn(), updateMany: vi.fn() },
    activity: { createMany: vi.fn() },
    $transaction: vi.fn(),
  },
  google: vi.fn<(op: string, stepMs: number) => Promise<void>>(),
}));

vi.mock("next/server", () => ({ connection: async () => undefined, after: () => undefined }));
vi.mock("@/core/auth/session", () => ({ getApiUserId: async () => ({ ok: true, userId: "user_1" }) }));
vi.mock("@/core/db", () => ({ prisma: mocks.db }));
vi.mock("@/modules/tasks/services/server/calendar-task-events", () => ({
  defaultDeps: {},
  deleteTaskCalendarEvent: async (_u: string, _e: string, deps: { totalTimeoutMs?: number }) => {
    await mocks.google("delete-event", deps.totalTimeoutMs ?? 10_000);
    return { kind: "ok" };
  },
  patchTaskCalendarEvent: async () => ({ kind: "ok" }),
  upsertTaskCalendarEvent: async () => ({ kind: "ok", eventId: "e" }),
}));
vi.mock("@/core/google/drive-folder-lifecycle", () => ({
  detachDriveFolder: async () => mocks.google("detach-folder", 10_000),
  renameDriveFolder: async () => mocks.google("rename-folder", 10_000),
}));

import { PATCH as patchProject } from "./projects/[id]/route";
import { DELETE as deleteSpace, PATCH as patchSpace } from "./spaces/[id]/route";
import { DELETE as deleteTask, PATCH as patchTask } from "./tasks/[id]/route";

const context = { params: Promise.resolve({ id: "id_1" }) };

function request(method: string, body?: unknown): Request {
  return new Request("http://localhost/api", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function slow<T>(value: T, ms: number = DB_DELAY_MS): () => Promise<T> {
  return () => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
}

const space = { id: "id_1", name: "Mới", description: null, color: "#000000", icon: "book", driveFolderId: "f1" };
const taskRecord = {
  id: "id_1",
  spaceId: null,
  projectId: null,
  title: "A",
  description: null,
  status: "TODO",
  priority: "MEDIUM",
  dueDate: null,
  completedAt: null,
  calendarEventId: "event1",
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  updatedAt: new Date("2026-12-01T00:00:00.000Z"),
  files: [],
};

/** Thời gian (ms) mỗi lời gọi Google được chờ trước khi bị cắt. */
let waited: Array<[string, number]>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  waited = [];
  mocks.google.mockImplementation(async (op, stepMs) => {
    const startedAt = performance.now();
    await runWithDeadline(() => new Promise<never>(() => undefined), stepMs, "quá hạn");
    waited.push([op, performance.now() - startedAt]);
  });
});

afterEach(() => {
  vi.useRealTimers();
});

async function finish(pending: Promise<Response>): Promise<Response> {
  await vi.advanceTimersByTimeAsync(120_000);
  return pending;
}

describe("DB chậm không cắt bước dọn Google", () => {
  it("DELETE /api/tasks/[id]: xoá sự kiện vẫn được đủ 4 s", async () => {
    mocks.db.task.findFirst.mockImplementation(slow({ calendarEventId: "event1" }));
    mocks.db.task.deleteMany.mockImplementation(slow({ count: 1 }));

    const response = await finish(deleteTask(request("DELETE"), context));

    expect(response.status).toBe(204);
    expect(waited).toEqual([["delete-event", 4_000]]);
  });

  it("DELETE /api/spaces/[id]: gỡ thư mục được đủ 10 s, xoá sự kiện đủ 4 s", async () => {
    mocks.db.task.findMany.mockImplementation(slow([{ id: "t1", calendarEventId: "event1" }]));
    mocks.db.space.delete.mockImplementation(slow({ name: "S", driveFolderId: "f1" }));

    const response = await finish(deleteSpace(request("DELETE"), context));

    expect(response.status).toBe(204);
    expect(waited).toEqual([
      ["detach-folder", 10_000],
      ["delete-event", 4_000],
    ]);
  });

  it("PATCH /api/spaces/[id]: đổi tên thư mục vẫn được đủ 10 s", async () => {
    mocks.db.space.findFirst.mockImplementation(slow({ ...space }));
    mocks.db.space.findFirst.mockImplementationOnce(slow({ name: "Cũ" }));
    mocks.db.space.updateMany.mockImplementation(slow({ count: 1 }));

    const response = await finish(patchSpace(request("PATCH", { name: "Mới" }), context));

    expect(response.status).toBe(200);
    expect(waited).toEqual([["rename-folder", 10_000]]);
  });

  it("PATCH /api/projects/[id]: đổi tên thư mục vẫn được đủ 10 s", async () => {
    const project = { ...space, spaceId: "s1", status: "ACTIVE", dueDate: null };
    mocks.db.project.findFirst.mockImplementation(slow(null));
    mocks.db.project.findFirst.mockImplementationOnce(slow({ spaceId: "s1", name: "Cũ" }));
    mocks.db.project.findFirst.mockImplementationOnce(slow(null));
    mocks.db.project.findFirst.mockImplementationOnce(slow(project));
    mocks.db.project.updateMany.mockImplementation(slow({ count: 1 }));

    const response = await finish(patchProject(request("PATCH", { name: "Mới" }), context));

    expect(response.status).toBe(200);
    expect(waited).toEqual([["rename-folder", 10_000]]);
  });

  it("PATCH /api/tasks/[id] bỏ hạn chót: DB đọc chậm, xoá sự kiện vẫn được đủ 4 s", async () => {
    mocks.db.task.findFirst.mockImplementation(slow(taskRecord, 3_000));
    mocks.db.task.updateMany.mockImplementation(slow({ count: 1 }, 3_000));
    mocks.db.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(mocks.db));

    const response = await finish(patchTask(request("PATCH", { dueDate: null }), context));

    expect(response.status).toBe(200);
    expect(waited).toEqual([["delete-event", 4_000]]);
  });
});
