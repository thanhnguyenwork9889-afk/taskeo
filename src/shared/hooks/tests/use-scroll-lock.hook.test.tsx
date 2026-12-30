import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useScrollLock } from "../use-scroll-lock";

afterEach(() => {
  document.documentElement.removeAttribute("style");
  document.body.removeAttribute("style");
  vi.restoreAllMocks();
});

describe("useScrollLock", () => {
  it("khoá cuộn, bù bề rộng thanh cuộn rồi trả lại đúng giá trị cũ", () => {
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(window.innerWidth - 15);
    document.body.style.paddingRight = "3px";

    const { unmount } = renderHook(() => useScrollLock());
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.body.style.paddingRight).toBe("15px");

    unmount();
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.body.style.paddingRight).toBe("3px");
  });

  it("không có thanh cuộn chiếm chỗ thì không thêm padding", () => {
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(window.innerWidth);
    renderHook(() => useScrollLock());
    expect(document.body.style.paddingRight).toBe("");
  });
});
