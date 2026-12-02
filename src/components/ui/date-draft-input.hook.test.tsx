import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateDraftInput } from "./date-draft-input";

// R21 (T029): chưa có ngày đang lưu, gõ dở rồi rời ô. Trình duyệt báo `value === ""` kèm
// `validity.badInput` nhưng vẫn hiện phần đã gõ; `draft` cũng là "" nên React không chạm DOM.
// jsdom không có trạng thái "gõ dở", nên giả `validity.badInput` và theo dõi setter `value` thật
// (React bọc setter của prototype khi mount, nên spy phải đặt **trước** khi render).

afterEach(() => {
  vi.restoreAllMocks();
});

function markBadInput(input: HTMLInputElement) {
  Object.defineProperty(input, "validity", { configurable: true, get: () => ({ badInput: true, valid: false }) });
}

describe("DateDraftInput · rời ô khi ngày gõ dở", () => {
  it("chưa có ngày đang lưu → xoá phần gõ dở trên ô, không ghi", () => {
    const setValue = vi.spyOn(HTMLInputElement.prototype, "value", "set");
    const onCommit = vi.fn();
    render(<DateDraftInput aria-label="Hạn chót" value={null} onCommit={onCommit} />);
    const input = screen.getByLabelText<HTMLInputElement>("Hạn chót");
    markBadInput(input);
    setValue.mockClear();

    fireEvent.blur(input);

    const clears = setValue.mock.calls.filter(([value], i) => value === "" && setValue.mock.contexts[i] === input);
    expect(clears.length).toBeGreaterThan(0);
    expect(input).toHaveValue("");
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("đã có ngày đang lưu → ô về lại ngày đó, không ghi", () => {
    const onCommit = vi.fn();
    render(<DateDraftInput aria-label="Hạn chót" value="2026-04-30" onCommit={onCommit} />);
    const input = screen.getByLabelText<HTMLInputElement>("Hạn chót");
    markBadInput(input);
    fireEvent.change(input, { target: { value: "" } });

    fireEvent.blur(input);

    expect(input).toHaveValue("2026-04-30");
    expect(onCommit).not.toHaveBeenCalled();
  });
});
