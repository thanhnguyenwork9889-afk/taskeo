// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { Suspense, useState, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API_PROJECT, API_SPACE, apiError, fakeWorkspaceApi, json } from "@/test/fake-workspace-api";
import { emitPickerResult, PICKER_TOKEN_BODY, resetFakePicker } from "@/test/fake-picker";
import { INVALID_TARGET_CODE } from "@/shared/utils/drive-files";
import { WORKSPACE_QUERY_KEYS } from "@/shared/constants/query-keys";
import { ATTACH_FILE_PATH, PICKER_TOKEN_PATH } from "../services/attach-doc-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell } from "@/test/render";
import { DriveAttachDocDialog } from "./attach-doc-dialog";
import { DriveCreateDocDialog } from "./create-doc-dialog";

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("../services/google-picker", async (importActual) => {
  const { fakeGooglePickerModule } = await import("@/test/fake-picker");
  return fakeGooglePickerModule(await importActual());
});

// Hai hộp thoại Drive ở chế độ configured lấy không gian / dự án từ `useWorkspace()`, không gọi riêng API.

const CONFIGURED = { isDemo: false, driveConnected: true, workspace: "api" } as const;
const SECOND_SPACE = { ...API_SPACE, id: "s2", name: "Sales" };
const SECOND_PROJECT = { ...API_PROJECT, id: "p2", spaceId: "s2", name: "Chốt đơn" };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function twoSpaces() {
  const api = fakeWorkspaceApi((url) => (url === "/api/files" ? json({ data: null, error: {} }, 404) : undefined));
  api.db.spaces = [API_SPACE, SECOND_SPACE];
  api.db.projects = [API_PROJECT, SECOND_PROJECT];
  return api;
}

const urls = (api: ReturnType<typeof fakeWorkspaceApi>) => api.fetchMock.mock.calls.map(([url]) => String(url));
const select = (name: string) => screen.getByRole<HTMLSelectElement>("combobox", { name });
const optionNames = (name: string) => [...select(name).options].map((option) => option.textContent);

/** Mở hộp thoại **sau khi** workspace đã tải và quá `staleTime` 60 s (timer giả phải bật trước khi mount). */
async function openAfterStale(dialog: ReactElement, api: ReturnType<typeof fakeWorkspaceApi>, driveConnected: boolean) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  function Opener() {
    const [open, setOpen] = useState(false);
    return open ? <Suspense fallback={null}>{dialog}</Suspense> : <button onClick={() => setOpen(true)}>Mở</button>;
  }
  await renderSuspendedInShell(<Opener />, { ...CONFIGURED, driveConnected });
  const opener = await screen.findByRole("button", { name: "Mở" });
  api.db.spaces = [API_SPACE, SECOND_SPACE];
  await act(() => vi.advanceTimersByTimeAsync(61_000));
  await act(async () => {
    fireEvent.click(opener);
  });
}

const DIALOGS: [string, (ids: { spaceId?: string; projectId?: string }) => ReactElement][] = [
  ["tạo tài liệu", (ids) => <DriveCreateDocDialog request={{ kind: "doc", ...ids }} onClose={vi.fn()} />],
  ["gắn file", (ids) => <DriveAttachDocDialog request={{ kind: "attach", ...ids }} onClose={vi.fn()} />],
];

