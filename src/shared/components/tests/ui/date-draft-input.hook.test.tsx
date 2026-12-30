import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DateDraftInput, INVALID_DUE_DATE_MESSAGE } from "../../ui/date-draft-input";

function setup(value: string | null) {
  // Lời ghi chưa xong: rời ô trong lúc đó không được ghi lần hai.
  const onCommit = vi.fn(() => new Promise<boolean>(() => {}));
  const onReject = vi.fn();
  const view = render(<DateDraftInput aria-label="Hạn chót" value={value} onCommit={onCommit} onReject={onReject} />);
  return { onReject, onCommit, input: screen.getByLabelText<HTMLInputElement>("Hạn chót"), ...view };
}

describe("DateDraftInput · dd/mm/yyyy", () => {
  it("hiện ngày đang lưu dạng dd/mm/yyyy", () => {
    expect(setup("2027-04-05").input).toHaveValue("05/04/2027");
  });

  it("ô lịch ẩn không lẫn vào tên của ô chữ khi cả cụm nằm trong <label>", () => {
    render(
      <label>
        Hạn chót
        <DateDraftInput value={null} onCommit={vi.fn()} onReject={vi.fn()} />
      </label>,
    );
    expect(screen.getByRole("textbox")).toHaveAccessibleName("Hạn chót");
  });

  it("gõ liền tám số → ghi đúng một lần", async () => {
    const { input, onCommit } = setup(null);
    await userEvent.type(input, "31122027");
    await userEvent.tab();
    expect(input).toHaveValue("31/12/2027");
    expect(onCommit.mock.calls).toEqual([["2027-12-31"]]);
  });

  it("ngày và tháng một chữ số được chuẩn hoá khi rời ô hoặc nhấn Enter", async () => {
    const { input, onCommit } = setup(null);
    await userEvent.type(input, "5/4/2027{Enter}");
    expect(input).toHaveValue("05/04/2027");
    expect(onCommit.mock.calls).toEqual([["2027-04-05"]]);
  });

  it.each(["31/02/2027", "05/04/20"])("rời ô khi ngày là %s → không ghi, về ngày đang lưu", (text) => {
    const { input, onCommit, onReject } = setup("2027-04-30");
    fireEvent.change(input, { target: { value: text } });
    fireEvent.blur(input);
    expect(input).toHaveValue("30/04/2027");
    expect(onCommit).not.toHaveBeenCalled();
    expect(onReject).toHaveBeenCalledWith(INVALID_DUE_DATE_MESSAGE);
  });

  it("xoá hết rồi rời ô → ghi null (không ghi ngay lúc ô vừa trống)", () => {
    const { input, onCommit } = setup("2027-04-30");
    fireEvent.change(input, { target: { value: "" } });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onCommit.mock.calls).toEqual([[null]]);
  });

  it("chọn hoặc xoá bằng lịch → ghi ngay; nút mở lịch gọi showPicker", async () => {
    const { container, onCommit, input } = setup(null);
    const picker = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    const showPicker = vi.fn();
    picker.showPicker = showPicker;

    await userEvent.click(screen.getByRole("button", { name: "Mở lịch" }));
    expect(showPicker).toHaveBeenCalledTimes(1);

    fireEvent.change(picker, { target: { value: "2027-12-31" } });
    expect(input).toHaveValue("31/12/2027");
    expect(onCommit.mock.calls).toEqual([["2027-12-31"]]);
  });

  it("ô đang trống rồi chuyển sang lịch → chưa ghi xoá; rời hẳn mới ghi", async () => {
    const { input, onCommit } = setup("2027-04-30");
    await userEvent.clear(input);
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Mở lịch" })).toHaveFocus();
    expect(onCommit).not.toHaveBeenCalled();
    await userEvent.tab();
    expect(onCommit.mock.calls).toEqual([[null]]);
  });

  it("tiêu điểm ở ô lịch ẩn: phím không sửa được ngày, tiêu điểm về nút", () => {
    const { container, onCommit } = setup("2027-04-30");
    const picker = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    picker.focus();
    expect(fireEvent.keyDown(picker, { key: "Backspace" })).toBe(false);
    expect(screen.getByRole("button", { name: "Mở lịch" })).toHaveFocus();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("showPicker bị chặn → rơi về click, không ném lỗi", async () => {
    const { container } = setup(null);
    const picker = container.querySelector<HTMLInputElement>('input[type="date"]')!;
    picker.showPicker = () => {
      throw new Error("NotAllowedError");
    };
    const click = vi.spyOn(picker, "click").mockImplementation(() => {});
    await userEvent.click(screen.getByRole("button", { name: "Mở lịch" }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("ghi lỗi → ô về ngày đang lưu; đang gõ dở thì không bị đè", async () => {
    let fail: (ok: boolean) => void = () => {};
    const onCommit = vi.fn(() => new Promise<boolean>((resolve) => (fail = resolve)));
    render(<DateDraftInput aria-label="Hạn chót" value="2027-04-30" onCommit={onCommit} onReject={vi.fn()} />);
    const input = screen.getByLabelText("Hạn chót");

    fireEvent.change(input, { target: { value: "01/05/2027" } });
    await act(async () => fail(false));
    expect(input).toHaveValue("30/04/2027");

    fireEvent.change(input, { target: { value: "02/05/2027" } });
    fireEvent.change(input, { target: { value: "02/05/20" } });
    await act(async () => fail(false));
    expect(input).toHaveValue("02/05/20");
  });
});
