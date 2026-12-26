import { useRef, useState, type ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "../../ui/modal";

// `Modal` chụp `document.activeElement` ở lượt render đầu, nên harness phải mount nó sau một cú bấm.

/** Harness giống cách dùng thật: `{open && <Modal …>}`. */
function ModalHarness({
  children,
  dismissible = true,
  onClose,
}: {
  children: ReactNode;
  dismissible?: boolean;
  onClose?: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Mở
      </button>
      <button type="button">Ngoài hộp thoại</button>
      {open && (
        <Modal
          title="Sửa công việc"
          dismissible={dismissible}
          onClose={() => {
            onClose?.();
            setOpen(false);
          }}
        >
          {children}
        </Modal>
      )}
    </>
  );
}

/** Lớp phủ là cha của `[role="dialog"]`. */
function overlayOf(dialog: HTMLElement): HTMLElement {
  const overlay = dialog.parentElement;
  if (!overlay) throw new Error("Modal không có lớp phủ ngoài");
  return overlay;
}

async function openModal(user: ReturnType<typeof userEvent.setup>) {
  const openButton = screen.getByRole("button", { name: "Mở" });
  await user.click(openButton);
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  return openButton;
}

describe("Modal · trả focus khi đóng", () => {
  // Đừng bỏ `autoFocus`: nó chạy trước mọi `useEffect`, nên chỉ ca này bắt được lỗi chụp phần tử cũ trong effect.
  it("trả focus về nút đã mở, dù bên trong có ô nhập autoFocus", async () => {
    const user = userEvent.setup();
    render(
      <ModalHarness>
        <input autoFocus aria-label="Tên" />
      </ModalHarness>,
    );
    const openButton = await openModal(user);

    expect(screen.getByRole("textbox", { name: "Tên" })).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(openButton).toHaveFocus();
    expect(document.body).not.toHaveFocus();
  });

  // Chỉ phủ đường đóng bằng nút X; ca có `autoFocus` ở trên mới giữ thứ tự chụp focus.
  it("trả focus về nút đã mở khi đóng bằng nút X", async () => {
    const user = userEvent.setup();
    render(
      <ModalHarness>
        <input aria-label="Tên" />
      </ModalHarness>,
    );
    const openButton = await openModal(user);

    await user.click(screen.getByRole("button", { name: "Đóng" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(openButton).toHaveFocus();
  });
});

describe("Modal · focus lúc mở", () => {
  it("mặc định focus ô nhập đầu tiên, không focus nút X", async () => {
    const user = userEvent.setup();
    render(
      <ModalHarness>
        <input aria-label="Tên" />
        <button type="button">Lưu</button>
      </ModalHarness>,
    );
    await openModal(user);

    expect(screen.getByRole("textbox", { name: "Tên" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Đóng" })).not.toHaveFocus();
  });

  it("initialFocusRef thắng ô nhập đầu tiên", async () => {
    const user = userEvent.setup();
    render(<CancelFocusHarness />);
    await openModal(user);

    expect(screen.getByRole("button", { name: "Huỷ" })).toHaveFocus();
    expect(screen.getByRole("textbox", { name: "Tên" })).not.toHaveFocus();
  });
});

/** Cách dùng thật của `initialFocusRef` (xem `google-switch.tsx`): hộp xác nhận focus nút "Huỷ". */
function CancelFocusHarness() {
  const [open, setOpen] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Mở
      </button>
      {open && (
        <Modal title="Xoá dự án" onClose={() => setOpen(false)} initialFocusRef={cancelRef}>
          <input aria-label="Tên" />
          <button ref={cancelRef} type="button" onClick={() => setOpen(false)}>
            Huỷ
          </button>
        </Modal>
      )}
    </>
  );
}

describe("Modal · dismissible={false}", () => {
  it("Esc không đóng và không gọi onClose", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ModalHarness dismissible={false} onClose={onClose}>
        <input aria-label="Tên" />
      </ModalHarness>,
    );
    await openModal(user);

    await user.keyboard("{Escape}");

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("nút X bị disabled", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ModalHarness dismissible={false} onClose={onClose}>
        <input aria-label="Tên" />
      </ModalHarness>,
    );
    await openModal(user);

    const close = screen.getByRole("button", { name: "Đóng" });
    expect(close).toBeDisabled();

    await user.click(close);

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("Modal · giữ Tab trong hộp thoại", () => {
  function renderTrapHarness() {
    return render(
      <ModalHarness>
        <input aria-label="Tên" />
        <button type="button">Lưu</button>
      </ModalHarness>,
    );
  }

  it("Tab ở phần tử cuối quấn về phần tử đầu", async () => {
    const user = userEvent.setup();
    renderTrapHarness();
    await openModal(user);

    await user.tab();
    expect(screen.getByRole("button", { name: "Lưu" })).toHaveFocus();

    await user.tab();

    expect(screen.getByRole("button", { name: "Đóng" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Ngoài hộp thoại" })).not.toHaveFocus();
  });

  it("Shift+Tab ở phần tử đầu quấn về phần tử cuối", async () => {
    const user = userEvent.setup();
    renderTrapHarness();
    await openModal(user);

    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Đóng" })).toHaveFocus();

    await user.tab({ shift: true });

    expect(screen.getByRole("button", { name: "Lưu" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Mở" })).not.toHaveFocus();
  });

  it("Tab nhiều lần không bao giờ ra khỏi hộp thoại", async () => {
    const user = userEvent.setup();
    renderTrapHarness();
    await openModal(user);
    const dialog = screen.getByRole("dialog");

    for (let step = 0; step < 6; step += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });
});

describe("Modal · bấm ra ngoài", () => {
  it("bấm lớp phủ đóng hộp thoại khi dismissible", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ModalHarness onClose={onClose}>
        <input aria-label="Tên" />
      </ModalHarness>,
    );
    await openModal(user);

    await user.click(overlayOf(screen.getByRole("dialog")));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Không khẳng định focus về nút "Mở": user-event dọn focus sau mousedown, ngược thứ tự với trình duyệt thật.
  });

  it("bấm trong hộp thoại không đóng", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ModalHarness onClose={onClose}>
        <input aria-label="Tên" />
      </ModalHarness>,
    );
    await openModal(user);

    await user.click(screen.getByRole("heading", { name: "Sửa công việc" }));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("bấm lớp phủ không đóng khi dismissible={false}", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ModalHarness dismissible={false} onClose={onClose}>
        <input aria-label="Tên" />
      </ModalHarness>,
    );
    await openModal(user);

    await user.click(overlayOf(screen.getByRole("dialog")));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
