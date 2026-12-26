import { describe, expect, it } from "vitest";

import { mapWithConcurrency } from "../concurrency";

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("mapWithConcurrency", () => {
  it("trả mảng rỗng khi danh sách rỗng và không gọi fn", async () => {
    let calls = 0;
    const result = await mapWithConcurrency([], 3, async () => {
      calls += 1;
    });
    expect(result).toEqual([]);
    expect(calls).toBe(0);
  });

  it("không chạy quá limit việc cùng lúc", async () => {
    const gates = Array.from({ length: 6 }, () => deferred<number>());
    let running = 0;
    let peak = 0;
    const started: number[] = [];

    const all = mapWithConcurrency([0, 1, 2, 3, 4, 5], 2, async (item) => {
      started.push(item);
      running += 1;
      peak = Math.max(peak, running);
      try {
        return await gates[item].promise;
      } finally {
        running -= 1;
      }
    });

    await tick();
    expect(started).toEqual([0, 1]);

    gates[0].resolve(10);
    await tick();
    expect(started).toEqual([0, 1, 2]);

    gates.slice(1).forEach((gate, i) => gate.resolve((i + 1) * 10));
    const result = await all;

    expect(peak).toBe(2);
    expect(result.every((r) => r.status === "fulfilled")).toBe(true);
  });

  it("giữ thứ tự đầu vào dù việc xong lệch thứ tự", async () => {
    const gates = [deferred<string>(), deferred<string>(), deferred<string>()];
    const all = mapWithConcurrency(["a", "b", "c"], 3, (_item, index) => gates[index].promise);

    gates[2].resolve("C");
    gates[0].resolve("A");
    gates[1].resolve("B");

    expect(await all).toEqual([
      { status: "fulfilled", value: "A" },
      { status: "fulfilled", value: "B" },
      { status: "fulfilled", value: "C" },
    ]);
  });

  it("một việc reject không chặn việc khác (kể cả throw đồng bộ)", async () => {
    const boom = new Error("boom");
    const result = await mapWithConcurrency([1, 2, 3, 4], 2, (item) => {
      if (item === 1) return Promise.reject(boom);
      if (item === 3) throw new Error("sync");
      return Promise.resolve(item * 2);
    });

    expect(result[0]).toEqual({ status: "rejected", reason: boom });
    expect(result[1]).toEqual({ status: "fulfilled", value: 4 });
    expect(result[2].status).toBe("rejected");
    expect(result[3]).toEqual({ status: "fulfilled", value: 8 });
  });

  it("abort thì không mở việc mới; việc chưa mở rejected với signal.reason", async () => {
    const controller = new AbortController();
    const gates = [deferred<number>(), deferred<number>()];
    const started: number[] = [];
    const reason = new Error("dừng");

    const all = mapWithConcurrency(
      [0, 1, 2, 3],
      2,
      (item) => {
        started.push(item);
        return gates[item].promise;
      },
      controller.signal,
    );

    await tick();
    controller.abort(reason);
    gates[0].resolve(100);
    gates[1].resolve(101);
    const result = await all;

    expect(started).toEqual([0, 1]);
    expect(result[0]).toEqual({ status: "fulfilled", value: 100 });
    expect(result[1]).toEqual({ status: "fulfilled", value: 101 });
    expect(result[2]).toEqual({ status: "rejected", reason });
    expect(result[3]).toEqual({ status: "rejected", reason });
  });

  it("signal đã abort từ đầu thì không gọi fn", async () => {
    const controller = new AbortController();
    controller.abort();
    let calls = 0;
    const result = await mapWithConcurrency(
      [1, 2],
      2,
      async () => {
        calls += 1;
      },
      controller.signal,
    );
    expect(calls).toBe(0);
    expect(result.every((r) => r.status === "rejected")).toBe(true);
  });

  it("ném RangeError khi limit < 1 hoặc không nguyên", async () => {
    for (const limit of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(mapWithConcurrency([1], limit, async (x) => x)).rejects.toBeInstanceOf(
        RangeError,
      );
    }
  });

  it("không sửa mảng đầu vào", async () => {
    const items = Object.freeze([1, 2, 3]);
    const result = await mapWithConcurrency(items, 2, async (x) => x + 1);
    expect(result.map((r) => (r.status === "fulfilled" ? r.value : null))).toEqual([2, 3, 4]);
    expect(items).toEqual([1, 2, 3]);
  });
});
