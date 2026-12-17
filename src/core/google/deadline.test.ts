import { afterEach, describe, expect, it, vi } from "vitest";

import {
  outsideGoogleDeadline,
  remainingGoogleDeadlineMs,
  RequestAbortedError,
  runWithDeadline,
  withGoogleDeadline,
} from "./deadline";

afterEach(() => {
  vi.useRealTimers();
});

describe("runWithDeadline", () => {
  it("xong trước hạn → ok, signal không bị huỷ, dọn timer", async () => {
    vi.useFakeTimers();
    let seen: AbortSignal | undefined;
    const outcome = await runWithDeadline(
      async (signal) => {
        seen = signal;
        return 42;
      },
      100,
      "hết hạn",
    );
    expect(outcome).toEqual({ ok: true, value: 42 });
    expect(seen?.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ném đồng bộ → ok: false với đúng lỗi, signal bị huỷ", async () => {
    const boom = new TypeError("x");
    let seen: AbortSignal | undefined;
    const outcome = await runWithDeadline(
      (signal) => {
        seen = signal;
        throw boom;
      },
      100,
      "hết hạn",
    );
    expect(outcome).toEqual({ ok: false, error: boom });
    expect(seen?.aborted).toBe(true);
  });

  it("hết hạn → TimeoutError (kể cả khi work reject AbortError lúc bị huỷ)", async () => {
    vi.useFakeTimers();
    const pending = runWithDeadline(
      (signal) =>
        new Promise<never>((_, reject) => {
          signal.addEventListener("abort", () => reject(Object.assign(new Error("a"), { name: "AbortError" })));
        }),
      100,
      "hết hạn",
    );
    await vi.advanceTimersByTimeAsync(100);
    const outcome = await pending;
    expect(outcome.ok).toBe(false);
    expect(!outcome.ok && outcome.error).toMatchObject({ name: "TimeoutError", message: "hết hạn" });
    expect(vi.getTimerCount()).toBe(0);
  });
});

/** `work` treo tới khi signal abort (như một request gaxios). */
function hang(seen: AbortSignal[] = []) {
  return vi.fn(
    (signal: AbortSignal) =>
      new Promise<never>((_, reject) => {
        seen.push(signal);
        signal.addEventListener("abort", () => reject(Object.assign(new Error("a"), { name: "AbortError" })));
      }),
  );
}

/** Ba bước 10 s nối tiếp, mỗi bước qua `runWithDeadline` như service thật. */
async function threeSteps(works: ReturnType<typeof hang>[]) {
  const outcomes = [];
  for (const work of works) outcomes.push(await runWithDeadline(work, 10_000, "hết hạn"));
  return outcomes;
}

describe("withGoogleDeadline", () => {
  it("3 bước 10 s treo trong hạn 1 s: xong ở 1 s, bước sau không gọi work", async () => {
    vi.useFakeTimers();
    const works = [hang(), hang(), hang()];
    let done = false;
    const pending = withGoogleDeadline(1_000, undefined, () => threeSteps(works)).finally(() => {
      done = true;
    });

    await vi.advanceTimersByTimeAsync(999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);

    const outcomes = await pending;
    for (const outcome of outcomes) {
      expect(!outcome.ok && outcome.error).toMatchObject({ name: "TimeoutError", message: "hết hạn" });
    }
    expect(works[0]).toHaveBeenCalledTimes(1);
    expect(works[1]).not.toHaveBeenCalled();
    expect(works[2]).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("hạn bước ngắn hơn phần còn lại thì giữ hạn bước", async () => {
    vi.useFakeTimers();
    let done = false;
    void withGoogleDeadline(5_000, undefined, () => runWithDeadline(hang(), 100, "hết hạn")).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(done).toBe(true);
  });

  it("abort signal cha: work bị abort bằng RequestAbortedError, không có lời gọi mới, gỡ listener", async () => {
    vi.useFakeTimers();
    const request = new AbortController();
    const removeSpy = vi.spyOn(request.signal, "removeEventListener");
    const seen: AbortSignal[] = [];
    const works = [hang(seen), hang(), hang()];
    const pending = withGoogleDeadline(25_000, request.signal, () => threeSteps(works));
    await vi.advanceTimersByTimeAsync(10);

    request.abort();
    const outcomes = await pending;

    expect(seen[0]?.aborted).toBe(true);
    expect(seen[0]?.reason).toBeInstanceOf(RequestAbortedError);
    for (const outcome of outcomes) {
      expect(!outcome.ok && outcome.error).toBeInstanceOf(RequestAbortedError);
    }
    expect(works[1]).not.toHaveBeenCalled();
    expect(works[2]).not.toHaveBeenCalled();
    expect(removeSpy).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("abort signal cha trong lúc work chạy đồng bộ: vẫn báo RequestAbortedError", async () => {
    const request = new AbortController();
    const outcome = await withGoogleDeadline(1_000, request.signal, () =>
      runWithDeadline(
        () => {
          request.abort();
          return new Promise<never>(() => undefined);
        },
        500,
        "hết hạn",
      ),
    );
    expect(!outcome.ok && outcome.error).toBeInstanceOf(RequestAbortedError);
  });

  it("work ném lỗi khác ngay sau khi request bị bỏ: vẫn báo RequestAbortedError", async () => {
    const request = new AbortController();
    const outcome = await withGoogleDeadline(1_000, request.signal, () =>
      runWithDeadline(
        () => {
          request.abort();
          throw new TypeError("x");
        },
        500,
        "hết hạn",
      ),
    );
    expect(!outcome.ok && outcome.error).toBeInstanceOf(RequestAbortedError);
  });

  it("bước xong bình thường: gỡ listener trên signal cha, signal bước không bị abort sau đó", async () => {
    const request = new AbortController();
    const addSpy = vi.spyOn(request.signal, "addEventListener");
    const removeSpy = vi.spyOn(request.signal, "removeEventListener");
    let seen: AbortSignal | undefined;
    const outcome = await withGoogleDeadline(1_000, request.signal, () =>
      runWithDeadline(
        async (signal) => {
          seen = signal;
          return 1;
        },
        500,
        "hết hạn",
      ),
    );
    expect(outcome).toEqual({ ok: true, value: 1 });
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledWith("abort", addSpy.mock.calls[0]?.[1]);
    request.abort();
    expect(seen?.aborted).toBe(false);
  });

  it("signal undefined: request client bỏ không ảnh hưởng, work không bị abort", async () => {
    vi.useFakeTimers();
    let seen: AbortSignal | undefined;
    const pending = withGoogleDeadline(1_000, undefined, () =>
      runWithDeadline(
        (signal) => {
          seen = signal;
          return new Promise<string>((resolve) => setTimeout(() => resolve("xong"), 500));
        },
        800,
        "hết hạn",
      ),
    );
    await vi.advanceTimersByTimeAsync(500);
    expect(await pending).toEqual({ ok: true, value: "xong" });
    expect(seen?.aborted).toBe(false);
  });

  it("lồng nhau: hạn trong dài hơn không nới được hạn ngoài", async () => {
    vi.useFakeTimers();
    await withGoogleDeadline(1_000, undefined, async () => {
      await withGoogleDeadline(5_000, undefined, async () => {
        expect(remainingGoogleDeadlineMs()).toBe(1_000);
      });
      await withGoogleDeadline(200, undefined, async () => {
        expect(remainingGoogleDeadlineMs()).toBe(200);
      });
      expect(remainingGoogleDeadlineMs()).toBe(1_000);
    });
  });

  it.each(["outer", "inner"] as const)("lồng nhau: abort signal %s huỷ lời gọi bên trong", async (which) => {
    const outer = new AbortController();
    const inner = new AbortController();
    const pending = withGoogleDeadline(1_000, outer.signal, () =>
      withGoogleDeadline(1_000, inner.signal, () => runWithDeadline(hang(), 500, "hết hạn")),
    );
    (which === "outer" ? outer : inner).abort();
    const outcome = await pending;
    expect(!outcome.ok && outcome.error).toBeInstanceOf(RequestAbortedError);
  });

  it("lồng nhau với signal undefined vẫn thừa kế signal ngoài", async () => {
    const outer = new AbortController();
    outer.abort();
    const work = hang();
    const outcome = await withGoogleDeadline(1_000, outer.signal, () =>
      withGoogleDeadline(1_000, undefined, () => runWithDeadline(work, 500, "hết hạn")),
    );
    expect(!outcome.ok && outcome.error).toBeInstanceOf(RequestAbortedError);
    expect(work).not.toHaveBeenCalled();
  });

  it("hai request song song không dùng chung hạn", async () => {
    vi.useFakeTimers();
    const seen = await Promise.all(
      [1_000, 2_000].map((ms) =>
        withGoogleDeadline(ms, undefined, async () => {
          await Promise.resolve();
          return remainingGoogleDeadlineMs();
        }),
      ),
    );
    expect(seen).toEqual([1_000, 2_000]);
  });

  it("remainingGoogleDeadlineMs: ngoài ngữ cảnh → undefined; quá hạn → 0", async () => {
    vi.useFakeTimers();
    expect(remainingGoogleDeadlineMs()).toBeUndefined();
    await withGoogleDeadline(100, undefined, async () => {
      await vi.advanceTimersByTimeAsync(40);
      expect(remainingGoogleDeadlineMs()).toBe(60);
      await vi.advanceTimersByTimeAsync(100);
      expect(remainingGoogleDeadlineMs()).toBe(0);
    });
  });

  it("outsideGoogleDeadline: chạy ngoài ngữ cảnh hạn, kể cả sau await", async () => {
    const request = new AbortController();
    request.abort();
    await withGoogleDeadline(100, request.signal, () =>
      outsideGoogleDeadline(async () => {
        await Promise.resolve();
        expect(remainingGoogleDeadlineMs()).toBeUndefined();
        expect(await runWithDeadline(async () => 1, 500, "hết hạn")).toEqual({ ok: true, value: 1 });
      }),
    );
  });

  it("hết hạn rồi request mới bị bỏ: lý do đến trước thắng", async () => {
    vi.useFakeTimers();
    const request = new AbortController();
    const pending = withGoogleDeadline(1_000, request.signal, () => runWithDeadline(hang(), 500, "hết hạn"));
    vi.advanceTimersByTime(500);
    request.abort();
    const outcome = await pending;
    expect(!outcome.ok && outcome.error).toMatchObject({ name: "TimeoutError" });
  });
});