describe.each(DIALOGS)("hộp thoại %s — dữ liệu từ workspace", (_name, dialog) => {
  it("chọn sẵn không gian / dự án yêu cầu, chỉ liệt kê dự án của không gian, không gọi API riêng", async () => {
    const api = twoSpaces();
    await renderSuspendedInShell(dialog({ spaceId: "s2", projectId: "p2" }), CONFIGURED);

    await screen.findByRole("combobox", { name: "Dự án" });
    expect(select("Không gian").value).toBe("s2");
    expect(select("Dự án").value).toBe("p2");
    expect(optionNames("Dự án")).toEqual(["Không gắn dự án", "Chốt đơn"]);
    expect(urls(api).filter((url) => url === "/api/spaces")).toHaveLength(1);
    expect(urls(api).filter((url) => url.startsWith("/api/spaces/"))).toEqual([]);
  });

  it("đổi không gian → dự án về 'Không gắn dự án', danh sách theo không gian mới", async () => {
    twoSpaces();
    await renderSuspendedInShell(dialog({ spaceId: "s2", projectId: "p2" }), CONFIGURED);

    fireEvent.change(await screen.findByRole("combobox", { name: "Không gian" }), { target: { value: "s1" } });
    expect(select("Dự án").value).toBe("");
    expect(optionNames("Dự án")).toEqual(["Không gắn dự án", "Ra mắt"]);
  });

  it("chưa có không gian → báo tạo không gian trước", async () => {
    const api = fakeWorkspaceApi();
    api.db.spaces = [];
    api.db.projects = [];
    const { openCreate } = await renderSuspendedInShell(dialog({}), CONFIGURED);

    expect(await screen.findByText("Bạn chưa có không gian nào")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tạo không gian" }));
    expect(openCreate).toHaveBeenCalledWith({ kind: "space" });
  });

  it("mở khi dữ liệu đã cũ → làm mới, không gian tạo ở nơi khác hiện ra", async () => {
    const api = fakeWorkspaceApi();
    await openAfterStale(dialog({}), api, true);

    await waitFor(() => expect(optionNames("Không gian")).toEqual(["Marketing", "Sales"]));
  });

  it("chưa kết nối Drive → mời kết nối, không làm mới dữ liệu", async () => {
    const api = fakeWorkspaceApi();
    await openAfterStale(dialog({}), api, false);

    expect(await screen.findByText(/Kết nối Google Drive để/)).toBeTruthy();
    expect(urls(api).filter((url) => url === "/api/spaces")).toHaveLength(1);
  });
});

describe("hộp thoại tạo tài liệu — gửi", () => {
  it("POST /api/files với không gian / dự án lấy từ workspace", async () => {
    const api = twoSpaces();
    vi.stubGlobal("open", vi.fn(() => null));
    await renderSuspendedInShell(<DriveCreateDocDialog request={{ kind: "doc", spaceId: "s2", projectId: "p2" }} onClose={vi.fn()} />, CONFIGURED);

    fireEvent.change(await screen.findByRole("textbox", { name: "Tên" }), { target: { value: "Kế hoạch" } });
    fireEvent.click(screen.getByRole("button", { name: "Tạo mới" }));

    await waitFor(() => expect(api.calls("POST", "/api/files")).toEqual([{ name: "Kế hoạch", kind: "doc", spaceId: "s2", projectId: "p2" }]));
  });
});

const SPACE_GONE = /Không gian đã chọn không còn tồn tại/;
const PROJECT_GONE = /Dự án đã chọn không còn tồn tại/;
const REFRESH_FAILED = /Không làm mới được danh sách không gian \/ dự án/;

type Rendered = Awaited<ReturnType<typeof renderSuspendedInShell>>;

/** Tải lại không gian + dự án như một lần làm mới nền. */
async function reload({ queryClient }: Rendered) {
  await act(async () => {
    for (const queryKey of [WORKSPACE_QUERY_KEYS.spaces, WORKSPACE_QUERY_KEYS.projects]) await queryClient.invalidateQueries({ queryKey });
  });
}

describe.each(DIALOGS)("hộp thoại %s — danh sách đổi khi đang mở", (_name, dialog) => {
  it("dự án chọn sẵn bị xoá → ô dự án về '', báo một dòng", async () => {
    const api = twoSpaces();
    const view = await renderSuspendedInShell(dialog({ spaceId: "s2", projectId: "p2" }), CONFIGURED);
    await screen.findByRole("combobox", { name: "Dự án" });
    expect(screen.queryByText(PROJECT_GONE)).toBeNull();

    api.db.projects = [API_PROJECT];
    await reload(view);

    await waitFor(() => expect(screen.getByText(PROJECT_GONE)).toBeTruthy());
    expect(select("Dự án").value).toBe("");
    expect(select("Không gian").value).toBe("s2");
  });

  it("dự án người dùng tự chọn bị xoá → báo; chọn lại thì hết báo", async () => {
    const api = twoSpaces();
    api.db.projects = [API_PROJECT, SECOND_PROJECT, { ...API_PROJECT, id: "p3", name: "Khác" }];
    const view = await renderSuspendedInShell(dialog({ spaceId: "s1" }), CONFIGURED);
    fireEvent.change(await screen.findByRole("combobox", { name: "Dự án" }), { target: { value: "p3" } });

    api.db.projects = [API_PROJECT, SECOND_PROJECT];
    await reload(view);

    await waitFor(() => expect(screen.getByText(PROJECT_GONE)).toBeTruthy());
    fireEvent.change(select("Dự án"), { target: { value: "p1" } });
    expect(screen.queryByText(PROJECT_GONE)).toBeNull();
  });

  it("không gian đang chọn bị xoá → chuyển sang không gian còn lại, dự án về '', báo một dòng", async () => {
    const api = twoSpaces();
    const view = await renderSuspendedInShell(dialog({ spaceId: "s2", projectId: "p2" }), CONFIGURED);
    await screen.findByRole("combobox", { name: "Dự án" });

    api.db.spaces = [API_SPACE];
    api.db.projects = [API_PROJECT];
    await reload(view);

    await waitFor(() => expect(screen.getByText(SPACE_GONE)).toBeTruthy());
    expect(select("Không gian").value).toBe("s1");
    expect(select("Dự án").value).toBe("");
    expect(screen.queryByText(PROJECT_GONE)).toBeNull();
  });

  it("mở khi dữ liệu đã cũ → dự án tạo ở nơi khác hiện ra (/api/projects được tải lại)", async () => {
    const api = fakeWorkspaceApi();
    api.db.projects = [API_PROJECT];
    vi.useFakeTimers({ shouldAdvanceTime: true });
    function Opener() {
      const [open, setOpen] = useState(false);
      return open ? <Suspense fallback={null}>{dialog({})}</Suspense> : <button onClick={() => setOpen(true)}>Mở</button>;
    }
    await renderSuspendedInShell(<Opener />, CONFIGURED);
    const opener = await screen.findByRole("button", { name: "Mở" });
    api.db.projects = [API_PROJECT, { ...API_PROJECT, id: "p3", name: "Mới" }];
    await act(() => vi.advanceTimersByTimeAsync(61_000));
    await act(async () => {
      fireEvent.click(opener);
    });

    await waitFor(() => expect(optionNames("Dự án")).toEqual(["Không gắn dự án", "Ra mắt", "Mới"]));
  });

  it("tải lại lỗi → báo kèm nút Thử lại, vẫn dùng danh sách cũ; thử lại được thì hết báo", async () => {
    const api = fakeWorkspaceApi();
    const serve = api.fetchMock.getMockImplementation()!;
    let failing = false;
    api.fetchMock.mockImplementation(async (input, init) =>
      failing && String(input) === "/api/spaces" ? apiError("Không có quyền", 403) : serve(input, init),
    );
    const view = await renderSuspendedInShell(dialog({}), CONFIGURED);
    await screen.findByRole("combobox", { name: "Không gian" });
    expect(screen.queryByText(REFRESH_FAILED)).toBeNull();

    failing = true;
    await reload(view);
    await waitFor(() => expect(screen.getByText(REFRESH_FAILED)).toBeTruthy());
    expect(optionNames("Không gian")).toEqual(["Marketing"]);

    failing = false;
    api.db.spaces = [API_SPACE, SECOND_SPACE];
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(screen.queryByText(REFRESH_FAILED)).toBeNull());
    expect(optionNames("Không gian")).toEqual(["Marketing", "Sales"]);
  });
});

