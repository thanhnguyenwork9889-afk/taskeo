import type { ReactNode } from "react";
import { act, render, screen, type RenderResult } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { nextNavigationMock } from "@/test/next-navigation";
import { AppShell } from "./app-shell";
import { PageGate } from "@/shared/components/layout/page-gate";
import type { ViewerInfo } from "@/shared/components/layout/ui-context";

// Phím tắt Ctrl+K của `AppShell` (T024 · P6). Thứ đang test là **effect phím tắt + mount có điều
// kiện của hộp thoại**, không phải nội dung hộp thoại (đó là `search-dialog.test.tsx`) và không
// phải luật "tổ hợp nào được bắt" (đó là hàm thuần `search-hotkey.test.ts`). Ở đây chỉ hỏi một
// câu: bấm tổ hợp này thì trên màn hình có đúng **mấy** `[role="dialog"]`.
//
// Ca chịu lực là đột biến **M5**: bỏ `if (document.querySelector('[role="dialog"]') !== null)
// return;` trong `app-shell.tsx` thì Ctrl+K xếp lớp hộp thoại thứ hai lên một hộp thoại đang mở —
// hai `aria-modal` cùng lúc, trùng `id="modal-title"`, Esc đóng cả hai rồi focus rơi về `<body>`.
//
// ⚠️ File này render **`AppShell` thật**, không dựng lại effect trong một harness: một harness tự
// gắn `window.addEventListener("keydown", …)` rồi tự đếm dialog chỉ test chính nó (tautology) và
// vẫn xanh sau khi xoá guard khỏi `app-shell.tsx`. Vì vậy cũng **không** dùng `renderInShell`:
// helper đó bọc sẵn `QueryClientProvider` + `UIContext`, còn `AppShell` phải tự dựng hai lớp đó.
//
// Các component con bị thay bằng bản tối giản: `Sidebar` / `Topbar` / `MobileNav` kéo `next/link`,
// `google-switch`, `drive-storage-meter` vào graph mà không liên quan gì tới phím tắt; `topbar.tsx`
// và `drive-connect-prompt.tsx` (qua `create-dialog`) còn import **tĩnh** server action → kéo cả
// Prisma và `next/server` vào jsdom. `SearchDialog` giả chỉ cần mang `role="dialog"`: câu hỏi của
// file này là *có mở hay không*.

vi.mock("next/navigation", () => nextNavigationMock());

vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn(), signOutAction: vi.fn() }));

vi.mock("./sidebar", () => ({ Sidebar: () => <nav aria-label="Điều hướng (giả)" /> }));

vi.mock("./topbar", () => ({ Topbar: () => null, MobileHeader: () => null }));

vi.mock("./mobile-nav", () => ({ MobileNav: () => null }));

/** Nhãn của hộp thoại tìm kiếm giả; dùng để phân biệt nó với hộp thoại có sẵn trong `children`. */
const SEARCH_DIALOG_NAME = "Tìm kiếm (giả)";

/** Nhãn của một hộp thoại **khác** đang mở sẵn, đóng vai sáu chỗ render `<Modal>` ở các module khác. */
const OTHER_DIALOG_NAME = "Hộp thoại đang mở (giả)";

// Hộp thoại giả **phơi prop `open` ra DOM** (review R1): `AppShell` mount hộp thoại có điều kiện
// *và* truyền cờ `open` xuống cổng `searchQueryGates`, nên nếu chỉ đếm `[role="dialog"]` thì truyền
// `open={false}` vẫn xanh — mà bản đó không tải gì và hộp thoại kẹt ở "không có kết quả" mãi.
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
  gmailConnected: false,
};

/**
 * `WorkspaceGate` gọi `use(viewerPromise)` trong một `<Suspense>` **bên trong** `AppShell`, nên lượt
 * render đầu treo một tick kể cả với promise đã resolve → phải `await act(...)`, nếu không React in
 * cảnh báo "A component suspended inside an `act` scope, but the `act` call was not awaited" và
 * hàng chờ render không được xả.
 */
