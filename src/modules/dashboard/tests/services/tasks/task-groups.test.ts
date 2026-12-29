import { describe, expect, it } from "vitest";
import type { Task } from "@/shared/types";
import { groupTasks, lateDays } from "../../../services/tasks/task-groups";

const TODAY = "2026-12-29";

function task(id: string, dueDate: string | null, extra: Partial<Task> = {}): Task {
  return {
    id,
    spaceId: null,
    projectId: null,
    title: id,
    description: "",
    status: "TODO",
    priority: "MEDIUM",
    dueDate,
    completedAt: null,
    addToCalendar: false,
    linkedFileIds: [],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...extra,
  };
}

const ids = (tasks: Task[]) => tasks.map((t) => t.id);
const done = (day: number) => ({ status: "DONE" as const, completedAt: new Date(2026, 11, day, 12).toISOString() });

describe("groupTasks", () => {
  it("chia Quá hạn / Hôm nay / Sắp tới / chưa có hạn, mỗi nhóm xếp theo hạn", () => {
    const groups = groupTasks(
      [task("xa", "2027-01-05"), task("không-hạn", null), task("trễ", "2026-12-28"), task("nay", TODAY), task("mai", "2026-12-30")],
      TODAY,
    );
    expect(ids(groups.overdue)).toEqual(["trễ"]);
    expect(ids(groups.today)).toEqual(["nay"]);
    expect(ids(groups.upcoming)).toEqual(["mai", "xa"]);
    expect(ids(groups.undated)).toEqual(["không-hạn"]);
  });

  it("việc xong hôm nay ở lại (bỏ tick được); việc xong từ trước thì ẩn", () => {
    const groups = groupTasks(
      [task("trễ-xong", "2026-12-20", done(29)), task("mai-xong", "2026-12-30", done(29)), task("cũ", TODAY, done(28))],
      TODAY,
    );
    expect(ids(groups.overdue)).toEqual([]);
    expect(ids(groups.today)).toEqual(["trễ-xong"]);
    expect(ids(groups.upcoming)).toEqual(["mai-xong"]);
  });

  it("danh sách rỗng → bốn nhóm rỗng; không đổi đầu vào", () => {
    expect(groupTasks([], TODAY)).toEqual({ overdue: [], today: [], upcoming: [], undated: [] });
    const input = [task("b", TODAY), task("a", "2026-12-01")];
    groupTasks(input, TODAY);
    expect(ids(input)).toEqual(["b", "a"]);
  });
});

describe("lateDays", () => {
  it("số ngày trễ qua ranh giới tháng", () => {
    expect(lateDays("2026-12-28", TODAY)).toBe(1);
    expect(lateDays("2026-11-30", TODAY)).toBe(29);
  });
});
