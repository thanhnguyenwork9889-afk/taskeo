import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { toISODate } from "@/shared/utils/dates/dates";
import { useSessionStart } from "../../store/workspace-store";

afterEach(() => {
  vi.useRealTimers();
});

it("máy ngủ qua đêm (hẹn giờ chưa nổ) → quay lại tab thì sang ngày mới; cùng ngày thì giữ nguyên mốc", () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 26, 22, 0) });
  const { result, unmount } = renderHook(() => useSessionStart());
  const first = result.current;
  expect(first && toISODate(first)).toBe("2026-12-26");

  vi.setSystemTime(new Date(2026, 11, 26, 23, 0));
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(result.current).toBe(first);

  vi.setSystemTime(new Date(2026, 11, 27, 8, 0));
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(result.current && toISODate(result.current)).toBe("2026-12-27");
  unmount();
});
