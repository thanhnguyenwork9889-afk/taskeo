import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useDeleteRedirect } from "./use-delete-redirect";

// Hook gọi thẳng: "false tới cùng lượt render với việc thực thể mất" khó dựng qua giao diện.

interface Props {
  target: string | null;
  exists: boolean;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

const setup = (initial: Props) => renderHook((props: Props) => useDeleteRedirect(props.target, props.exists), { initialProps: initial });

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

  it("false rồi thực thể mất ở lượt render kế tiếp (trước khi hết macrotask) → vẫn điều hướng", async () => {
    const { result, rerender } = setup({ target: "/spaces/s1", exists: true });
    act(() => result.current.onDeletingChange(true));
    act(() => result.current.onDeletingChange(false));
    rerender({ target: null, exists: false });
    await act(() => tick());
    expect(result.current.redirectTo).toBe("/spaces/s1");
  });

  it("false khi thực thể còn → về idle; sau đó mất ở tab khác → không điều hướng", async () => {
    const { result, rerender } = setup({ target: "/spaces/s1", exists: true });
    act(() => result.current.onDeletingChange(true));
    act(() => result.current.onDeletingChange(false));
    await act(() => tick());
    expect(result.current.redirectTo).toBeNull();
    rerender({ target: null, exists: false });
    expect(result.current.redirectTo).toBeNull();
  });

  it("còn deleting thì thực thể còn không điều hướng", () => {
    const { result } = setup({ target: "/spaces", exists: true });
    act(() => result.current.onDeletingChange(true));
    expect(result.current.redirectTo).toBeNull();
  });
});
