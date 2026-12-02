import { describe, expect, it } from "vitest";
import { createInFlightWrites } from "./in-flight-writes";

const TASKS = ["workspace", "tasks"] as const;
const PROJECTS = ["workspace", "projects"] as const;
const ACTIVITIES = ["workspace", "activities"] as const;

describe("createInFlightWrites", () => {
  it("settles a key as soon as its only write ends", () => {
    const writes = createInFlightWrites();
    writes.begin([TASKS, ACTIVITIES]);
    expect(writes.count(TASKS)).toBe(1);
    expect(writes.end([TASKS, ACTIVITIES])).toEqual([TASKS, ACTIVITIES]);
    expect(writes.count(TASKS)).toBe(0);
  });

  it("holds a key until the last overlapping write ends", () => {
    const writes = createInFlightWrites();
    writes.begin([TASKS, ACTIVITIES]);
    writes.begin([TASKS, ACTIVITIES]);
    expect(writes.end([TASKS, ACTIVITIES])).toEqual([]);
    expect(writes.count(TASKS)).toBe(1);
    expect(writes.end([TASKS, ACTIVITIES])).toEqual([TASKS, ACTIVITIES]);
  });

  it("counts keys independently across different write kinds", () => {
    const writes = createInFlightWrites();
    writes.begin([TASKS, ACTIVITIES]);
    writes.begin([PROJECTS, ACTIVITIES]);
    // Dự án xong trước: `projects` khớp lại ngay, `activities` chờ công việc.
    expect(writes.end([PROJECTS, ACTIVITIES])).toEqual([PROJECTS]);
    expect(writes.end([TASKS, ACTIVITIES])).toEqual([TASKS, ACTIVITIES]);
  });

  it("compares keys by value, not by reference", () => {
    const writes = createInFlightWrites();
    writes.begin([["workspace", "tasks"]]);
    expect(writes.count([...TASKS])).toBe(1);
    expect(writes.end([[...TASKS]])).toEqual([[...TASKS]]);
  });

  it("treats an unmatched end as settled (never blocks invalidation)", () => {
    const writes = createInFlightWrites();
    expect(writes.end([TASKS])).toEqual([TASKS]);
    expect(writes.count(TASKS)).toBe(0);
  });
});
