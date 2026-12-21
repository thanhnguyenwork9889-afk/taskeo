import { useRef, useState, type ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./modal";

// Test component cho `Modal` (T024 · P3). Giữ bản sửa `7486801`: hộp thoại phải trả focus về
// phần tử đã mở nó, kể cả khi bên trong có ô nhập `autoFocus`.
//
// ⚠️ Vì sao mọi harness ở đây mount Modal **có điều kiện** sau một cú bấm, chứ không render sẵn:
// `Modal` chụp `document.activeElement` ngay ở lượt render đầu. Render sẵn từ đầu test thì nó
// chụp `<body>` và test không nói được gì về việc trả focus.

/** Harness giống cách dùng thật: `{open && <Modal …>}` — xem "Điều kiện dùng" ở `modal.tsx`. */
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

/** Lớp phủ là cha của `[role="dialog"]`; nó không có role riêng nên phải lấy qua cây DOM. */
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
  // ⚠️ Ca chịu lực của cả file (đột biến M4). Ô nhập **phải** có `autoFocus`: `autoFocus` chạy
  // trong lúc commit, tức **trước** mọi `useEffect`. Nếu hộp thoại trong test không có ô nhập
  // `autoFocus` thì bản lỗi (chụp `previous` trong effect) vẫn chụp đúng nút "Mở" — vì nó đọc
  // `document.activeElement` ở **đầu** effect, trước `first?.focus()` của chính Modal — nên test
  // sẽ xanh ở cả bản đúng lẫn bản lỗi và không chặn được gì. Đừng bỏ `autoFocus` khỏi ca này.
  it("trả focus về nút đã mở, dù bên trong có ô nhập autoFocus", async () => {
    const user = userEvent.setup();
    render(
      <ModalHarness>
        {/* Đúng hình thái code thật: create-doc-dialog.tsx, topbar.tsx, search-dialog.tsx đều autoFocus. */}
        <input autoFocus aria-label="Tên" />
      </ModalHarness>,
    );
    const openButton = await openModal(user);

    // autoFocus đã kéo focus vào ô nhập ngay trong commit: đây chính là cái bẫy mà M4 nhắm vào.
    expect(screen.getByRole("textbox", { name: "Tên" })).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(openButton).toHaveFocus();
    expect(document.body).not.toHaveFocus();
  });

  // ⚠️ Ca này **không** chặn M4: ô nhập ở đây cố ý không `autoFocus`, nên bản lỗi (chụp `previous`
  // trong effect, đọc `document.activeElement` trước `first?.focus()`) vẫn chụp đúng nút "Mở" và ca
  // này xanh ở cả hai bên. Nó chỉ phủ đường đóng **bằng nút X**. Ca có `autoFocus` ở trên là ca duy
  // nhất giữ M4 — đừng "đơn giản hoá" bằng cách bỏ `autoFocus` khỏi nó rồi tưởng ca này gánh thay.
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
  // Thứ tự focus trong hộp thoại: nút "Đóng" (X) → ô "Tên" → nút "Lưu".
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
      // `dialog.contains(...)` thay cho `toContainElement(document.activeElement as HTMLElement)`:
      // `activeElement` là `Element | null`, cast nó sang `HTMLElement` chỉ để vừa chữ ký matcher
      // là che đi đúng chỗ có thể sai (focus rơi về `null` / một phần tử không phải HTML).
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
    // Không khẳng định focus trở về nút "Mở" ở đây: user-event dọn focus (về <body>) **sau** khi
    // dispatch mousedown, còn `act` đã tháo Modal ngay trong lúc dispatch — nên thứ tự hai việc
    // này trong test ngược với trình duyệt thật. Việc trả focus đã có hai ca Esc / nút X giữ.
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