/** `/api/files` hoặc `/api/files/attach` trả 404; token Picker hợp lệ. */
function goneTargetApi() {
  resetFakePicker();
  vi.stubGlobal("google", { picker: {} });
  vi.stubGlobal("open", vi.fn(() => null));
  return fakeWorkspaceApi((url) => {
    if (url.startsWith(PICKER_TOKEN_PATH)) return json(PICKER_TOKEN_BODY);
    if (url === "/api/files" || url === ATTACH_FILE_PATH) return apiError("không còn", 404);
    return undefined;
  });
}

const PICKED = { type: "picked", id: "drivefile_0001", name: "Kế hoạch", kind: "doc" } as const;

async function submitCreate() {
  fireEvent.change(await screen.findByRole("textbox", { name: "Tên" }), { target: { value: "Kế hoạch" } });
  fireEvent.click(screen.getByRole("button", { name: "Tạo mới" }));
}

async function openAttachPicker() {
  fireEvent.click(await screen.findByRole("button", { name: "Chọn từ Google Drive" }));
  await screen.findByRole("button", { name: "Đang chọn file trên Google Drive…" });
}

const listCalls = (api: ReturnType<typeof fakeWorkspaceApi>) =>
  ["/api/spaces", "/api/projects"].map((path) => urls(api).filter((url) => url === path).length);

