import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { WorkspaceState } from "@/shared/types";
import { TASK_DESCRIPTION_MAX, TASK_TITLE_MAX } from "@/shared/schemas";
import { actionOk, DEMO_CAPABILITIES, WorkspaceContext, type WorkspaceContextValue } from "@/modules/workspace/store/workspace-context";
import { demoWorkspaceActions } from "@/modules/workspace/store/workspace-store";
import { nextNavigationMock } from "@/test/next-navigation";
import { renderInShell, renderSuspendedInShell } from "@/test/render";
import { clearTaskDrafts } from "../../../services/text/text-drafts";
import { CONFIGURED, SWITCH_NAME, DEMO_STATE, Drawer, STORAGE_KEY, TASK, TASK_FILES_URL, fakeServer, json, openFilesTab, patchOk } from "@/test/task-drawer";

vi.mock("next/navigation", () => nextNavigationMock());
vi.mock("@/modules/docs/services/attach/google-picker", async (importActual) => {
  const { fakeGooglePickerModule } = await import("@/test/fake-picker");
  return fakeGooglePickerModule(await importActual());
});
vi.mock("@/modules/auth/services/actions", () => ({
  connectGoogleCalendar: vi.fn(),
  connectGoogleCalendarEvents: vi.fn(),
  connectGoogleDrive: vi.fn(),
}));

beforeAll(() => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEMO_STATE));
});

afterEach(clearTaskDrafts);

