import { describe, expect, it } from "vitest";
import type { Activity, Task } from "@/shared/types/types";
import {
  COMPLETION_HISTORY_DAYS,
  completionsByDay,
  completionsByDayFromDoneIds,
  completionWindowStart,
  summarizeTasks,
  summaryFromCounts,
} from "./stats";

// Ghim bất biến mà thẻ "Hoạt động của tôi" dựa vào: `completionWindowStart` phải trả đúng ngày đầu
// cửa sổ mà `completionsByDay` vẽ. Thẻ dùng chính hàm này để biết trần hoạt động có cắt mất đầu
// cửa sổ hay không, nên hai bên lệch nhau là cảnh báo sai mà không có gì báo.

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

describe("completionsByDayFromDoneIds (T088)", () => {
  const activities = [
    done("t1", "2026-12-01T09:00:00"),
    done("t2", "2026-12-01T10:00:00"),
    done("t1", "2026-12-01T11:00:00"), // cùng việc, cùng ngày: chỉ tính một lần
    done("t3", "2026-11-30T09:00:00"), // đã mở lại (không còn DONE): bỏ
    done("legacy", "2026-11-29T09:00:00", null), // không gắn việc: tính nguyên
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

describe("summaryFromCounts (T088)", () => {
  it("thêm phần trăm làm tròn, giữ nguyên các số đếm và không mang trường lạ", () => {
    const summary = summaryFromCounts({ total: 3, done: 1, todo: 1, inProgress: 1, overdue: 1, recentDoneTaskIds: ["x"] } as never);
    expect(summary).toEqual({ total: 3, done: 1, todo: 1, inProgress: 1, overdue: 1, percent: 33 });
  });

  it("không có công việc → 0%, không chia cho 0", () => {
    expect(summaryFromCounts({ total: 0, done: 0, todo: 0, inProgress: 0, overdue: 0 }).percent).toBe(0);
  });

  it("khớp summarizeTasks trên cùng dữ liệu", () => {
    const tasks = [
      { status: "DONE", dueDate: "2026-11-01" },
      { status: "TODO", dueDate: "2026-11-30" },
      { status: "IN_PROGRESS", dueDate: null },
    ] as Task[];
    expect(summarizeTasks(tasks, TODAY)).toEqual(
      summaryFromCounts({ total: 3, done: 1, todo: 1, inProgress: 1, overdue: 1 }),
    );
  });
});

