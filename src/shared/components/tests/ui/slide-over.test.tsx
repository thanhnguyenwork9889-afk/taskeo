import { Activity, useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "@/shared/components/ui/modal";
import { SlideOver } from "@/shared/components/ui/slide-over";

function Panel({ onClose, onBlur }: { onClose: () => void; onBlur?: () => void }) {
  return (
    <SlideOver label="Chi tiết" closeLabel="Đóng chi tiết" header="Đầu" footer={<button type="button">Cuối</button>} onClose={onClose}>
      <input aria-label="Tên" onBlur={onBlur} />
    </SlideOver>
  );
}

const panel = () => screen.getByRole("dialog", { name: "Chi tiết" });

describe("SlideOver", () => {
  it("mở ra thì focus nút đóng và khoá cuộn trang; gỡ ngăn thì trả lại", () => {
    document.documentElement.style.overflow = "auto";
    const view = render(<Panel onClose={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Đóng chi tiết" })).toHaveFocus();
    expect(document.documentElement.style.overflow).toBe("hidden");

    view.unmount();
    expect(document.documentElement.style.overflow).toBe("auto");
    document.documentElement.style.overflow = "";
  });

  it.each([
    ["Esc", () => userEvent.keyboard("{Escape}")],
    ["nút X", () => userEvent.click(screen.getByRole("button", { name: "Đóng chi tiết" }))],
    ["lớp phủ", async () => void fireEvent.mouseDown(screen.getByTestId("slide-over-backdrop"))],
  ])("%s: ô đang gõ được rời trước, ngăn trượt ra rồi mới gọi onClose đúng một lần", async (_how, close) => {
    const onClose = vi.fn();
    const onBlur = vi.fn();
    render(<Panel onClose={onClose} onBlur={onBlur} />);
    screen.getByLabelText("Tên").focus();

    await close();

    expect(onBlur).toHaveBeenCalledTimes(1);
    expect(panel()).toHaveClass("animate-slide-out");
    expect(panel()).toHaveAttribute("inert");
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("bấm bên trong ngăn không đóng", () => {
    render(<Panel onClose={vi.fn()} />);
    fireEvent.mouseDown(screen.getByLabelText("Tên"));
    expect(panel()).toHaveClass("animate-slide-in");
  });

  it("Tab không thoát khỏi ngăn", async () => {
    render(<Panel onClose={vi.fn()} />);
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Cuối" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Đóng chi tiết" })).toHaveFocus();
  });

  it("hộp thoại còn sót trong trang bị <Activity> ẩn không chặn Esc", async () => {
    const pages = (mode: "visible" | "hidden") => (
      <>
        <Activity mode={mode}>
          <Modal title="Trang khác" onClose={vi.fn()}>
            <button type="button">Hủy</button>
          </Modal>
        </Activity>
        <Panel onClose={vi.fn()} />
      </>
    );
    const view = render(pages("visible"));
    view.rerender(pages("hidden"));

    await userEvent.keyboard("{Escape}");

    expect(panel()).toHaveClass("animate-slide-out");
  });

  it("có hộp thoại đè lên thì Esc chỉ đóng hộp thoại đó", async () => {
    function Stacked() {
      const [asking, setAsking] = useState(true);
      return (
        <>
          <Panel onClose={vi.fn()} />
          {asking && (
            <Modal title="Xoá?" onClose={() => setAsking(false)}>
              <button type="button">Hủy</button>
            </Modal>
          )}
        </>
      );
    }
    render(<Stacked />);

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "Xoá?" })).not.toBeInTheDocument();
    expect(panel()).toHaveClass("animate-slide-in");
  });
});