describe("TaskDrawer · configured", () => {
  it("đổi trạng thái gửi PATCH /api/tasks/<id> với body { status }", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const select = await screen.findByLabelText("Trạng thái");
    await userEvent.selectOptions(select, "IN_PROGRESS");

    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ status: "IN_PROGRESS" }]));
    await waitFor(() => expect(screen.getByLabelText("Trạng thái")).toHaveValue("IN_PROGRESS"));
  });

  it("sửa tên rồi rời ô gửi PATCH { title }; đổi ưu tiên gửi PATCH { priority }", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const title = await screen.findByLabelText("Tên công việc");
    await userEvent.clear(title);
    await userEvent.type(title, "Kế hoạch quý 1");
    await userEvent.tab();
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ title: "Kế hoạch quý 1" }]));

    await userEvent.selectOptions(screen.getByLabelText("Ưu tiên"), "HIGH");
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toHaveLength(2));
    expect(server.bodies("PATCH", "/api/tasks/t1")[1]).toEqual({ priority: "HIGH" });
  });

  it("PATCH 409 → notify thông điệp API, ô trạng thái khớp lại server", async () => {
    fakeServer((url, init) =>
      url === "/api/tasks/t1" && init.method === "PATCH"
        ? json({ data: null, error: { message: "Công việc đã bị sửa ở nơi khác", code: "conflict" } }, 409)
        : undefined,
    );
    const { notify } = renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    await userEvent.selectOptions(await screen.findByLabelText("Trạng thái"), "DONE");

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Công việc đã bị sửa ở nơi khác"));
    await waitFor(() => expect(screen.getByLabelText("Trạng thái")).toHaveValue("TODO"));
  });

  it("PATCH 403 khi sửa mô tả → notify", async () => {
    fakeServer((url, init) =>
      url === "/api/tasks/t1" && init.method === "PATCH" ? json({ data: null, error: { message: "Không có quyền" } }, 403) : undefined,
    );
    const { notify } = renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    await userEvent.type(await screen.findByLabelText("Mô tả"), "Ghi chú");
    await userEvent.tab();

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền"));
  });

  it("PATCH tên bị 403 → ô Tên về lại giá trị server, rời ô lần nữa không gửi lại", async () => {
    const server = fakeServer((url, init) =>
      url === "/api/tasks/t1" && init.method === "PATCH" ? json({ data: null, error: { message: "Không có quyền" } }, 403) : undefined,
    );
    const { notify } = renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const title = await screen.findByLabelText("Tên công việc");
    await userEvent.clear(title);
    await userEvent.type(title, "Tên bị từ chối");
    await userEvent.tab();

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền"));
    await waitFor(() => expect(screen.getByLabelText("Tên công việc")).toHaveValue("Viết kế hoạch"));
    await userEvent.click(screen.getByLabelText("Tên công việc"));
    await userEvent.tab();
    expect(server.bodies("PATCH", "/api/tasks/t1")).toHaveLength(1);
  });

  // Mất mạng thật: cả PATCH lẫn GET tải lại đều hỏng, nên cache vẫn mang bản lạc quan của chữ chưa lưu.
  function offlineServer() {
    const network = { offline: false };
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    const respond = server.fetchMock.getMockImplementation();
    if (!respond) throw new Error("fakeServer không có fetch giả");
    server.fetchMock.mockImplementation(async (url, init) => {
      if (network.offline) throw new TypeError("Failed to fetch");
      return respond(url, init);
    });
    return { server, network };
  }

  it("mất mạng khi sửa mô tả → giữ chữ, báo dưới ô; đóng ngăn mở lại vẫn còn; Thử lại gửi đúng chữ đó một lần", async () => {
    const { server, network } = offlineServer();
    const user = userEvent.setup();
    const view = renderInShell(<Drawer id="t1" />, CONFIGURED);

    const input = await screen.findByLabelText("Mô tả");
    network.offline = true;
    await user.type(input, "Ghi chú dài");
    await user.tab();
    expect(await screen.findByText(/Chưa lưu được/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(input).toHaveValue("Ghi chú dài");
    expect(input).toHaveAttribute("aria-invalid", "true");

    network.offline = false;
    view.unmount();
    renderInShell(<Drawer id="t1" />, CONFIGURED);
    expect(await screen.findByLabelText("Mô tả")).toHaveValue("Ghi chú dài");

    const before = server.bodies("PATCH", "/api/tasks/t1").length;
    await user.click(screen.getByLabelText("Mô tả"));
    await user.tab();
    expect(server.bodies("PATCH", "/api/tasks/t1")).toHaveLength(before);

    await user.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1").slice(before)).toEqual([{ description: "Ghi chú dài" }]));
    await waitFor(() => expect(screen.queryByText(/Chưa lưu được/)).not.toBeInTheDocument());
    expect(screen.getByLabelText("Mô tả")).toHaveValue("Ghi chú dài");
    expect(screen.getByLabelText("Mô tả")).toHaveFocus();
  });

  it.each([
    ["chuột", false],
    ["bàn phím", true],
  ])("bản nháp hỏng mà server có giá trị khác → Dùng bản đã lưu (%s) bỏ bản nháp, không gửi gì", async (_how, byKeyboard) => {
    const { server, network } = offlineServer();
    const user = userEvent.setup();
    const view = renderInShell(<Drawer id="t1" />, CONFIGURED);

    const input = await screen.findByLabelText("Mô tả");
    const saved = (input as HTMLTextAreaElement).value;
    network.offline = true;
    await user.type(input, "Bản nháp cũ");
    await user.tab();
    await screen.findByText(/Chưa lưu được/, {}, { timeout: 4000 });
    // Còn offline: chưa biết server đang có gì nên không mời "dùng bản đã lưu".
    expect(screen.queryByRole("button", { name: "Dùng bản đã lưu" })).not.toBeInTheDocument();

    network.offline = false;
    view.unmount();
    renderInShell(<Drawer id="t1" />, CONFIGURED);
    const before = server.bodies("PATCH", "/api/tasks/t1").length;
    // Gõ thêm rồi mới bấm: rời ô sang nút không được lưu chữ đang gõ đè lên bản của server.
    const discard = await screen.findByRole("button", { name: "Dùng bản đã lưu" });
    await user.type(screen.getByLabelText("Mô tả"), " sửa thêm");
    if (byKeyboard) {
      await user.tab();
      await user.tab();
      expect(discard).toHaveFocus();
      await user.keyboard("{Enter}");
    } else {
      await user.click(discard);
    }

    expect(screen.getByLabelText("Mô tả")).toHaveValue(saved);
    expect(screen.queryByText(/Chưa lưu được/)).not.toBeInTheDocument();
    expect(server.bodies("PATCH", "/api/tasks/t1")).toHaveLength(before);
  });

  it("gõ tiếp khi lần lưu đang hỏng → vẫn báo, giữ chữ mới; rời ô gửi chữ mới", async () => {
    const { server, network } = offlineServer();
    const user = userEvent.setup();
    renderInShell(<Drawer id="t1" />, CONFIGURED);

    const input = await screen.findByLabelText("Mô tả");
    network.offline = true;
    await user.type(input, "Một");
    await user.tab();
    await user.type(input, " hai");
    expect(await screen.findByText(/Chưa lưu được/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(input).toHaveValue("Một hai");

    network.offline = false;
    await user.tab();
    expect(within(screen.getByText(/Chưa lưu được/)).getByRole("button", { name: "Thử lại" })).toHaveFocus();
    expect(input).toHaveValue("Một hai");
    await user.tab();
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1").at(-1)).toEqual({ description: "Một hai" }));
    await waitFor(() => expect(screen.queryByText(/Chưa lưu được/)).not.toBeInTheDocument());
    expect(input).toHaveValue("Một hai");
  });

  it("gõ tiếp vào ô Tên trong lúc PATCH đang chờ → kết quả về không đè chữ mới", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const server = fakeServer((url, init) => {
      if (url !== "/api/tasks/t1" || init.method !== "PATCH") return undefined;
      return gate.then(() => json({ data: null, error: { message: "Không có quyền" } }, 403));
    });
    const { notify } = renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const title = await screen.findByLabelText("Tên công việc");
    await userEvent.clear(title);
    await userEvent.type(title, "Bản một");
    await userEvent.tab();
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ title: "Bản một" }]));
    await userEvent.type(screen.getByLabelText("Tên công việc"), " sửa tiếp");

    release();
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Không có quyền"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByLabelText("Tên công việc")).toHaveValue("Bản một sửa tiếp");
  });

  it("tên / mô tả chỉ khác khoảng trắng → không PATCH; ô có maxLength theo validation", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const title = await screen.findByLabelText("Tên công việc");
    await userEvent.type(title, "   ");
    await userEvent.tab();
    await userEvent.type(screen.getByLabelText("Mô tả"), "  ");
    await userEvent.tab();

    expect(title).toHaveValue("Viết kế hoạch");
    expect(title).toHaveAttribute("maxLength", String(TASK_TITLE_MAX));
    expect(screen.getByLabelText("Mô tả")).toHaveAttribute("maxLength", String(TASK_DESCRIPTION_MAX));
    expect(server.fetchMock.mock.calls.filter(([, i]) => i?.method === "PATCH")).toHaveLength(0);
  });

  it("gõ năm từng phím (0002 → 0020 → 0202) không PATCH; ngày đầy đủ hợp lệ gửi đúng một PATCH", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const due = await screen.findByLabelText("Hạn chót");
    for (const value of ["01/05/2", "01/05/20", "01/05/202"]) fireEvent.change(due, { target: { value } });
    expect(due).toHaveValue("01/05/202");
    fireEvent.change(due, { target: { value: "01/05/2026" } });

    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ dueDate: "2026-05-01" }]));
    fireEvent.blur(due);
    await waitFor(() => expect(screen.getByLabelText("Hạn chót")).toHaveValue("01/05/2026"));
    expect(server.bodies("PATCH", "/api/tasks/t1")).toHaveLength(1);
  });

  it("rời ô ngày khi năm còn dở → không PATCH, ô về giá trị đang lưu; xoá ngày gửi { dueDate: null }", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    server.db.tasks = [{ ...TASK, dueDate: "2026-04-30" }];
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const due = await screen.findByLabelText("Hạn chót");
    await waitFor(() => expect(due).toHaveValue("30/04/2026"));
    fireEvent.change(due, { target: { value: "30/04/20" } });
    fireEvent.blur(due);
    expect(due).toHaveValue("30/04/2026");
    expect(server.fetchMock.mock.calls.filter(([, i]) => i?.method === "PATCH")).toHaveLength(0);

    fireEvent.change(due, { target: { value: "" } });
    fireEvent.blur(due);
    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ dueDate: null }]));
  });

  it("hiện công tắc lịch và phần tài liệu liên kết theo API (không phải ô của demo)", async () => {
    const server = fakeServer(() => undefined);
    server.db.tasks = [{ ...TASK, dueDate: "2026-12-15" }];
    renderInShell(<Drawer id="t1" />, CONFIGURED);

    expect(await screen.findByRole("switch", { name: SWITCH_NAME })).toBeInTheDocument();
    await openFilesTab();
    expect(await screen.findByRole("heading", { name: /Tài liệu liên kết/ })).toBeInTheDocument();
    expect(await screen.findByText("Chưa gắn tài liệu nào.")).toBeInTheDocument();
    // Store demo có "Brief.docx" chưa gắn: ô của `LinkedFiles` không được lọt vào configured.
    expect(screen.queryByRole("option", { name: "Brief.docx" })).not.toBeInTheDocument();
    expect(server.calls("GET", (u) => u === TASK_FILES_URL)).toHaveLength(1);
  });
});