describe("gửi nhận 404", () => {
  it("tạo tài liệu → tải lại không gian + dự án", async () => {
    const api = goneTargetApi();
    await renderSuspendedInShell(<DriveCreateDocDialog request={{ kind: "doc" }} onClose={vi.fn()} />, CONFIGURED);
    await submitCreate();

    await waitFor(() => expect(listCalls(api)).toEqual([2, 2]));
  });

  it("gắn file → tải lại không gian + dự án", async () => {
    const api = goneTargetApi();
    await renderSuspendedInShell(<DriveAttachDocDialog request={{ kind: "attach" }} onClose={vi.fn()} />, CONFIGURED);
    await openAttachPicker();
    await act(async () => emitPickerResult(PICKED));

    await waitFor(() => expect(listCalls(api)).toEqual([2, 2]));
  });
});

describe("mọi không gian bị xoá khi đang thao tác", () => {
  it("gắn file: Picker đang mở → form không bị gỡ, lỗi hiện, Hủy đóng được", async () => {
    const api = goneTargetApi();
    const onClose = vi.fn();
    const view = await renderSuspendedInShell(<DriveAttachDocDialog request={{ kind: "attach" }} onClose={onClose} />, CONFIGURED);
    await openAttachPicker();

    api.db.spaces = [];
    api.db.projects = [];
    await reload(view);
    await waitFor(() => expect(screen.getByText(SPACE_GONE)).toBeTruthy());
    await act(async () => emitPickerResult(PICKED));

    expect(await screen.findByText(/Không gian hoặc dự án đã chọn không còn tồn tại/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("tạo tài liệu: đã gửi → lỗi 404 vẫn hiện sau khi danh sách rỗng", async () => {
    const api = goneTargetApi();
    await renderSuspendedInShell(<DriveCreateDocDialog request={{ kind: "doc" }} onClose={vi.fn()} />, CONFIGURED);
    await screen.findByRole("textbox", { name: "Tên" });
    api.db.spaces = [];
    api.db.projects = [];
    await submitCreate();

    await waitFor(() => expect(screen.getByText(SPACE_GONE)).toBeTruthy());
    expect(screen.getByText(/Không gian hoặc dự án đã chọn không còn tồn tại/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Tạo mới" }).disabled).toBe(true);
  });
});

const accept = () => screen.getByRole("button", { name: "Đã hiểu" });
const submitButton = () => screen.queryByRole<HTMLButtonElement>("button", { name: /Tạo mới|Chọn từ Google Drive/ });

describe.each(DIALOGS)("hộp thoại %s — sau khi mất lựa chọn", (_name, dialog) => {
  it("chọn dự án của không gian thay thế → chốt không gian đó; dự án ấy bị xoá vẫn được báo", async () => {
    const api = twoSpaces();
    const view = await renderSuspendedInShell(dialog({ spaceId: "s2" }), CONFIGURED);
    await screen.findByRole("combobox", { name: "Dự án" });
    api.db.spaces = [API_SPACE];
    api.db.projects = [API_PROJECT];
    await reload(view);
    await waitFor(() => expect(screen.getByText(SPACE_GONE)).toBeTruthy());

    fireEvent.change(select("Dự án"), { target: { value: "p1" } });
    expect(screen.queryByText(SPACE_GONE)).toBeNull();
    api.db.projects = [];
    await reload(view);

    await waitFor(() => expect(screen.getByText(PROJECT_GONE)).toBeTruthy());
    expect(select("Không gian").value).toBe("s1");
  });

  it.each([
    ["không gian", SPACE_GONE, [API_SPACE], [API_PROJECT], "s1"],
    ["dự án", PROJECT_GONE, [API_SPACE, SECOND_SPACE], [API_PROJECT], "s2"],
  ])("mất %s → bấm 'Đã hiểu' thì hết báo, giữ mục thay thế", async (_what, message, spaces, projects, spaceId) => {
    const api = twoSpaces();
    const view = await renderSuspendedInShell(dialog({ spaceId: "s2", projectId: "p2" }), CONFIGURED);
    await screen.findByRole("combobox", { name: "Dự án" });
    api.db.spaces = spaces;
    api.db.projects = projects;
    await reload(view);
    await waitFor(() => expect(screen.getByText(message)).toBeTruthy());

    fireEvent.click(accept());

    expect(screen.queryByText(message)).toBeNull();
    expect(screen.queryByRole("button", { name: "Đã hiểu" })).toBeNull();
    expect(select("Không gian").value).toBe(spaceId);
    expect(select("Dự án").value).toBe("");
  });

  it("vùng role=status luôn có mặt, chỉ đổi nội dung", async () => {
    const api = twoSpaces();
    const view = await renderSuspendedInShell(dialog({ spaceId: "s2", projectId: "p2" }), CONFIGURED);
    await screen.findByRole("combobox", { name: "Dự án" });
    const region = screen.getByRole("status");
    expect(region.textContent).toBe("");

    api.db.projects = [API_PROJECT];
    await reload(view);

    await waitFor(() => expect(region.textContent).toMatch(PROJECT_GONE));
    expect(screen.getByRole("status")).toBe(region);
  });

  it("mọi không gian biến mất khi chưa gửi → giữ form, khoá nút, báo; không kèm nút 'Đã hiểu'", async () => {
    const api = fakeWorkspaceApi();
    const view = await renderSuspendedInShell(dialog({}), CONFIGURED);
    await screen.findByRole("combobox", { name: "Không gian" });
    const name = screen.queryByRole<HTMLInputElement>("textbox", { name: "Tên" });
    if (name) fireEvent.change(name, { target: { value: "Đang gõ dở" } });

    api.db.spaces = [];
    api.db.projects = [];
    await reload(view);

    await waitFor(() => expect(screen.getByText(SPACE_GONE)).toBeTruthy());
    if (name) expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Tên" }).value).toBe("Đang gõ dở");
    expect(submitButton()?.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Đã hiểu" })).toBeNull();
  });
});

describe("gắn file nhận 404 invalid_target", () => {
  it("file không hợp lệ → không tải lại không gian / dự án", async () => {
    resetFakePicker();
    vi.stubGlobal("google", { picker: {} });
    const api = fakeWorkspaceApi((url) => {
      if (url.startsWith(PICKER_TOKEN_PATH)) return json(PICKER_TOKEN_BODY);
      return json({ data: null, error: { message: "không mở được", code: INVALID_TARGET_CODE } }, 404);
    });
    await renderSuspendedInShell(<DriveAttachDocDialog request={{ kind: "attach" }} onClose={vi.fn()} />, CONFIGURED);
    await openAttachPicker();
    await act(async () => emitPickerResult(PICKED));

    expect(await screen.findByText(/Taskeo không mở được file này/)).toBeTruthy();
    expect(listCalls(api)).toEqual([1, 1]);
  });
});
