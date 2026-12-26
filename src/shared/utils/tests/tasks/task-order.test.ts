import { describe, expect, it } from "vitest";
import type { Task } from "@/shared/types";
import { compareTasks } from "../../tasks/task-order";

type Item = Pick<Task, "status" | "dueDate" | "priority" | "completedAt"> & { id: string };

const item = (id: string, changes: Partial<Item> = {}): Item => ({
  id,
  status: "TODO",
  dueDate: null,
  priority: "MEDIUM",
  completedAt: null,
  ...changes,
});
const order = (items: Item[]) => [...items].sort(compareTasks).map((entry) => entry.id);

describe("compareTasks", () => {
  it("hạn gần nhất trước, không hạn cuối", () => {
    expect(order([item("none"), item("late", { dueDate: "2027-01-02" }), item("soon", { dueDate: "2026-12-26" })])).toEqual(["soon", "late", "none"]);
  });

  it("cùng hạn → ưu tiên cao trước; bằng nhau thì giữ thứ tự cũ", () => {
    const items = [item("low", { priority: "LOW" }), item("m1"), item("m2"), item("urgent", { priority: "URGENT" }), item("high", { priority: "HIGH" })];
    expect(order(items)).toEqual(["urgent", "high", "m1", "m2", "low"]);
  });

  it("việc đã xong đứng sau, vừa xong gần nhất trước, thiếu giờ xong thì cuối", () => {
    const items = [
      item("unknown", { status: "DONE" }),
      item("old", { status: "DONE", dueDate: "2026-01-01", completedAt: "2026-12-01T00:00:00.000Z" }),
      item("new", { status: "DONE", completedAt: "2026-12-20T00:00:00.000Z" }),
      item("open"),
    ];
    expect(order(items)).toEqual(["open", "new", "old", "unknown"]);
  });
});
