import { describe, expect, it } from "vitest";
import type { Activity, Task } from "@/shared/types";
import {
  COMPLETION_HISTORY_DAYS,
  completionsByDay,
  completionsByDayFromDoneIds,
  completionWindowStart,
} from "../../../services/activity/stats";

// Ghim bất biến mà thẻ "Đã xong 7 ngày qua" dựa vào: `completionWindowStart` phải trả đúng ngày đầu cửa sổ mà
// `completionsByDay` vẽ.

const TODAY = "2026-12-01";

describe("cửa sổ của completionsByDay", () => {
  it("completionWindowStart trả đúng ngày đầu cửa sổ, cửa sổ gồm cả hôm nay", () => {
    const history = completionsByDay([], [], TODAY, COMPLETION_HISTORY_DAYS);
    expect(history).toHaveLength(COMPLETION_HISTORY_DAYS);
    expect(history[0].date).toBe(completionWindowStart(TODAY));
    expect(history[history.length - 1].date).toBe(TODAY);
  });

  it("ngày đầu cửa sổ 7 ngày tính từ 2026-12-01 là 2026-11-25", () => {
    expect(completionWindowStart(TODAY)).toBe("2026-11-25");
    expect(COMPLETION_HISTORY_DAYS).toBe(7);
  });

  it("đổi số ngày thì cửa sổ và ngày đầu đi cùng nhau", () => {
    const history = completionsByDay([], [], TODAY, 14);
    expect(history).toHaveLength(14);
    expect(history[0].date).toBe(completionWindowStart(TODAY, 14));
    expect(completionWindowStart(TODAY, 14)).toBe("2026-11-18");
  });
});

function done(id: string, createdAt: string, entityId: string | null = id): Activity {
  return { id: `a-${id}-${createdAt}`, type: "task_done", entityId, message: "Hoàn thành", createdAt };
}

describe("completionsByDayFromDoneIds", () => {
  const activities = [
    done("t1", "2026-12-01T09:00:00"),
    done("t2", "2026-12-01T10:00:00"),
    done("t1", "2026-12-01T11:00:00"),
    done("t3", "2026-11-30T09:00:00"),
    done("legacy", "2026-11-29T09:00:00", null),
  ];

  it("chỉ tính việc còn nằm trong tập DONE, mỗi việc một lần mỗi ngày, bản ghi không gắn việc vẫn tính", () => {
    const history = completionsByDayFromDoneIds(activities, new Set(["t1", "t2"]), TODAY);
    expect(history.find((d) => d.date === TODAY)?.count).toBe(2);
    expect(history.find((d) => d.date === "2026-11-30")?.count).toBe(0);
    expect(history.find((d) => d.date === "2026-11-29")?.count).toBe(1);
  });

  it("cho cùng kết quả với completionsByDay khi tập DONE lấy từ cùng danh sách công việc", () => {
    const tasks = ["t1", "t2", "t3"].map((id) => ({ id, status: id === "t3" ? "TODO" : "DONE" }) as Task);
    const doneIds = new Set(tasks.filter((t) => t.status === "DONE").map((t) => t.id));
    expect(completionsByDayFromDoneIds(activities, doneIds, TODAY)).toEqual(completionsByDay(activities, tasks, TODAY));
  });

  it("tập rỗng và không có hoạt động → mọi ngày 0", () => {
    const history = completionsByDayFromDoneIds([], new Set(), TODAY);
    expect(history).toHaveLength(COMPLETION_HISTORY_DAYS);
    expect(history.every((d) => d.count === 0)).toBe(true);
  });
});
