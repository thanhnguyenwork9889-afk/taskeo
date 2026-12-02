import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePending, type IsActive } from "./use-pending";

// `usePending` gọi thẳng (T029 · R15): test qua hộp thoại không đỏ được khi bỏ ref guard, vì nút đã
// `disabled` sau lần render đầu. Ở đây gọi `run` hai lần **trong cùng một tick**, trước khi
// `pending` kịp render — chỉ ref chặn được lần thứ hai.

function deferred() {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

describe("usePending", () => {
  it("gọi run hai lần cùng tick → task thứ hai bị bỏ qua", async () => {
    const { result } = renderHook(() => usePending());
    const gate = deferred();
    const first = vi.fn(() => gate.promise);
    const second = vi.fn(async () => {});

    let runs: Promise<void>[] = [];
    act(() => {
      runs = [result.current.run(first), result.current.run(second)];
    });

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(true);

    await act(async () => {
      gate.resolve();
      await Promise.all(runs);
    });
    expect(result.current.pending).toBe(false);
  });

  it("xong lần trước thì gọi lại được", async () => {
    const { result } = renderHook(() => usePending());
    const task = vi.fn(async () => {});

    await act(() => result.current.run(task));
    await act(() => result.current.run(task));

    expect(task).toHaveBeenCalledTimes(2);
  });

  it("task ném lỗi vẫn mở khoá cho lần sau", async () => {
    const { result } = renderHook(() => usePending());

    await act(async () => {
      await expect(result.current.run(async () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    });
    const task = vi.fn(async () => {});
    await act(() => result.current.run(task));

    expect(task).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBe(false);
  });

  it("active() là true khi còn mount, false khi kết quả về sau unmount", async () => {
    const { result, unmount } = renderHook(() => usePending());
    const gate = deferred();
    let active: IsActive = () => true;
    let before = false;

    let run: Promise<void> = Promise.resolve();
    act(() => {
      run = result.current.run(async (isActive) => {
        active = isActive;
        before = isActive();
        await gate.promise;
      });
    });
    unmount();
    gate.resolve();
    await run;

    expect(before).toBe(true);
    expect(active()).toBe(false);
  });
});