describe("TaskDrawer · bố cục", () => {
  it("tên không nhận xuống dòng: dán nhiều dòng thành một dòng, Enter là lưu", async () => {
    const server = fakeServer((url, init) => patchOk(server.db)(url, init));
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const title = await screen.findByLabelText("Tên công việc");
    await userEvent.clear(title);
    await userEvent.click(title);
    await userEvent.paste("Kế hoạch\r\n  quý 1");
    expect(title).toHaveValue("Kế hoạch quý 1");
    await userEvent.keyboard("{Enter}");

    await waitFor(() => expect(server.bodies("PATCH", "/api/tasks/t1")).toEqual([{ title: "Kế hoạch quý 1" }]));
    expect(title).not.toHaveFocus();
  });

  it("dán nhiều dòng vào giữa tên: con trỏ ở ngay sau chỗ dán", async () => {
    fakeServer(() => undefined);
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const title = await screen.findByLabelText<HTMLTextAreaElement>("Tên công việc");
    await userEvent.click(title);
    title.setSelectionRange(4, 4);
    await userEvent.paste("bản\nmới ");

    expect(title).toHaveValue("Viếtbản mới  kế hoạch");
    expect(title.selectionStart).toBe("Viếtbản mới ".length);
  });

  it("trình duyệt thiếu field-sizing thì ô tên cao theo nội dung, bề rộng đổi thì đo lại", async () => {
    const resized: (() => void)[] = [];
    vi.stubGlobal("CSS", { supports: () => false });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resized.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    const width = vi.spyOn(HTMLTextAreaElement.prototype, "offsetWidth", "get").mockReturnValue(600);
    const height = vi.spyOn(HTMLTextAreaElement.prototype, "scrollHeight", "get").mockReturnValue(96);
    try {
      fakeServer(() => undefined);
      renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });
      const title = await screen.findByLabelText("Tên công việc");
      expect(title.style.height).toBe("96px");

      height.mockReturnValue(160);
      resized.forEach((notify) => notify());
      expect(title.style.height).toBe("96px");
      width.mockReturnValue(300);
      resized.forEach((notify) => notify());
      expect(title.style.height).toBe("160px");
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it("Enter khi bộ gõ đang ghép chữ thì không rời ô tên", async () => {
    fakeServer(() => undefined);
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const title = await screen.findByLabelText("Tên công việc");
    title.focus();
    fireEvent.keyDown(title, { key: "Enter", isComposing: true });

    expect(title).toHaveFocus();
  });

  it("hiện không gian, dự án, mốc thời gian và nhãn quá hạn", async () => {
    const server = fakeServer(() => undefined);
    server.db.tasks = [{ ...TASK, projectId: "p1" as never, dueDate: "2026-11-30" }];
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const panel = within(await screen.findByRole("dialog", { name: "Chi tiết công việc" }));
    expect(panel.getAllByText("Marketing").length).toBeGreaterThan(1);
    expect(panel.getByText("Ngày tạo")).toBeInTheDocument();
    expect(panel.getByText("Cập nhật lần cuối")).toBeInTheDocument();
    expect(panel.queryByText("Hoàn thành lúc")).not.toBeInTheDocument();
    expect(panel.getByText("Quá hạn")).toBeInTheDocument();
  });

  it("thẻ Hoạt động mở sẵn; mũi tên chuyển sang Tài liệu và vòng lại", async () => {
    fakeServer(() => undefined);
    renderInShell(<Drawer id="t1" />, { isDemo: false, workspace: "api" });

    const activity = await screen.findByRole("tab", { name: /Hoạt động/ });
    const files = screen.getByRole("tab", { name: /Tài liệu/ });
    expect(activity).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: /Hoạt động/ })).toHaveTextContent("Chưa có thay đổi");

    activity.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(files).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName(/Tài liệu/);
    await userEvent.keyboard("{ArrowRight}");
    expect(activity).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(files).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(activity).toHaveFocus();
  });
});

