import { beforeEach, describe, expect, it, vi } from "vitest";

// T126: xoá không gian trả lời ngay; việc gỡ thư mục Drive và xoá sự kiện lịch chạy nền, song song nhau.

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  deleteSpace: vi.fn(),
  deleteEventsInChunks: vi.fn(),
  keepAliveAfterResponse: vi.fn(),
}));

vi.mock("@/core/db", () => ({ prisma: { task: { findMany: mocks.findMany } } }));
vi.mock("@/core/google/after-response", () => ({ keepAliveAfterResponse: mocks.keepAliveAfterResponse }));
vi.mock("./spaces", () => ({ deleteSpace: mocks.deleteSpace }));
vi.mock("@/modules/tasks/server", () => ({
  defaultDeps: { marker: "default" },
  deleteEventsInChunks: mocks.deleteEventsInChunks,
  LOG_PREFIX: "[task-calendar]",
  MAX_TASKS_PER_USER: 5000,
}));

import { deleteSpaceWithCalendarEvents } from "./space-calendar";

const USER = "user-1";

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  mocks.deleteSpace.mockResolvedValue(true);
  mocks.deleteEventsInChunks.mockResolvedValue({ failed: 0, skipped: 0 });
  mocks.keepAliveAfterResponse.mockImplementation(async (task: () => Promise<void>) => task());
});

// Phần logic xoá theo lô / ngân sách được test ở `task-calendar.test.ts` (việc nền chạy ngay). Ở đây chỉ kiểm
// phần của T126: việc xoá sự kiện là việc nền, không chặn kết quả.
describe("deleteSpaceWithCalendarEvents · việc nền (T126)", () => {
  it("xoá sự kiện ở việc nền: trả true ngay cả khi việc nền còn treo", async () => {
    mocks.findMany.mockResolvedValue([{ id: "t1", calendarEventId: "e1" }]);
    mocks.keepAliveAfterResponse.mockImplementation(() => new Promise<void>(() => undefined));

    expect(await deleteSpaceWithCalendarEvents(USER, "s1")).toBe(true);
    expect(mocks.keepAliveAfterResponse).toHaveBeenCalledTimes(1);
    expect(mocks.deleteEventsInChunks).not.toHaveBeenCalled();
  });

  it("không gian không thuộc user → false, không đăng ký việc nền", async () => {
    mocks.findMany.mockResolvedValue([{ id: "t1", calendarEventId: "e1" }]);
    mocks.deleteSpace.mockResolvedValue(false);

    expect(await deleteSpaceWithCalendarEvents(USER, "s-other")).toBe(false);
    expect(mocks.keepAliveAfterResponse).not.toHaveBeenCalled();
  });

  it("không có công việc nào gắn lịch → true, không đăng ký việc nền", async () => {
    mocks.findMany.mockResolvedValue([]);

    expect(await deleteSpaceWithCalendarEvents(USER, "s1")).toBe(true);
    expect(mocks.keepAliveAfterResponse).not.toHaveBeenCalled();
  });

  it("việc nền bỏ id sự kiện null và truyền deps; không log khi xoá hết", async () => {
    mocks.findMany.mockResolvedValue([
      { id: "t1", calendarEventId: "e1" },
      { id: "t2", calendarEventId: null },
    ]);
    const deps = { marker: "custom" } as never;

    await deleteSpaceWithCalendarEvents(USER, "s1", deps);

    expect(mocks.deleteEventsInChunks).toHaveBeenCalledExactlyOnceWith(USER, ["e1"], deps);
    expect(console.warn).not.toHaveBeenCalled();
  });
});
