import { describe, expect, it } from "vitest";
import type { Task } from "@/shared/types";
import { navCounts } from "../../services/nav-counts";

const TODAY = "2026-12-29";

const task = (status: Task["status"], dueDate: string | null) => ({ status, dueDate });

describe("navCounts", () => {
  it("không có công việc → không hiện số nào", () => {
    expect(navCounts([], TODAY)).toEqual({});
  });

  it("Hôm nay đếm việc chưa xong tới hạn hoặc quá hạn; Công việc đếm mọi việc chưa xong", () => {
    const tasks = [
      task("TODO", "2026-12-28"),
      task("IN_PROGRESS", TODAY),
      task("PAUSED", "2026-12-30"),
      task("TODO", null),
      task("DONE", TODAY),
    ];
    const before = structuredClone(tasks);

    expect(navCounts(tasks, TODAY)).toEqual({ "/": 2, "/tasks": 4 });
    expect(tasks).toEqual(before);
  });

  it("chỉ còn việc chưa đến hạn → Hôm nay không có số", () => {
    expect(navCounts([task("TODO", null)], TODAY)).toEqual({ "/tasks": 1 });
  });
});
