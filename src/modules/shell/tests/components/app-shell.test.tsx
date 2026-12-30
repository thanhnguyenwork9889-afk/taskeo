import { Activity, type ReactNode } from "react";
import { act, render, screen, type RenderResult } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { nextNavigationMock } from "@/test/next-navigation";
import { AppShell } from "../../components/app-shell";
import { PageGate } from "@/shared/components/layout/page-gate";
import type { ViewerInfo } from "@/shared/components/layout/ui-context";
import { SlideOver } from "@/shared/components/ui/slide-over";

vi.mock("next/navigation", () => nextNavigationMock());

vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn(), signOutAction: vi.fn() }));

vi.mock("../../components/navigation/sidebar", () => ({ Sidebar: () => <nav aria-label="Điều hướng (giả)" /> }));

vi.mock("../../components/navigation/topbar", () => ({ Topbar: () => null, MobileHeader: () => null }));

vi.mock("../../components/navigation/mobile-nav", () => ({ MobileNav: () => null }));

const SEARCH_DIALOG_NAME = "Tìm kiếm (giả)";

const OTHER_DIALOG_NAME = "Hộp thoại đang mở (giả)";

vi.mock("@/modules/search/components/search-dialog", () => ({
  SearchDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) => (
    <div role="dialog" aria-modal="true" aria-label={SEARCH_DIALOG_NAME} data-open={String(open)}>
      <button type="button" onClick={onClose}>
        Đóng (giả)
      </button>
    </div>
  ),
}));

const VIEWER: ViewerInfo = {
  name: "Thanh",
  email: "thanh@example.com",
  image: null,
  isDemo: true,
  driveConnected: false,
  calendarConnected: false,
  calendarEventsConnected: false,
};

const VIEWER_PROMISE = Promise.resolve(VIEWER);

async function renderShell(children: ReactNode = <p>Nội dung trang</p>): Promise<RenderResult> {
  // `act` luôn gọi callback đồng bộ, nên biến chắc chắn đã được gán khi tới `return`.
  let result!: RenderResult;
  await act(async () => {
    result = render(
      <AppShell viewerPromise={Promise.resolve(VIEWER)}>
        <PageGate>{children}</PageGate>
      </AppShell>,
    );
  });
  return result;
}

function OpenDialogChild() {
  return (
    <div role="dialog" aria-modal="true" aria-label={OTHER_DIALOG_NAME}>
      <input aria-label="Tên công việc" />
    </div>
  );
}

function searchDialog(): HTMLElement | null {
  return screen.queryByRole("dialog", { name: SEARCH_DIALOG_NAME });
}

function expectSearchDialogOpen(): void {
  const dialog = searchDialog();
  expect(dialog).toBeInTheDocument();
  expect(dialog).toHaveAttribute("data-open", "true");
}

// `localStorage.clear()` không đổi state cấp module của store; muốn dọn thật thì gọi thêm `updateWorkspace(…)`
// như `use-search-data.hook.test.tsx`.

describe("AppShell · Ctrl+K mở hộp thoại tìm kiếm", () => {
  it("chưa bấm gì thì không có hộp thoại nào", async () => {
    await renderShell();

    expect(screen.getByText("Nội dung trang")).toBeInTheDocument();
    expect(screen.queryAllByRole("dialog")).toHaveLength(0);
  });

  it("Ctrl+K mở đúng một hộp thoại", async () => {
    const user = userEvent.setup();
    await renderShell();

    await user.keyboard("{Control>}k{/Control}");

    expect(await screen.findAllByRole("dialog")).toHaveLength(1);
    expectSearchDialogOpen();
  });

  it("Cmd+K (metaKey) cũng mở", async () => {
    const user = userEvent.setup();
    await renderShell();

    await user.keyboard("{Meta>}k{/Meta}");

    expect(await screen.findAllByRole("dialog")).toHaveLength(1);
    expectSearchDialogOpen();
  });

  it("bấm Ctrl+K lần nữa lúc đang mở không nhân bản hộp thoại", async () => {
    const user = userEvent.setup();
    await renderShell();

    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findAllByRole("dialog")).toHaveLength(1);

    await user.keyboard("{Control>}k{/Control}");

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });
});

