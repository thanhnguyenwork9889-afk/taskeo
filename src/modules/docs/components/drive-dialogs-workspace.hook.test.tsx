// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { Suspense, useState, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API_PROJECT, API_SPACE, fakeWorkspaceApi, json } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderSuspendedInShell } from "@/test/render";
import { DriveAttachDocDialog } from "./attach-doc-dialog";
import { DriveCreateDocDialog } from "./create-doc-dialog";

vi.mock("next/navigation", () => nextNavigationMock());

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
    await renderSuspendedInShell(dialog({}), CONFIGURED);

    expect(await screen.findByText("Bạn chưa có không gian nào")).toBeTruthy();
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
