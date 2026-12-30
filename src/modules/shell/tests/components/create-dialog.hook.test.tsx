import { act, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API_SPACE, apiError, fakeWorkspaceApi, json } from "@/test/fake-workspace-api";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell } from "@/test/render";
import type { CreateRequest } from "@/shared/components/layout/ui-context";
import { CreateDialog } from "../../components/create-dialog";

// Tên `.hook.test.tsx` để không trùng tên gốc với một `.test.ts` (bẫy đuôi file, README "Testing").

vi.mock("next/navigation", () => nextNavigationMock());

vi.mock("@/modules/auth/services/actions", () => ({ connectGoogleDrive: vi.fn(), signOutAction: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const NEW_SPACE = {
  id: "s-new",
  name: "Cá nhân",
  description: "",
  color: "#7c3aed",
  tint: "#ede9fe",
  icon: "briefcase",
  driveFolderId: null,
};

function renderCreate(kind: "space" | "project" | "task") {
  const onClose = vi.fn();
  const request = kind === "space" ? { kind } : { kind, spaceId: "s1" };
  const result = renderInShell(<CreateDialog request={request} onClose={onClose} />, { isDemo: false, workspace: "api" });
  return { ...result, onClose };
}

describe("CreateDialog · configured", () => {
  it("tạo không gian → POST /api/spaces với tên, đóng hộp thoại, chuyển tới không gian mới", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi((url, init, db) => {
      if (url !== "/api/spaces" || init.method !== "POST") return undefined;
      db.spaces = [...db.spaces, NEW_SPACE];
      return json({ data: NEW_SPACE, error: null }, 201);
    });
    const { onClose, router, notify } = renderCreate("space");

    await user.type(await screen.findByRole("textbox", { name: "Tên" }), "  Cá nhân ");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/spaces/s-new"));
    expect(api.calls("POST", "/api/spaces")).toEqual([expect.objectContaining({ name: "Cá nhân" })]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("Đã tạo mới.");
  });

  it("tạo công việc gửi kèm hạn chót và ưu tiên đã chọn", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi((url, init) =>
      url === "/api/tasks" && init.method === "POST" ? apiError("Dừng ở đây", 409) : undefined,
    );
    renderCreate("task");

    await user.type(await screen.findByRole("textbox", { name: "Tên" }), "Nộp báo cáo");
    await user.type(screen.getByLabelText("Hạn chót"), "31122026");
    await user.selectOptions(screen.getByLabelText("Ưu tiên"), "HIGH");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));

    await waitFor(() => expect(api.calls("POST", "/api/tasks")).toHaveLength(1));
    expect(api.calls("POST", "/api/tasks")[0]).toMatchObject({ title: "Nộp báo cáo", dueDate: "2026-12-31", priority: "HIGH" });
  });

  it("hạn chót gõ dở + Enter → ô bị đánh dấu sai, không gọi API; sửa ngày thì lỗi tắt", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi(() => undefined);
    renderCreate("task");

    await user.type(await screen.findByRole("textbox", { name: "Tên" }), "Nộp báo cáo");
    const due = screen.getByLabelText("Hạn chót");
    await user.type(due, "5/4{Enter}");

    expect(screen.getByRole("alert")).toHaveTextContent("Hạn chót không hợp lệ.");
    expect(due).toHaveAttribute("aria-invalid", "true");
    expect(api.calls("POST", "/api/tasks")).toHaveLength(0);

    await user.type(due, "/2027");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("tạo dự án bị 409 → notify câu lỗi của API, hộp thoại còn mở, không điều hướng", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi((url, init) =>
      url === "/api/spaces/s1/projects" && init.method === "POST" ? apiError("Tên dự án đã tồn tại", 409) : undefined,
    );
    const { onClose, router, notify } = renderCreate("project");

    await user.type(await screen.findByRole("textbox", { name: "Tên" }), "Dự án mới");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Tên dự án đã tồn tại"));
    expect(api.calls("POST", "/api/spaces/s1/projects")).toEqual([{ name: "Dự án mới" }]);
    expect(await screen.findByRole("alert")).toHaveTextContent("Tên dự án đã tồn tại");
    expect(screen.getByRole("button", { name: "Tạo mới" })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalledWith("Đã tạo mới.");
  });

  it("bấm Tạo mới hai lần khi đang gửi → chỉ một POST, nút hiện trạng thái đang tạo", async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => {};
    const api = fakeWorkspaceApi((url, init) =>
      url === "/api/spaces" && init.method === "POST" ? new Promise<Response>((resolve) => (release = resolve)) : undefined,
    );
    const { onClose } = renderCreate("space");

    await user.type(await screen.findByRole("textbox", { name: "Tên" }), "Cá nhân");
    await user.dblClick(screen.getByRole("button", { name: "Tạo mới" }));
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("button", { name: "Đang tạo…" })).toBeDisabled();
    expect(api.calls("POST", "/api/spaces")).toHaveLength(1);

    release(json({ data: NEW_SPACE, error: null }, 201));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(api.calls("POST", "/api/spaces")).toHaveLength(1);
  });

  it("đang gửi → Hủy và nút X bị khoá, Esc không đóng hộp thoại", async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => {};
    fakeWorkspaceApi((url, init) =>
      url === "/api/spaces" && init.method === "POST" ? new Promise<Response>((resolve) => (release = resolve)) : undefined,
    );
    const { onClose } = renderCreate("space");

    await user.type(await screen.findByRole("textbox", { name: "Tên" }), "Cá nhân");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));
    await screen.findByRole("button", { name: "Đang tạo…" });

    expect(screen.getByRole("button", { name: "Hủy" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Đóng" })).toBeDisabled();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Hủy" }));
    expect(onClose).not.toHaveBeenCalled();

    release(json({ data: NEW_SPACE, error: null }, 201));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("kết quả về sau khi hộp thoại đã unmount → không đóng, không điều hướng, không notify", async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => {};
    const api = fakeWorkspaceApi((url, init, db) => {
      if (url !== "/api/spaces" || init.method !== "POST") return undefined;
      db.spaces = [...db.spaces, NEW_SPACE];
      return new Promise<Response>((resolve) => (release = resolve));
    });
    const onClose = vi.fn();
    let hide = () => {};
    function Host() {
      const [open, setOpen] = useState(true);
      hide = () => setOpen(false);
      return open ? <CreateDialog request={{ kind: "space" }} onClose={onClose} /> : null;
    }
    const { router, notify } = renderInShell(<Host />, { isDemo: false, workspace: "api" });

    await user.type(await screen.findByRole("textbox", { name: "Tên" }), "Cá nhân");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));
    await waitFor(() => expect(api.calls("POST", "/api/spaces")).toHaveLength(1));
    act(() => hide());
    release(json({ data: NEW_SPACE, error: null }, 201));

    const spaceGets = () => api.fetchMock.mock.calls.filter(([u, i]) => u === "/api/spaces" && (i?.method ?? "GET") === "GET");
    await waitFor(() => expect(spaceGets().length).toBeGreaterThan(1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(onClose).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("tạo dự án bị 409 → lỗi gắn vào ô Tên (theo status, không theo câu chữ)", async () => {
    const user = userEvent.setup();
    fakeWorkspaceApi((url, init) =>
      url === "/api/spaces/s1/projects" && init.method === "POST" ? apiError("Câu bất kỳ của API", 409) : undefined,
    );
    renderCreate("project");

    const name = await screen.findByRole("textbox", { name: "Tên" });
    await user.type(name, "Dự án mới");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));

    await waitFor(() => expect(name).toHaveAttribute("aria-invalid", "true"));
    expect(name).toHaveAccessibleDescription("Câu bất kỳ của API");
  });

  it.each([
    ["trùng tên dự án có sẵn", "Ra mắt", "Tên dự án đã tồn tại trong không gian này."],
    ["tên chỉ có khoảng trắng", "   ", "Tên không được để trống."],
  ])("%s → lỗi ngay dưới ô Tên, không gửi request; sửa tên thì lỗi tắt", async (_case, typed, message) => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi();
    const { notify, onClose } = renderCreate("project");

    const name = await screen.findByRole("textbox", { name: "Tên" });
    await user.type(name, `${typed}{Enter}`);

    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription(message);
    expect(notify).not.toHaveBeenCalled();
    expect(api.calls("POST", "/api/spaces/s1/projects")).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();

    await user.type(name, "x");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("trùng tên dự án rồi đổi sang không gian khác → lỗi tắt", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi();
    api.db.spaces = [API_SPACE, { ...API_SPACE, id: "s2", name: "Bán hàng" }];
    renderCreate("project");

    const name = await screen.findByRole("textbox", { name: "Tên" });
    await user.type(name, "Ra mắt{Enter}");
    expect(name).toBeInvalid();

    await user.selectOptions(screen.getByRole("combobox", { name: "Không gian" }), "s2");
    expect(name).toBeValid();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["task", "Tạo công việc mới"],
    ["project", "Tạo dự án mới"],
  ] as const)("%s khi chưa có không gian → thông báo thay cho form", async (kind, title) => {
    const api = fakeWorkspaceApi();
    api.db.spaces = [];
    api.db.projects = [];
    renderCreate(kind);

    expect(await screen.findByText("Bạn chưa có không gian nào")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: title })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Tên" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tạo mới" })).not.toBeInTheDocument();
  });

  it("chưa có không gian → bấm Tạo không gian mở form không gian; Hủy trả focus về nút mở", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi();
    api.db.spaces = [];
    api.db.projects = [];
    let open: (request: CreateRequest | null) => void = () => {};
    function Host() {
      const [request, setRequest] = useState<CreateRequest | null>(null);
      open = setRequest;
      return (
        <>
          <button onClick={() => setRequest({ kind: "task" })}>Mở</button>
          {request && <CreateDialog request={request} onClose={() => setRequest(null)} />}
        </>
      );
    }
    const { openCreate } = renderInShell(<Host />, { isDemo: false, workspace: "api" });
    openCreate.mockImplementation((request) => open(request));

    await user.click(await screen.findByRole("button", { name: "Mở" }));
    await user.click(screen.getByRole("button", { name: "Tạo không gian" }));

    expect(screen.getByRole("dialog", { name: "Tạo không gian mới" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Tên" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Hủy" }));
    expect(screen.getByRole("button", { name: "Mở" })).toHaveFocus();
  });

  it("không gian xuất hiện khi thông báo đang mở → hiện form chọn sẵn, Hủy trả focus về nút mở", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi();
    const { spaces } = api.db;
    api.db.spaces = [];
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Mở</button>
          {open && <CreateDialog request={{ kind: "task" }} onClose={() => setOpen(false)} />}
        </>
      );
    }
    const { queryClient } = renderInShell(<Host />, { isDemo: false, workspace: "api" });
    await user.click(await screen.findByRole("button", { name: "Mở" }));
    expect(screen.getByText("Bạn chưa có không gian nào")).toBeInTheDocument();

    api.db.spaces = spaces;
    await act(() => queryClient.invalidateQueries());

    expect(await screen.findByRole("combobox", { name: "Không gian" })).toHaveValue("s1");
    await user.click(screen.getByRole("button", { name: "Hủy" }));
    expect(screen.getByRole("button", { name: "Mở" })).toHaveFocus();
  });

  it("đang gõ mà không gian cuối bị xoá ở nơi khác → giữ form và tên đã gõ", async () => {
    const user = userEvent.setup();
    const api = fakeWorkspaceApi();
    const { queryClient } = renderCreate("task");
    const name = await screen.findByRole("textbox", { name: "Tên" });
    await user.type(name, "Nộp báo cáo");

    api.db.spaces = [];
    api.db.projects = [];
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(screen.queryByRole("option", { name: "Marketing" })).not.toBeInTheDocument());
    expect(name).toHaveValue("Nộp báo cáo");
    expect(name).toBeInTheDocument();
  });

  it("tạo không gian bị 403 → chỉ toast của provider, không lặp lỗi tại chỗ", async () => {
    const user = userEvent.setup();
    fakeWorkspaceApi((url, init) => (url === "/api/spaces" && init.method === "POST" ? apiError("Không có quyền", 403) : undefined));
    const { notify, onClose } = renderCreate("space");

    await user.type(await screen.findByRole("textbox", { name: "Tên" }), "Cá nhân");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền"));
    await screen.findByRole("button", { name: "Tạo mới" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
