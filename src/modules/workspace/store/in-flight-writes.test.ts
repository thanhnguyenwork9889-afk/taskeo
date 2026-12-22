import { describe, expect, it, vi } from "vitest";
import { withRequestTimeout } from "@/core/http/api-envelope";
import { WORKSPACE_WRITE_TIMEOUT_MS } from "@/shared/constants/timeouts";
import { createEntityWriteQueue, createInFlightWrites } from "./in-flight-writes";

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

  it("reports pending writes until the last one ends", () => {
    const writes = createInFlightWrites();
    expect(writes.pending()).toBe(false);
    writes.begin([TASKS]);
    writes.begin([PROJECTS]);
    writes.end([TASKS]);
    expect(writes.pending()).toBe(true);
    writes.end([PROJECTS]);
    expect(writes.pending()).toBe(false);
  });

  it("treats an unmatched end as settled (never blocks invalidation)", () => {
    const writes = createInFlightWrites();
    expect(writes.end([TASKS])).toEqual([TASKS]);
    expect(writes.count(TASKS)).toBe(0);
  });
});

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("createEntityWriteQueue", () => {
  it("runs writes for the same key one after another, in call order", async () => {
    const queue = createEntityWriteQueue();
    const first = deferred<string>();
    const started: string[] = [];
    const a = queue.run("task:t1", () => {
      started.push("a");
      return first.promise;
    });
    const b = queue.run("task:t1", async () => {
      started.push("b");
      return "b";
    });
    await flush();
    expect(started).toEqual(["a"]);
    first.resolve("a");
    await expect(a).resolves.toBe("a");
    await expect(b).resolves.toBe("b");
    expect(started).toEqual(["a", "b"]);
  });

  it("does not block the next write when the previous one fails", async () => {
    const queue = createEntityWriteQueue();
    const first = deferred<string>();
    const a = queue.run("task:t1", () => first.promise);
    const b = queue.run("task:t1", async () => "b");
    first.reject(new Error("409"));
    await expect(a).rejects.toThrow("409");
    await expect(b).resolves.toBe("b");
  });

  it("releases the queue when the previous write times out", async () => {
    vi.useFakeTimers();
    try {
      const queue = createEntityWriteQueue();
      const started: string[] = [];
      const hung = queue.run("task:t1", () =>
        withRequestTimeout(
          (signal) =>
            new Promise<string>((_resolve, reject) => {
              signal.addEventListener("abort", () => reject(signal.reason), { once: true });
            }),
          { timeoutMs: WORKSPACE_WRITE_TIMEOUT_MS, message: "quá hạn" },
        ),
      );
      const outcome = expect(hung).rejects.toThrow("quá hạn");
      const next = queue.run("task:t1", async () => {
        started.push("next");
        return "next";
      });
      await vi.advanceTimersByTimeAsync(WORKSPACE_WRITE_TIMEOUT_MS - 1);
      expect(started).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      await outcome;
      await expect(next).resolves.toBe("next");
      expect(queue.size()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("runs different keys in parallel", async () => {
    const queue = createEntityWriteQueue();
    const first = deferred<string>();
    const started: string[] = [];
    void queue.run("task:t1", () => {
      started.push("t1");
      return first.promise;
    });
    void queue.run("task:t2", async () => {
      started.push("t2");
      return "t2";
    });
    await flush();
    expect(started).toEqual(["t1", "t2"]);
    first.resolve("t1");
  });

  it("forgets a key once its last write has settled", async () => {
    const queue = createEntityWriteQueue();
    const first = deferred<string>();
    const a = queue.run("task:t1", () => first.promise);
    const b = queue.run("task:t1", async () => {
      throw new Error("lỗi");
    });
    expect(queue.size()).toBe(1);
    first.resolve("a");
    await a;
    await expect(b).rejects.toThrow("lỗi");
    await flush();
    expect(queue.size()).toBe(0);
  });
});
