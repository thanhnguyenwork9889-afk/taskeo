import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDeleteRedirect } from "./use-delete-redirect";

// Hook gọi thẳng: "false tới cùng lượt render với việc thực thể mất" khó dựng qua giao diện.

interface Props {
  target: string | null;
  exists: boolean;
}

const setup = (initial: Props) => renderHook((props: Props) => useDeleteRedirect(props.target, props.exists), { initialProps: initial });

afterEach(() => vi.useRealTimers());

describe("useDeleteRedirect", () => {
  it("ban đầu không điều hướng", () => {
    const { result } = setup({ target: "/spaces", exists: true });
    expect(result.current.redirectTo).toBeNull();
  });

  it("deleting rồi thực thể mất → redirectTo là đích đã chụp", () => {
    const { result, rerender } = setup({ target: "/spaces/s1", exists: true });
    act(() => result.current.onDeletingChange(true));
    rerender({ target: null, exists: false });
    expect(result.current.redirectTo).toBe("/spaces/s1");
  });

  it("false và mất thực thể tới cùng lượt render → vẫn điều hướng", () => {
    const { result, rerender } = setup({ target: "/spaces/s1", exists: true });
    act(() => result.current.onDeletingChange(true));
    act(() => {
      result.current.onDeletingChange(false);
      rerender({ target: null, exists: false });
    });
    expect(result.current.redirectTo).toBe("/spaces/s1");
  });

  it("false tới khi thực thể còn, refetch trễ có kiểm soát, rồi mới mất → điều hướng", async () => {
    const { result, rerender } = setup({ target: "/spaces/s1", exists: true });
    act(() => result.current.onDeletingChange(true));
    // Hộp thoại nhận ok:false (refetch xong trong cache) nhưng React chưa render lần gỡ thực thể.
    vi.useFakeTimers();
    act(() => result.current.onDeletingChange(false));
    expect(result.current.redirectTo).toBeNull();
    // Refetch trễ lâu tuỳ ý: không timer nào được phép đưa pha về idle trong lúc chờ.
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(result.current.redirectTo).toBeNull();
    rerender({ target: null, exists: false });
    expect(result.current.redirectTo).toBe("/spaces/s1");
  });

  it("false khi thực thể còn → không điều hướng; mất ở nơi khác sau đó → điều hướng (không 404)", () => {
    const { result, rerender } = setup({ target: "/spaces/s1", exists: true });
    act(() => result.current.onDeletingChange(true));
    act(() => result.current.onDeletingChange(false));
    expect(result.current.redirectTo).toBeNull();
    rerender({ target: null, exists: false });
    expect(result.current.redirectTo).toBe("/spaces/s1");
  });

  it("chưa từng xoá mà thực thể mất → không điều hướng (để notFound)", () => {
    const { result, rerender } = setup({ target: "/spaces/s1", exists: true });
    rerender({ target: null, exists: false });
    expect(result.current.redirectTo).toBeNull();
  });

  it("còn deleting thì thực thể còn không điều hướng", () => {
    const { result } = setup({ target: "/spaces", exists: true });
    act(() => result.current.onDeletingChange(true));
    expect(result.current.redirectTo).toBeNull();
  });
});
