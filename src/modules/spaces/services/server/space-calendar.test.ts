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

describe("deleteSpaceWithCalendarEvents", () => {
  it("đọc sự kiện TRƯỚC khi xoá không gian (cascade xoá mất cột calendarEventId)", async () => {
    mocks.findMany.mockResolvedValue([{ id: "t1", calendarEventId: "e1" }]);

    await deleteSpaceWithCalendarEvents(USER, "s1");

    expect(mocks.findMany.mock.calls[0][0].where).toEqual({ userId: USER, spaceId: "s1", calendarEventId: { not: null } });
    expect(mocks.findMany.mock.invocationCallOrder[0]).toBeLessThan(mocks.deleteSpace.mock.invocationCallOrder[0]);
  });

  it("không gian không thuộc user → false, không xoá sự kiện", async () => {
    mocks.findMany.mockResolvedValue([{ id: "t1", calendarEventId: "e1" }]);
    mocks.deleteSpace.mockResolvedValue(false);

    expect(await deleteSpaceWithCalendarEvents(USER, "s-other")).toBe(false);
    expect(mocks.keepAliveAfterResponse).not.toHaveBeenCalled();
    expect(mocks.deleteEventsInChunks).not.toHaveBeenCalled();
  });

  it("không có công việc nào gắn lịch → true, không đăng ký việc nền", async () => {
    mocks.findMany.mockResolvedValue([]);

    expect(await deleteSpaceWithCalendarEvents(USER, "s1")).toBe(true);
    expect(mocks.keepAliveAfterResponse).not.toHaveBeenCalled();
  });

  it("xoá sự kiện ở việc nền: trả true ngay cả khi việc nền còn treo", async () => {
    mocks.findMany.mockResolvedValue([{ id: "t1", calendarEventId: "e1" }]);
    mocks.keepAliveAfterResponse.mockImplementation(() => new Promise<void>(() => undefined));

    expect(await deleteSpaceWithCalendarEvents(USER, "s1")).toBe(true);
    expect(mocks.keepAliveAfterResponse).toHaveBeenCalledTimes(1);
    expect(mocks.deleteEventsInChunks).not.toHaveBeenCalled();
  });

  it("việc nền xoá đúng các id sự kiện (bỏ null), với deps truyền vào", async () => {
    mocks.findMany.mockResolvedValue([
      { id: "t1", calendarEventId: "e1" },
      { id: "t2", calendarEventId: null },
      { id: "t3", calendarEventId: "e3" },
    ]);
    const deps = { marker: "custom" } as never;

    await deleteSpaceWithCalendarEvents(USER, "s1", deps);

    expect(mocks.deleteEventsInChunks).toHaveBeenCalledExactlyOnceWith(USER, ["e1", "e3"], deps);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("còn sự kiện chưa xoá được → một dòng cảnh báo chỉ có số lượng, không có id sự kiện", async () => {
    mocks.findMany.mockResolvedValue([{ id: "t1", calendarEventId: "secret-event" }]);
    mocks.deleteEventsInChunks.mockResolvedValue({ failed: 1, skipped: 2 });

    await deleteSpaceWithCalendarEvents(USER, "s1");

    expect(console.warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(vi.mocked(console.warn).mock.calls);
    expect(logged).toContain('"failed":1');
    expect(logged).toContain('"skipped":2');
    expect(logged).not.toContain("secret-event");
  });
});