describe("TaskDrawer · demo", () => {
  it("vẫn có công tắc lịch và phần tài liệu liên kết cũ, không gọi API (không có /api/tasks/*/files)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await renderSuspendedInShell(<Drawer id="t1" />);

    expect(await screen.findByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" })).toBeInTheDocument();
    await openFilesTab();
    expect(screen.getByRole("heading", { name: /Tài liệu liên kết/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Liên kết tài liệu trong không gian")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("công tắc lịch không khoá dù chưa có hạn chót, bật / tắt chỉ đổi cờ cục bộ, chú thích nói rõ demo", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await renderSuspendedInShell(<Drawer id="t1" />);

    const toggle = await screen.findByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" });
    expect(screen.getByText("Chế độ demo: chỉ lưu cờ, không tạo sự kiện thật.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Kết nối Google Calendar" })).not.toBeInTheDocument();
    expect(toggle).toBeEnabled();
    const before = toggle.getAttribute("aria-checked");
    await userEvent.click(toggle);
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" })).toHaveAttribute(
        "aria-checked",
        before === "true" ? "false" : "true",
      ),
    );
    await userEvent.click(screen.getByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" }));
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Đẩy hạn chót lên Google Calendar" })).toHaveAttribute("aria-checked", String(before)),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("TaskDrawer · câu mô tả gửi updateTask", () => {
  it("đổi dự án / bỏ dự án / ưu tiên gửi đúng câu taskUpdateMessage như trước", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const updateTask = vi.fn(async () => actionOk({ ...TASK } as WorkspaceState["tasks"][number]));
    const value: WorkspaceContextValue = {
      state: { ...DEMO_STATE, tasks: [{ ...TASK, projectId: "p1" }] } as WorkspaceState,
      actions: { ...demoWorkspaceActions, updateTask },
      capabilities: DEMO_CAPABILITIES,
    };
    const ui = (
      <WorkspaceContext.Provider value={value}>
        <Drawer id="t1" />
      </WorkspaceContext.Provider>
    );
    await renderSuspendedInShell(ui, { workspace: "none" });

    const project = await screen.findByLabelText("Dự án");
    fireEvent.change(project, { target: { value: "" } });
    fireEvent.change(project, { target: { value: "p1" } });
    fireEvent.change(screen.getByLabelText("Ưu tiên"), { target: { value: "URGENT" } });

    expect(updateTask.mock.calls).toEqual([
      ["t1", { projectId: null }, "Bỏ gắn dự án"],
      ["t1", { projectId: "p1" }, "Chuyển đến dự án Ra mắt"],
      ["t1", { priority: "URGENT" }, "Đặt ưu tiên: Khẩn cấp"],
    ]);
  });
});
