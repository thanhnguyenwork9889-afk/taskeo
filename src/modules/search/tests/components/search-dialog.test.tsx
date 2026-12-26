import { useState } from "react";
import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { FILE_NO_URL_REASON } from "@/modules/search/services/search-entries";
import type { DriveFileItem, Task } from "@/shared/types";
import { nextNavigationMock } from "@/test/next-navigation";
import {
  renderInShell,
  renderSuspendedInShell,
  SUSPENSE_FALLBACK_TEXT,
  type RenderInShellOptions,
} from "@/test/render";
import type { NamedOption } from "@/shared/types";
import { SearchDialog } from "../../components/search-dialog";
import type { ViewerInfo } from "@/shared/components/layout/ui-context";

// Đường lỗi chỉ dùng 401 / 403.

vi.mock("next/navigation", () => nextNavigationMock());

vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn() }));

const INPUT_LABEL = "Từ khoá tìm kiếm";
const KEYWORD = "zeta";
const ISO = "2026-11-30T08:00:00.000Z";
const DOC_URL = "https://docs.google.com/document/d/zeta-doc-1/edit";

type ApiSource = "tasks" | "projects" | "spaces" | "files";

interface ApiFailure {
  status: 401 | 403;
  message: string;
}

interface ApiSeed {
  tasks?: Task[];
  projects?: NamedOption[];
  spaces?: NamedOption[];
  files?: DriveFileItem[];
  failures?: Partial<Record<ApiSource, ApiFailure>>;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function sourceOf(url: string): ApiSource {
  if (url.startsWith("/api/tasks")) return "tasks";
  if (url.startsWith("/api/projects")) return "projects";
  if (url.startsWith("/api/spaces")) return "spaces";
  return "files";
}

/** Envelope đúng hình dạng từng route (`/api/files` lồng trong `files`), hoặc lỗi của route đó. */
function responseFor(source: ApiSource, seed: ApiSeed): Response {
  const failure = seed.failures?.[source];
  if (failure) return jsonResponse({ error: { message: failure.message } }, failure.status);
  if (source === "files") return jsonResponse({ data: { files: seed.files ?? [] } });
  return jsonResponse({ data: seed[source] ?? [] });
}

function stubApi(seed: ApiSeed = {}) {
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => responseFor(sourceOf(String(input)), seed));
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

type WindowOpen = (url?: string | URL, target?: string, features?: string) => Window | null;

function apiTask(id: string, title: string): Task {
  return {
    id,
    spaceId: null,
    projectId: null,
    title,
    description: "",
    status: "TODO",
    priority: "MEDIUM",
    dueDate: null,
    completedAt: null,
    addToCalendar: false,
    linkedFileIds: [],
    createdAt: ISO,
    updatedAt: ISO,
  };
}

function apiNamed(id: string, name: string): NamedOption {
  return { id, name, description: "" };
}

function apiFile(id: string, name: string, url: string | null): DriveFileItem {
  return {
    id,
    name,
    kind: "doc",
    url,
    modifiedAt: ISO,
    spaceId: "space-1",
    projectId: null,
    spaceName: "Lưu trữ",
    projectName: null,
    shortcut: false,
  };
}

function seedAllGroups(docUrl: string | null = DOC_URL): ApiSeed {
  return {
    tasks: [apiTask("task-1", "Zeta công việc")],
    projects: [apiNamed("project-1", "Zeta dự án")],
    spaces: [apiNamed("space-1", "Zeta không gian")],
    files: [apiFile("file-1", "Zeta tài liệu", docUrl)],
  };
}

let openSpy: Mock<WindowOpen>;

beforeEach(() => {
  // `localStorage.clear()` không đổi state cấp module của store; muốn dọn thật thì gọi thêm
  // `updateWorkspace(() => state rỗng)` như `use-search-data.hook.test.tsx`.
  openSpy = vi.fn<WindowOpen>(() => null);
  vi.stubGlobal("open", openSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

interface OpenDialogOptions extends RenderInShellOptions {
  onClose?: Mock<() => void>;
}

async function openDialog({ onClose = vi.fn(), ...options }: OpenDialogOptions = {}) {
  const user = userEvent.setup();
  const result = await renderSuspendedInShell(<SearchDialog open onClose={onClose} />, {
    isDemo: false,
    driveConnected: true,
    ...options,
  });
  await screen.findByText(/Gõ từ khoá để tìm/);
  const input = screen.getByRole("combobox", { name: INPUT_LABEL });
  return { ...result, user, onClose, input };
}

type User = ReturnType<typeof userEvent.setup>;

async function typeKeyword(user: User, input: HTMLElement, keyword = KEYWORD) {
  await user.type(input, keyword);
  await screen.findByRole("listbox", { name: "Kết quả tìm kiếm" });
}

function expectActiveOption(input: HTMLElement, index: number) {
  const options = screen.getAllByRole("option");
  expect(input).toHaveAttribute("aria-activedescendant", options[index].id);
  for (const [position, option] of options.entries()) {
    expect(option).toHaveAttribute("aria-selected", String(position === index));
  }
}

describe("SearchDialog · cổng open ở tầng hộp thoại", () => {
  /** Kiểm cả hộp thoại dùng được, để "không gửi request" không xanh chỉ vì render hỏng. */
  it("configured, open={false}: hộp thoại dùng được nhưng không gửi request nào", async () => {
    const fetchSpy = stubApi(seedAllGroups());
    const user = userEvent.setup();
    await renderSuspendedInShell(<SearchDialog open={false} onClose={vi.fn()} />, {
      isDemo: false,
      driveConnected: true,
    });

    await screen.findByText(/Gõ từ khoá để tìm/);
    await user.type(screen.getByRole("combobox", { name: INPUT_LABEL }), KEYWORD);

    expect(screen.queryByRole("listbox", { name: "Kết quả tìm kiếm" })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("SearchDialog · bàn phím ↑ / ↓", () => {
  it("mặc định chọn kết quả đầu, ↓ chuyển xuống một dòng", async () => {
    stubApi(seedAllGroups());
    const { user, input } = await openDialog();

    await typeKeyword(user, input);
    expect(screen.getAllByRole("option")).toHaveLength(4);
    expectActiveOption(input, 0);

    await user.keyboard("{ArrowDown}");

    expectActiveOption(input, 1);
    expect(screen.getAllByRole("option")[1]).toHaveTextContent("Zeta dự án");
  });

  it("↑ ở dòng đầu cuộn vòng về dòng cuối, ↓ ở dòng cuối về lại dòng đầu", async () => {
    stubApi(seedAllGroups());
    const { user, input } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{ArrowUp}");

    expectActiveOption(input, 3);
    expect(screen.getAllByRole("option")[3]).toHaveTextContent("Zeta tài liệu");

    await user.keyboard("{ArrowDown}");

    expectActiveOption(input, 0);
  });

  it("↓ nhiều lần rồi ↑ về đúng dòng trước đó", async () => {
    stubApi(seedAllGroups());
    const { user, input } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expectActiveOption(input, 2);

    await user.keyboard("{ArrowUp}");

    expectActiveOption(input, 1);
  });
});

describe("SearchDialog · Enter mở đích của kết quả đang chọn", () => {
  it("kết quả Công việc: push /tasks?task=<id> rồi đóng hộp thoại", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose, notify } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{Enter}");

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/tasks?task=task-1");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(openSpy).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("kết quả Dự án: push /projects/<id> rồi đóng hộp thoại, không notify gì", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose, notify } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{ArrowDown}");
    expectActiveOption(input, 1);

    await user.keyboard("{Enter}");

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/projects/project-1");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it("kết quả Không gian: push /spaces/<id> rồi đóng hộp thoại, không notify gì", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose, notify } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expectActiveOption(input, 2);

    await user.keyboard("{Enter}");

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/spaces/space-1");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it("kết quả Tài liệu có liên kết Drive: mở tab mới, không điều hướng trong app", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose, notify } = await openDialog();

    await typeKeyword(user, input);
    await user.keyboard("{ArrowUp}");
    expectActiveOption(input, 3);

    await user.keyboard("{Enter}");

    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(DOC_URL, "_blank", "noopener,noreferrer");
    expect(router.push).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("tài liệu chưa có liên kết Drive: notify lý do đọc được, không mở gì", async () => {
    stubApi({ files: [apiFile("file-1", "Zeta tài liệu rỗng", null)] });
    const { user, input, router, onClose, notify } = await openDialog();

    await typeKeyword(user, input);
    expect(screen.getAllByRole("option")).toHaveLength(1);

    await user.keyboard("{Enter}");

    expect(notify).toHaveBeenCalledWith(FILE_NO_URL_REASON);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("chưa có liên kết Google Drive"));
    expect(openSpy).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("SearchDialog · chuột", () => {
  it("bấm chuột vào dòng thứ hai: mở đích của **dòng đã bấm** rồi đóng hộp thoại", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose } = await openDialog();

    await typeKeyword(user, input);
    expectActiveOption(input, 0);

    fireEvent.click(screen.getAllByRole("option")[1]);

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/projects/project-1");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(openSpy).not.toHaveBeenCalled();
  });

  it("hover dòng thứ ba đổi dòng đang chọn, không điều hướng; Enter sau đó mở đúng dòng đó", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose } = await openDialog();

    await typeKeyword(user, input);
    expectActiveOption(input, 0);

    await user.hover(screen.getAllByRole("option")[2]);

    expectActiveOption(input, 2);
    expect(router.push).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");

    expect(router.push).toHaveBeenCalledWith("/spaces/space-1");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

function SearchHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Mở tìm kiếm
      </button>
      {open && <SearchDialog open onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * Bọc `user.click` trong `act` thì hết treo nhưng `user-event` lại tắt act-environment trong lúc chờ, nên
 * React in cảnh báo khác.
 */
async function clickToOpen(target: HTMLElement) {
  target.focus();
  await act(async () => {
    fireEvent.click(target);
  });
}

describe("SearchDialog · Esc", () => {
  it("đóng hộp thoại và trả focus về phần tử đã mở nó", async () => {
    stubApi(seedAllGroups());
    const user = userEvent.setup();
    renderInShell(<SearchHarness />, { isDemo: false, driveConnected: true });
    const openButton = screen.getByRole("button", { name: "Mở tìm kiếm" });

    await clickToOpen(openButton);
    await screen.findByText(/Gõ từ khoá để tìm/);
    expect(screen.getByRole("combobox", { name: INPUT_LABEL })).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(openButton).toHaveFocus();
    expect(document.body).not.toHaveFocus();
  });
});

describe("SearchDialog · nhóm Tài liệu khi chưa kết nối Drive", () => {
  it("hiện lời mời kết nối, không hiện khối lỗi, không gọi /api/files", async () => {
    const fetchSpy = stubApi(seedAllGroups());
    const { user, input } = await openDialog({ driveConnected: false });

    await typeKeyword(user, input);

    expect(screen.getByText("Kết nối Google Drive để tìm tài liệu")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kết nối Google Drive" })).toBeInTheDocument();
    expect(screen.queryByText(/Không tải được tài liệu từ Google Drive/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Zeta công việc")).toBeInTheDocument();

    const urls = fetchSpy.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.startsWith("/api/files"))).toBe(false);
    expect(urls.some((url) => url.startsWith("/api/tasks"))).toBe(true);
  });
});

describe("SearchDialog · đường lỗi (chỉ 401 / 403)", () => {
  it("401 ở một nguồn: khối lỗi nói hết phiên và không có nút Thử lại", async () => {
    stubApi({
      failures: {
        tasks: { status: 403, message: "Không có quyền xem công việc." },
        projects: { status: 403, message: "Không có quyền xem dự án." },
        spaces: { status: 401, message: "Unauthorized" },
        files: { status: 403, message: "Không có quyền xem tài liệu." },
      },
    });
    const { user, input } = await openDialog();

    await user.type(input, KEYWORD);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Không tìm kiếm được");
    expect(alert).toHaveTextContent(/Phiên đăng nhập đã hết hạn/);
    expect(screen.queryByRole("button", { name: /Thử lại/ })).toBeNull();
    expect(screen.queryByRole("listbox", { name: "Kết quả tìm kiếm" })).toBeNull();
  });

  it("403 ở một nguồn, ba nguồn còn lại tốt: vẫn hiện kết quả kèm dòng lỗi một phần", async () => {
    stubApi({
      ...seedAllGroups(),
      failures: { tasks: { status: 403, message: "Không có quyền xem công việc." } },
    });
    const { user, input } = await openDialog();

    await typeKeyword(user, input);

    expect(screen.getByText("Zeta dự án")).toBeInTheDocument();
    expect(screen.queryByText("Zeta công việc")).not.toBeInTheDocument();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Một số nhóm chưa tải được");
    expect(alert).toHaveTextContent("Không có quyền xem công việc.");
    // 403 là lỗi 4xx: thử lại không giúp được gì nên không có nút.
    expect(screen.queryByRole("button", { name: /Thử lại/ })).toBeNull();
  });
});

describe("SearchDialog · bộ gõ tiếng Việt (IME)", () => {
  it("Enter lúc đang soạn không điều hướng; Enter sau khi chốt chuỗi thì có", async () => {
    stubApi(seedAllGroups());
    const { user, input, router, onClose } = await openDialog();

    await typeKeyword(user, input);
    expectActiveOption(input, 0);

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });

    expect(router.push).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "Enter" });

    expect(router.push).toHaveBeenCalledWith("/tasks?task=task-1");
  });

  it("↓ lúc đang soạn không đổi dòng đang chọn", async () => {
    stubApi(seedAllGroups());
    const { user, input } = await openDialog();

    await typeKeyword(user, input);

    fireEvent.keyDown(input, { key: "ArrowDown", isComposing: true });

    expectActiveOption(input, 0);
  });
});

const CONFIGURED_VIEWER: ViewerInfo = {
  name: "Thanh",
  email: "thanh@example.com",
  image: null,
  isDemo: false,
  driveConnected: true,
  calendarConnected: false,
  calendarEventsConnected: false,
  gmailConnected: false,
};

function deferredViewer() {
  let resolve: (viewer: ViewerInfo | null) => void = () => undefined;
  const promise = new Promise<ViewerInfo | null>((fulfil) => {
    resolve = fulfil;
  });
  return { promise, resolve };
}

describe("SearchDialog · lúc viewer còn chờ", () => {
  it("vẫn có ô nhập gõ được, và chữ đã gõ còn nguyên khi phiên về", async () => {
    stubApi(seedAllGroups());
    const viewer = deferredViewer();
    await renderSuspendedInShell(<SearchDialog open onClose={vi.fn()} />, { viewerPromise: viewer.promise });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // `fallback` ngoài (của helper) không được dùng tới: boundary gần hơn nằm trong `Modal`.
    expect(screen.queryByText(SUSPENSE_FALLBACK_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Đang tìm kiếm" })).toBeInTheDocument();

    await act(async () => {
      fireEvent.change(screen.getByRole("combobox", { name: INPUT_LABEL }), { target: { value: KEYWORD } });
    });
    expect(screen.getByRole("combobox", { name: INPUT_LABEL })).toHaveValue(KEYWORD);

    await act(async () => {
      viewer.resolve(CONFIGURED_VIEWER);
    });

    const results = await screen.findByRole("listbox", { name: "Kết quả tìm kiếm" });
    expect(within(results).getByText("Zeta công việc")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: INPUT_LABEL })).toHaveValue(KEYWORD);
  });

  // ô nhập của `fallback` và ô thật là hai node; con trỏ đang ở giữa chuỗi không được nhảy về cuối.
  it("con trỏ đang ở giữa chuỗi vẫn giữ nguyên khi phiên về và ô nhập được thay", async () => {
    stubApi(seedAllGroups());
    const viewer = deferredViewer();
    await renderSuspendedInShell(<SearchDialog open onClose={vi.fn()} />, { viewerPromise: viewer.promise });

    const before = screen.getByRole("combobox", { name: INPUT_LABEL }) as HTMLInputElement;
    await act(async () => {
      fireEvent.change(before, { target: { value: KEYWORD } });
    });
    await act(async () => {
      before.setSelectionRange(2, 2);
      fireEvent.select(before);
    });

    await act(async () => {
      viewer.resolve(CONFIGURED_VIEWER);
    });
    await screen.findByRole("listbox", { name: "Kết quả tìm kiếm" });

    const after = screen.getByRole("combobox", { name: INPUT_LABEL }) as HTMLInputElement;
    expect(after).not.toBe(before);
    expect(KEYWORD.length).toBeGreaterThan(2);
    expect(after.selectionStart).toBe(2);
    expect(after.selectionEnd).toBe(2);
  });
});