describe("AppShell · tổ hợp không được bắt", () => {

  it("Ctrl+Shift+K không mở (phím mở Console của Chrome)", async () => {
    const user = userEvent.setup();
    await renderShell();

    await user.keyboard("{Control>}{Shift>}k{/Shift}{/Control}");

    expect(screen.queryAllByRole("dialog")).toHaveLength(0);

    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findAllByRole("dialog")).toHaveLength(1);
  });

  it("Ctrl+Alt+K không mở (AltGr trên bàn phím Việt / EU)", async () => {
    const user = userEvent.setup();
    await renderShell();

    await user.keyboard("{Control>}{Alt>}k{/Alt}{/Control}");

    expect(screen.queryAllByRole("dialog")).toHaveLength(0);

    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findAllByRole("dialog")).toHaveLength(1);
  });

  it("chỉ bấm K (không Ctrl / Cmd) không mở", async () => {
    const user = userEvent.setup();
    await renderShell();

    await user.keyboard("k");

    expect(screen.queryAllByRole("dialog")).toHaveLength(0);

    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findAllByRole("dialog")).toHaveLength(1);
  });
});

describe("AppShell · không xếp lớp hai hộp thoại", () => {
  it("đã có một hộp thoại trên màn hình thì Ctrl+K không mở thêm cái thứ hai", async () => {
    const user = userEvent.setup();
    await renderShell(<OpenDialogChild />);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    await user.keyboard("{Control>}k{/Control}");

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: OTHER_DIALOG_NAME })).toBeInTheDocument();
    expect(searchDialog()).not.toBeInTheDocument();
  });

  it("ngăn chi tiết đang mở không chặn Ctrl+K", async () => {
    await renderShell(
      <SlideOver label="Chi tiết" closeLabel="Đóng" header="" footer="" onClose={() => {}}>
        <p>Nội dung ngăn</p>
      </SlideOver>,
    );

    await userEvent.keyboard("{Control>}k{/Control}");

    expectSearchDialogOpen();
  });

  it("hộp thoại còn sót trong trang bị <Activity> ẩn không chặn Ctrl+K", async () => {
    const page = (mode: "visible" | "hidden") => (
      <AppShell viewerPromise={VIEWER_PROMISE}>
        <PageGate>
          <Activity mode={mode}>
            <OpenDialogChild />
          </Activity>
        </PageGate>
      </AppShell>
    );
    let view!: RenderResult;
    await act(async () => {
      view = render(page("visible"));
    });
    await act(async () => view.rerender(page("hidden")));

    await userEvent.keyboard("{Control>}k{/Control}");

    expectSearchDialogOpen();
  });

  it("vẫn preventDefault lúc không mở gì, để trình duyệt không kéo focus ra khỏi hộp thoại", async () => {
    await renderShell(<OpenDialogChild />);

    const event = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true });
    act(() => {
      window.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(searchDialog()).not.toBeInTheDocument();
  });
});

describe("AppShell · tháo hộp thoại", () => {
  it("đóng hộp thoại rồi Ctrl+K mở lại được", async () => {
    const user = userEvent.setup();
    await renderShell();

    await user.keyboard("{Control>}k{/Control}");
    await user.click(await screen.findByRole("button", { name: "Đóng (giả)" }));
    expect(screen.queryAllByRole("dialog")).toHaveLength(0);

    await user.keyboard("{Control>}k{/Control}");

    expect(await screen.findAllByRole("dialog")).toHaveLength(1);
    // Lần mount thứ hai cũng phải nhận `open={true}`, không chỉ "có mặt".
    expectSearchDialogOpen();
  });
});
