import { describe, expect, it } from "vitest";
import type { ISODate, Task } from "@/shared/types";
import {
  NOTIFICATION_GROUP_PREVIEW,
  buildNotifications,
  notificationCount,
  notificationSignature,
} from "../../services/notifications";

const TODAY: ISODate = "2026-12-22";

function task(id: string, dueDate: string | null, status: Task["status"] = "TODO", title = `Việc ${id}`): Task {
  return {
    id,
    spaceId: "s1",
    projectId: null,
    title,
    description: "",
    status,
    priority: "MEDIUM",
    dueDate: dueDate as ISODate | null,
    completedAt: null,
    addToCalendar: false,
    linkedFileIds: [],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

describe("buildNotifications", () => {
  it("không có việc nào đến hạn → không có nhóm", () => {
    expect(buildNotifications([task("a", null), task("b", "2026-12-30")], TODAY)).toEqual([]);
    expect(buildNotifications([], TODAY)).toEqual([]);
  });

  it("chia ba nhóm theo hạn chót, đúng thứ tự quá hạn → hôm nay → ngày mai, kèm liên kết lọc", () => {
    const groups = buildNotifications(
      [task("t", "2026-12-23"), task("o", "2026-12-20"), task("d", "2026-12-22")],
      TODAY,
    );
    expect(groups.map((group) => [group.id, group.count, group.href])).toEqual([
      ["overdue", 1, "/tasks?due=overdue"],
      ["today", 1, "/tasks?due=today"],
      ["tomorrow", 1, "/tasks?due=tomorrow"],
    ]);
  });

  it("bỏ việc đã xong và việc không có hạn chót", () => {
    const groups = buildNotifications([task("a", "2026-12-20", "DONE"), task("b", null), task("c", "2026-12-22", "DONE")], TODAY);
    expect(groups).toEqual([]);
  });

  it("việc tạm dừng / đang làm vẫn tính", () => {
    const groups = buildNotifications([task("a", "2026-12-22", "PAUSED"), task("b", "2026-12-22", "IN_PROGRESS")], TODAY);
    expect(groups[0]?.count).toBe(2);
  });

  it("ngày mai tính qua ranh giới tháng / năm", () => {
    const groups = buildNotifications([task("a", "2027-01-01")], "2026-12-31");
    expect(groups.map((group) => group.id)).toEqual(["tomorrow"]);
  });

  it("chỉ liệt kê tối đa NOTIFICATION_GROUP_PREVIEW việc, sớm nhất trước; count vẫn là tổng", () => {
    const tasks = ["2026-12-19", "2026-12-15", "2026-12-21", "2026-12-10", "2026-12-18"].map((due, i) => task(`o${i}`, due));
    const [overdue] = buildNotifications(tasks, TODAY);

    expect(overdue?.count).toBe(5);
    expect(overdue?.items).toHaveLength(NOTIFICATION_GROUP_PREVIEW);
    expect(overdue?.items.map((item) => item.dueDate)).toEqual(["2026-12-10", "2026-12-15", "2026-12-18"]);
  });

  it("cùng hạn chót thì xếp theo id (ổn định)", () => {
    const [today] = buildNotifications([task("b", TODAY), task("a", TODAY)], TODAY);
    expect(today?.items.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("không sửa mảng đầu vào", () => {
    const tasks = Object.freeze([task("b", "2026-12-20"), task("a", "2026-12-19")]);
    expect(() => buildNotifications(tasks, TODAY)).not.toThrow();
    expect(tasks.map((item) => item.id)).toEqual(["b", "a"]);
  });
});

describe("notificationCount / notificationSignature", () => {
  it("tổng số công việc ở mọi nhóm", () => {
    const groups = buildNotifications([task("a", "2026-12-20"), task("b", "2026-12-21"), task("c", TODAY)], TODAY);
    expect(notificationCount(groups)).toBe(3);
    expect(notificationCount([])).toBe(0);
  });

  it("danh sách rỗng → chữ ký rỗng (không có gì để báo)", () => {
    expect(notificationSignature([], TODAY)).toBe("");
  });

  it("đổi khi số lượng một nhóm đổi, hoặc khi sang ngày khác", () => {
    const one = notificationSignature(buildNotifications([task("a", "2026-12-20")], TODAY), TODAY);
    const two = notificationSignature(buildNotifications([task("a", "2026-12-20"), task("b", "2026-12-21")], TODAY), TODAY);
    expect(one).not.toBe(two);

    const sameTasks = [task("a", "2026-12-20")];
    const nextDay = notificationSignature(buildNotifications(sameTasks, "2026-12-23"), "2026-12-23");
    expect(nextDay).not.toBe(one);
  });

  it("không chứa tiêu đề công việc", () => {
    const signature = notificationSignature(buildNotifications([task("a", "2026-12-20", "TODO", "Bí mật")], TODAY), TODAY);
    expect(signature).not.toContain("Bí mật");
  });
});
