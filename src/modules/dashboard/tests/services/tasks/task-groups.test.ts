import { describe, expect, it } from "vitest";
import type { Task } from "@/shared/types";
import { groupTasks, lateDays, taskPosition, visibleInGroup } from "../../../services/tasks/task-groups";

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

describe("visibleInGroup", () => {
  const many = Array.from({ length: 7 }, (_, i) => task(`t${i}`, TODAY));

  it("giữ 5 việc đầu, cộng việc đã xong và việc được ghim (vừa thêm / vừa tick)", () => {
    const input = [...many, task("xong", TODAY, done(29))];
    expect(ids(visibleInGroup(input, new Set(["t6"])))).toEqual(["t0", "t1", "t2", "t3", "t4", "t6", "xong"]);
  });

  it("không ghim gì → cắt ở 5; không đổi đầu vào", () => {
    expect(visibleInGroup(many, new Set())).toHaveLength(5);
    expect(many).toHaveLength(7);
    expect(visibleInGroup([], new Set(["t1"]))).toEqual([]);
  });
});

describe("taskPosition", () => {
  it("nhóm và vị trí; không thấy (id rỗng / lạ) → chuỗi rỗng", () => {
    const groups = groupTasks([task("a", TODAY), task("b", TODAY)], TODAY);
    expect(taskPosition(groups, "b")).toBe("today:1");
    expect(taskPosition(groups, "")).toBe("");
    expect(taskPosition(groups, "khác")).toBe("");
  });
});