async function renderShell(children: ReactNode = <p>Nội dung trang</p>): Promise<RenderResult> {
  // `let result!: RenderResult`, không `RenderResult | null`: với kiểu `| null`, TS không biết
  // callback đã chạy nên sau `if (!result) throw` nó thu hẹp `result` thành `never` và `return`
  // không còn được kiểm kiểu gì cả (xem cùng ghi chú ở `src/test/render.tsx`). `act` luôn gọi
  // callback đồng bộ, nên biến chắc chắn đã được gán khi tới `return`.
  let result!: RenderResult;
  await act(async () => {
    // Bọc `PageGate` như mọi `page.tsx` trong `(app)` (T032): khung chờ của shell vẫn đặt `children`
    // vào cây, nên con không có cổng sẽ render cả lúc shell chưa có `UIContext`.
    result = render(
      <AppShell viewerPromise={Promise.resolve(VIEWER)}>
        <PageGate>{children}</PageGate>
      </AppShell>,
    );
  });
  return result;
}

/** Một hộp thoại khác đang mở sẵn lúc người dùng bấm Ctrl+K (ca M5). */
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

/**
 * Hộp thoại tìm kiếm có trên màn hình **và** đang nhận `open={true}`.
 *
 * Khẳng định `data-open` là chỗ duy nhất giữ cờ `open` ở tầng này: `AppShell` mount hộp thoại có
 * điều kiện, nên chỉ đếm dialog thì truyền `open={false}` vẫn xanh (review R1).
 */
function expectSearchDialogOpen(): void {
  const dialog = searchDialog();
  expect(dialog).toBeInTheDocument();
  expect(dialog).toHaveAttribute("data-open", "true");
}

// File này **không có `beforeEach`**, có chủ ý — hai thứ người đọc dễ tưởng là thiếu:
//   - Số lần gọi của mọi spy (router giả, `onClose`…) do `clearMocks: true` của project `jsdom` xoá
//     trước từng test (xem `vitest.config.mts`). Gọi thêm một hàm reset tay là thứ **không gì giữ**:
//     xoá nó đi thì cả bộ test vẫn xanh (phát hiện N4 của vòng review 2).
//   - `window.localStorage.clear()` thì **không dọn gì** (review R11): store giữ `let state` cấp
//     module và `load()` chỉ chạy đúng một lần, nên xoá localStorage sau đó không đổi state đang
//     nằm trong bộ nhớ. Muốn dọn thật phải clear **rồi** `updateWorkspace(…)` như
//     `use-search-data.hook.test.tsx`. Các ca ở đây chỉ cần state khác `null` để `AppShell` qua
//     khỏi khung chờ (dữ liệu mẫu là đủ) và không ca nào ghi vào store.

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
  // Cả ba ca dưới đây đều **kết** bằng một cú Ctrl+K thật: nếu không, một lỗi ở lớp gửi phím của
  // `user-event` (gửi sai `key`, không tới `window`) cũng làm test xanh mà chẳng chặn gì.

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

    // Kết bằng một cú Ctrl+K thật, như hai ca trên: giữ đúng luật của chính file này.
    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findAllByRole("dialog")).toHaveLength(1);
  });
});

describe("AppShell · không xếp lớp hai hộp thoại", () => {
  // ⚠️ Ca chịu lực của cả file (đột biến M5). `children` mang sẵn một `[role="dialog"]` — đúng
  // hình thái của sáu chỗ render `<Modal>` ở các module khác và `google-switch.tsx`, nơi state cục bộ
  // mà `AppShell` không thấy được, nên guard phải hỏi DOM chứ không liệt kê state.
  it("đã có một hộp thoại trên màn hình thì Ctrl+K không mở thêm cái thứ hai", async () => {
    const user = userEvent.setup();
    await renderShell(<OpenDialogChild />);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    await user.keyboard("{Control>}k{/Control}");

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: OTHER_DIALOG_NAME })).toBeInTheDocument();
    expect(searchDialog()).not.toBeInTheDocument();
  });

  it("vẫn preventDefault lúc không mở gì, để trình duyệt không kéo focus ra khỏi hộp thoại", async () => {
    await renderShell(<OpenDialogChild />);

    // Dispatch tay vì `user-event` không cho đọc lại chính `KeyboardEvent` đã gửi; đây là cách duy
    // nhất kiểm được `defaultPrevented` (`preventDefault` phải chạy **trước** nhánh `return` của
    // guard — xem comment ở `app-shell.tsx`).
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
